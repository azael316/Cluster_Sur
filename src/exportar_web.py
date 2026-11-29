from datetime import datetime
import json
import sqlite3
from pathlib import Path
import pandas as pd

csv_path = Path("data/usgs_sismos_2025.csv")
obs_path = Path("docs/data/observatorio.json")
db_path = Path("cluster.db")
ref_path = Path("docs/data/referencia.json")
out_path = Path("docs/data/recuperacion.json")

#Funcion de verificación y fabricacion de archivo .json
def main():
    #Verificamos que exista el archivo cluster.db
    if not db_path.exists():
        print("Error: No existe cluster.db. Ejecuta primero ./correr_cluster.sh")
        return
    
    #Conexion a la base de datos
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row

    #Leemos las tareas completadas
    filas_tareas = conn.execute("SELECT * FROM tareas ORDER BY mes ASC").fetchall()
    completadas = sum(1 for f in filas_tareas if f["estado"] == "completado")

    #Condicion de incompletitud
    if completadas < 12:
        print(f"Aviso: Solo hay {completadas}/12 meses completados.")
        conn.close()
        return

    #Leemos la bitacora
    filas_bitacora = conn.execute(
        "SELECT * FROM bitacora_eventos ORDER BY marctiemp ASC"
    ).fetchall()
    conn.close()

    #La cantidad de eventos que se rescataron después del fallo
    meses_rescatados = sorted(
        list({f["mes"] for f in filas_bitacora if f["evento"] == "falla_detectada"})
    )

    #Lista de meses
    meses_salida = []
    total_sismos_anual = 0

    for f in filas_tareas:
        max_sismo = json.loads(f["max_sismo_json"]) if f["max_sismo_json"] else None
        total_sismos_anual += f["total_sismos"]

        meses_salida.append({
            "mes": f["mes"],
            "nodo": f["nodo"],
            "rescatado": f["mes"] in meses_rescatados,
            "total_sismos": f["total_sismos"],
            "promedio_magnitud": f["promedio_magnitud"],
            "max_sismo": max_sismo,
        })

    #Validación con la referencia
    validado = False
    if ref_path.exists():
        with open(ref_path, "r", encoding="utf-8") as fp:
            ref_data = json.load(fp)

        lista_ref = ref_data.get("por_mes", [])
        ref_por_mes = {m["mes"]: m for m in lista_ref if "mes" in m}

        if len(ref_por_mes) == 12:
            #Verificamos solo el total de meses
            validado = all(
                m["total_sismos"] == ref_por_mes[m["mes"]]["total"]
                for m in meses_salida
            )

    #Cambio de formato de hora
    bitacora_salida = [
        {
            "hora": datetime.fromtimestamp(b["marctiemp"]).strftime("%H:%M:%S"),
            "nodo": b["nodo"],
            "evento": b["evento"],
            "mes": b["mes"],
            "detalle": b["detalle"],
        }
        for b in filas_bitacora
    ]

    #Almacenamietno
    resultado_final = {
        "resumen": {
            "total_sismos_anual": total_sismos_anual,
            "fallas_detectadas": len(meses_rescatados),
            "meses_rescatados": meses_rescatados,
            "validado_contra_referencia": validado,
        },
        "meses": meses_salida,
        "bitacora": bitacora_salida,
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as fp:
        json.dump(resultado_final, fp, indent=2, ensure_ascii=False)

    print(f"Archivo generado en {out_path}")
    print(f"  - Total sismos: {total_sismos_anual}")
    print(f"  - Meses rescatados: {meses_rescatados}")
    print(f"  - Validado contra referencia.json: {validado}")
    
def clasificar_profundidad(profundidad):
    if profundidad < 70:
        return "superficial"
    if profundidad < 300:
        return "intermedio"
    return "profundo"


def exportar_observatorio():
    if not csv_path.exists():
        print(f"Error: No existe {csv_path}")
        return

    df = pd.read_csv(csv_path)
    df["time_dt"] = pd.to_datetime(df["time"])
    df["mes"] = df["time_dt"].dt.month

    col_lat = "lat" if "lat" in df.columns else "latitude"
    col_lon = "lon" if "lon" in df.columns else "longitude"

    todos_sismos = []
    por_mes = []

    for mes in range(1, 13):
        df_mes = df[df["mes"] == mes].sort_values("time_dt")
        sismos_mes = []
        for _, row in df_mes.iterrows():
            prof = round(float(row["depth"]), 1)
            evento = {
                "id": str(row["id"]),
                "time": str(row["time"]),
                "mes": int(mes),
                "lat": round(float(row[col_lat]), 4),
                "lon": round(float(row[col_lon]), 4),
                "depth": prof,
                "categoria_profundidad": clasificar_profundidad(prof),
                "mag": round(float(row["mag"]), 1),
                "place": str(row["place"]),
            }
            sismos_mes.append(evento)
            todos_sismos.append(evento)

        por_mes.append({
            "mes": mes,
            "total": len(sismos_mes),
            "promedio_magnitud": round(float(df_mes["mag"].mean()), 2) if len(df_mes) > 0 else 0.0,
            "sismos": sismos_mes,
        })

    salida_obs = {
        "fuente": "USGS ComCat (M >= 4.5, 2025, América Latina)",
        "total_sismos": len(todos_sismos),
        "por_mes": por_mes,
        "sismos": todos_sismos,
    }

    obs_path.parent.mkdir(parents=True, exist_ok=True)
    with open(obs_path, "w", encoding="utf-8") as fp:
        json.dump(salida_obs, fp, indent=2, ensure_ascii=False)

    print(f"Archivo generado en {obs_path} ({len(todos_sismos)} sismos)")


if __name__ == "__main__":
    main()
    exportar_observatorio()