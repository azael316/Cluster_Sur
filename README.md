# Clúster Sísmico Sur (`Cluster_Sur`)

Simulación de procesamiento distribuido tolerante a fallas sobre el catálogo sísmico de América Latina 2025 (USGS ComCat, $M \ge 4.5$), con exportación automatizada de métricas y visualización interactiva en web.

**Sitio en vivo:** https://azael316.github.io/Cluster_Sur/

---

## Arquitectura del Sistema

El sistema divide el procesamiento anual de **898 eventos sísmicos** (12 meses) entre nodos trabajadores coordinados mediante una base de datos central en SQLite (`cluster.db`):

1. **Ingesta y particionamiento:** Lee el catálogo base (`data/usgs_sismos_2025.csv`) y asigna cada mes a un nodo *worker*.
2. **Tolerancia a fallas y recuperación:** Durante la ejecución se simula la caída de un nodo encargado del **Mes 3** (79 registros). El coordinador detecta la falta de respuesta, registra el incidente en bitácora y reasigna la tarea para rescatar el 100 % de los registros sin pérdida de datos.
3. **Validación contra referencia:** El módulo `src/referencia.py` contrasta el total procesado por el clúster contra el cálculo secuencial directo para garantizar integridad total (`validado_contra_referencia: true`).
4. **Exportación para interfaz web:** `src/exportar_web.py` genera los artefactos JSON consumidos por el frontend en `docs/data/`:
   * `observatorio.json`: Catálogo completo de 898 sismos agrupados por mes y clasificados por profundidad (`superficial` $< 70$ km, `intermedio` $70$–$300$ km, `profundo` $\ge 300$ km).
   * `recuperacion.json`: Resumen de ejecución, estado por nodo/mes y bitácora cronológica del rescate.
   * `referencia.json`: Conjunto testigo de validación.
5. **Automatización (CI/CD):** El flujo `.github/workflows/simulacion.yml` ejecuta el clúster en GitHub Actions ante cambios en `src/`, `data/` o `correr_cluster.sh`, actualiza los JSON y despliega automáticamente en GitHub Pages.

---

## Estructura del Repositorio

```text
Cluster_Sur/
├── .github/workflows/
│   └── simulacion.yml        # Automatización de simulación y despliegue en GitHub Actions
├── data/
│   └── usgs_sismos_2025.csv  # Dataset fuente (USGS ComCat 2025, M >= 4.5)
├── docs/                     # Frontend publicado en GitHub Pages
│   ├── data/
│   │   ├── observatorio.json # Datos del mapa y tabla interactiva
│   │   ├── recuperacion.json # Métricas de nodos y bitácora de recuperación
│   │   └── referencia.json   # Datos de referencia para validación
│   ├── app.js                # Lógica de visualización, filtros y mapa Leaflet
│   ├── index.html            # Estructura del dashboard
│   └── styles.css            # Estilos de la interfaz
├── src/                      # Código fuente del coordinador, workers y exportadores
│   ├── exportar_web.py       # Generador de observatorio.json y recuperacion.json
│   └── referencia.py         # Generador de referencia.json
├── correr_cluster.sh         # Script orquestador de la simulación con inyección de falla
└── README.md
```

---

## Ejecución en Local

### Requisitos
* Python 3.10 o superior
* Biblioteca `pandas` (`pip install pandas`)
* SQLite3

### Pasos

1. **Clonar el repositorio:**
   ```bash
   git clone https://github.com/azael316/Cluster_Sur.git
   cd Cluster_Sur
   ```

2. **Ejecutar la simulación y generar los JSON:**
   ```bash
   chmod +x correr_cluster.sh
   ./correr_cluster.sh
   python3 src/referencia.py
   python3 src/exportar_web.py
   ```

3. **Visualizar el dashboard en el navegador:**
   ```bash
   python3 -m http.server 8000 --directory docs
   ```
   Abre `http://localhost:8000` en tu navegador.