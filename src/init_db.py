import sqlite3
import time
from pathlib import Path

#Ruta de la base de datos
db_path = Path("cluster.db")

#Iniciador de la base
def inicializar_db():
    # Eliminamos la base de datos previa para iniciar una prueba limpia
    for ext in ["", "-wal", "-shm"]:
        archivo = Path(f"{db_path}{ext}")
        if archivo.exists():
            archivo.unlink()

    #Conexion
    conn = sqlite3.connect(db_path)
    
    #Activar WAL para que dos programas lean y escriban sin bloquearse
    conn.execute("PRAGMA journal_mode=WAL;")

    ### Creamos la base de datos del estado de los calculos de cada computadora
    #con las características importantes:
    # mes
    # estado del cálculo
    # el nombre de la computadora que está haciendo dicho cálculo
    # la hora en que muere la computadora
    # numero de sismos
    # promedio_magnitud
    # sismo de mayor magnitud
    ###
    conn.execute("""
        CREATE TABLE tareas (
            mes INTEGER PRIMARY KEY,
            estado TEXT NOT NULL,
            nodo TEXT,
            ultimo_heartbeat REAL,
            total_sismos INTEGER,
            promedio_magnitud REAL,
            max_sismo_json TEXT
        );
    """)

    # Creamos la tabla de bitácora (registro de eventos y fallas)
    conn.execute("""
        CREATE TABLE bitacora_eventos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            marctiemp REAL NOT NULL,
            nodo TEXT NOT NULL,
            evento TEXT NOT NULL,
            mes INTEGER,
            detalle TEXT NOT NULL
        );
    """)

    #Definimos inicialmente en estado pendiente a todos los meses
    conn.executemany(
        "INSERT INTO tareas (mes, estado) VALUES (?, 'pendiente')",
        [(m,) for m in range(1, 13)],
    )

    # Registramos el arranque en la bitácora para la vista web
    conn.execute(
        """INSERT INTO bitacora_eventos (marctiemp, nodo, evento, mes, detalle)
           VALUES (?, ?, ?, ?, ?)""",
        (
            time.time(),
            "Coordinador",    #Este es quien corre todo el proceso
            "inicio",
            None,
            "Cola SQLite inicializada con los 12 meses de 2025.",
        ),
    )
    
    #Para almacenar los cambios que se hagan y no se queden en la RAM
    conn.commit()
    conn.close()
    
    print(f"Base de datos '{db_path}' creada con 12 tareas pendientes.")


if __name__ == "__main__":
    inicializar_db()
