import json
from pathlib import Path
import pandas as pd

csv_path = Path("../data/usgs_sismos_2025.csv")
out_path = Path("../docs/data/referencia.json")


def clasificar_profundidad(depth_km: float) -> str:
    if depth_km < 70:
        return "superficial"
    elif depth_km <= 300:
        return "intermedio"
    return "profundo"


def main():
    #Convertimos el arvhivo a dataframe
    df = pd.read_csv(csv_path)
    df["fecha"] = pd.to_datetime(df["time"], utc=True)
    df = df[df["fecha"].dt.year == 2025].copy()

    #Calculamos la profundidad
    df["mes"] = df["fecha"].dt.month
    df["categoria_profundidad"] = df["depth"].apply(clasificar_profundidad)
    df = df.rename(columns={"latitude": "lat", "longitude": "lon"})

    #Creamos las características del evento
    columnas_evento = [
        "id", "time", "mes", "lat", "lon",
        "depth", "categoria_profundidad", "mag", "place"
    ]

    #Agrupamos la informacion de los sismos por mes
    por_mes = []
    for m in range(1, 13):
        #Tabla del mes
        df_mes = df[df["mes"] == m]
        total = int(len(df_mes))

        #Calculamos datos sobre los sismos
        if total > 0:
            #Numero de sismos
            sismos = df_mes[columnas_evento].to_dict(orient="records")
            #Promedio de magnitud
            promedio_mag = round(float(df_mes["mag"].mean()), 2)
            #Valor máximo del sismo
            max_sismo = max(sismos, key=lambda s: s["mag"])
        else:
            sismos = []
            promedio_mag = 0.0
            max_sismo = None

        por_mes.append({
            "mes": m,
            "total": total,
            "promedio_magnitud": promedio_mag,
            "max_sismo": max_sismo,
            "sismos": sismos,
        })

    #Objeto que usaremos para JSON
    resultado = {
        "fuente": "USGS ComCat (M >= 4.5, 2025, América Latina)",
        "total_sismos": int(len(df)),
        "por_mes": por_mes,
    }

    #
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as f:
        json.dump(resultado, f, ensure_ascii=False, indent=2)

    print(f"Total procesado: {resultado['total_sismos']} sismos")
    for item in por_mes:
        print(
            f"  Mes {item['mes']:02d}: {item['total']} sismos | "
            f"Mag. promedio: {item['promedio_magnitud']}"
        )


if __name__ == "__main__":
    main()
