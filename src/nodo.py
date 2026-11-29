import argparse
import json
import os
import sqlite3
import time
from pathlib import Path
import pandas as pd

csv_path = Path("data/usgs_sismos_2025.csv")
db_path = Path("cluster.db")


dt = 1.0   # Cada cuánto reportan las computadoras (segundos)
T = 4.0      # Segundos sin latido para declarar caída a un nodo


def clasificar_profundidad(depth_km: float) -> str:
    if depth_km < 70:
        return "superficial"
    elif depth_km <= 300:
        return "intermedio"
    return "profundo"


def cargar_datos() -> pd.DataFrame:
    df = pd.read_csv(csv_path)
    df["fecha"] = pd.to_datetime(df["time"], utc=True)
    df = df[df["fecha"].dt.year == 2025].copy()
    df["mes"] = df["fecha"].dt.month
    df["categoria_profundidad"] = df["depth"].apply(clasificar_profundidad)
    return df.rename(columns={"latitude": "lat", "longitude": "lon"})


def conectar_db() -> sqlite3.Connection:
    # timeout=15.0 evita errores si ambos workers escriben en el mismo milisegundo
    conn = sqlite3.connect(db_path, timeout=15.0, isolation_level=None)
    conn.execute("PRAGMA journal_mode=WAL;")
    return conn

#Funcion que reparte los meses a cada nodo
def siguiente_tarea(conn: sqlite3.Connection, nombre: str):
    """Buscamos primero meses abandonados por falla y luego meses pendientes."""
    ahora = time.time()
    #Aqui evitamos que dos nodos tomen el mismo mes
    conn.execute("BEGIN IMMEDIATE")
    try:
        #Revisamos si todos los meses ya fueron completados para terminar
        completados = conn.execute(
            "SELECT COUNT(*) FROM tareas WHERE estado = 'completado'"
        ).fetchone()[0]
        if completados == 12:
            conn.execute("COMMIT")
            return None, True

        #Buscamos tareas abandonadas o en proceso que tardaron mas de T
        abandonada = conn.execute(
            """SELECT mes, nodo FROM tareas
               WHERE estado = 'en_proceso' AND (? - ultimo_heartbeat) > ?
               ORDER BY mes ASC LIMIT 1""",
            (ahora, T),
        ).fetchone()

        if abandonada:
            mes, nodo_caido = abandonada
            #Actualizamos la lista de tareas pasando la tarea a otro nodo
            conn.execute(
                """UPDATE tareas
                   SET nodo = ?, ultimo_heartbeat = ?
                   WHERE mes = ?""",
                (nombre, ahora, mes),
            )
            #Actualizamos el registro de la bitacora
            conn.execute(
                """INSERT INTO bitacora_eventos (timestamp, nodo, evento, mes, detalle)
                   VALUES (?, ?, ?, ?, ?)""",
                (
                    ahora,
                    nombre,
                    "falla_detectada",
                    mes,
                    f"Falla detectada en {worker_caido} (sin latido > {TIMEOUT_FALLA}s). {nombre} rescata el mes {mes}.",
                ),
            )
            #Confirmamos el cambio de dueño del archivo en cluster.db y liberamos de begin immediate
            conn.execute("COMMIT")
            print(f"[{nombre}] ¡Falla detectada en {worker_caido}! Rescatando mes {mes:02d}...")
            return mes, False

        #Buscamos meses pendientes de menor número anotamos la informacion del odo y su señal de inicio
        pendiente = conn.execute(
            "SELECT mes FROM tareas WHERE estado = 'pendiente' ORDER BY mes ASC LIMIT 1"
        ).fetchone()

        #Actualizamos la tabla de tareas y anotamos al nodo en la bitacora
        if pendiente:
            mes = pendiente[0]
            conn.execute(
                """UPDATE tareas
                   SET estado = 'en_proceso', worker = ?, ultimo_heartbeat = ?
                   WHERE mes = ?""",
                (nombre, ahora, mes),
            )
            conn.execute(
                """INSERT INTO bitacora_eventos (timestamp, nodo, evento, mes, detalle)
                   VALUES (?, ?, ?, ?, ?)""",
                (
                    ahora,
                    nombre,
                    "tarea_tomada",
                    mes,
                    f"{nombre} inició el procesamiento del mes {mes}.",
                ),
            )
            conn.execute("COMMIT")
            print(f"[{nombre}] Tomó el mes {mes:02d}.")
            return mes, False

        #Si no hay nodos pendientes con esto volvemos a iniciar por si el otro nodo se traba
        conn.execute("COMMIT")
        return None, False

    #Por si ocurre un fallo inesperado como un error de escritura deshcemos la modificación
    except Exception:
        conn.execute("ROLLBACK")
        #Con esto mostramos cual fue el fallo de escritura
        raise

#Funcion de computo de resultados y simulación de apagón
def procesar_mes(
    conn: sqlite3.Connection,
    df: pd.DataFrame,
    nombre: str,
    mes: int,
    fallar_en_mes: int | None,
):
    columnas_evento = [
        "id", "time", "mes", "lat", "lon",
        "depth", "categoria_profundidad", "mag", "place",
    ]

    # Simular carga de trabajo en 3 pasos enviando latidos (heartbeats)
    for paso in range(1, 4):
        #Con esto cada dt segundos va pausarse
        time.sleep(dt)

        # Simulación de apagón abrupto si se indicó este mes por parámetro
        if fallar_en_mes == mes and paso == 2: #El 2 es para no simular que se atore en cuanto empieza el mes
            print(f"[{nombre}] Fallo en el mes {mes:02d}. Proceso terminado.")
            os._exit(1)  # Termina sin cerrar conexiones ni limpiar estado
            
        #Si no se apaga actualiza el estado de la tarea manteniendo la tarea en el mismo nodo
        conn.execute("BEGIN IMMEDIATE")
        conn.execute(
            "UPDATE tareas SET ultimo_heartbeat = ? WHERE mes = ? AND worker = ?",
            (time.time(), mes, nombre),
        )
        conn.execute("COMMIT")

    #Calculamos las métricas con pandas (idéntico a referencia.py)
    df_mes = df[df["mes"] == mes]
    total = int(len(df_mes))
    
    #Registramos el valor de cada métrica
    if total > 0:
        sismos = df_mes[columnas_evento].to_dict(orient="records")
        promedio_mag = round(float(df_mes["mag"].mean()), 2)
        max_sismo = max(sismos, key=lambda s: s["mag"])
    else:
        promedio_mag = 0.0
        max_sismo = None

    #Actualizamos la lista de tareas con la tarea completada
    ahora = time.time()
    conn.execute("BEGIN IMMEDIATE")
    conn.execute(
        """UPDATE tareas
           SET estado = 'completado',
               ultimo_heartbeat = ?,
               total_sismos = ?,
               promedio_magnitud = ?,
               max_sismo_json = ?
           WHERE mes = ?""",
        (ahora, total, promedio_mag, json.dumps(max_sismo, ensure_ascii=False), mes),
    )
    
    #Registramos el término de la tarea en la bitacora
    conn.execute(
        """INSERT INTO bitacora_eventos (timestamp, nodo, evento, mes, detalle)
           VALUES (?, ?, ?, ?, ?)""",
        (
            ahora,
            nombre,
            "tarea_completada",
            mes,
            f"{nombre} completó el mes {mes} ({total} sismos, mag. prom. {promedio_mag}).",
        ),
    )
    conn.execute("COMMIT")
    print(f"[{nombre}] Mes {mes:02d} completado ({total} sismos).")

#Ciclo de control de cada nodo
def main():
    #Con esto permitimos la ejecución en distintas computadoras
    parser = argparse.ArgumentParser(description="Nodo de Clúster Sur")
    parser.add_argument("--nombre", required=True, help="Nombre del nodo (ej. 'Computadora A')"#Sugerencia)
    parser.add_argument("--fallar-en-mes", type=int, default=None, help="Mes en el que el nodo simulará una caída")
    args = parser.parse_args()

    df = cargar_datos()
    conn = conectar_db()
    print(f"[{args.nombre}] Conectado al clúster y listo para trabajar.")

    #Realizamos el proceso de reclamar tarea que calculara las metricas
    while True:
        mes, todo_terminado = reclamar_siguiente_tarea(conn, args.nombre)
        if todo_terminado:
            print(f"[{args.nombre}] Los 12 meses están completados. Apagando nodo.")
            break

        if mes is None:
            #Espera 1 segundo antes de volver a vigilar por si el otro nodo cae
            time.sleep(1.0)
            continue

        procesar_mes(conn, df, args.nombre, mes, args.fallar_en_mes)

    conn.close()


if __name__ == "__main__":
    main()
