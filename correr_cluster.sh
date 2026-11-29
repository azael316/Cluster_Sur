# Asegurar que se ejecuta desde la raíz del proyecto
if [ ! -f "./src/nodo.py" ]; then
    echo "Error: Ejecuta este script desde la carpeta raíz (donde está la carpeta src/)."
    exit 1
fi

# Si presionas Ctrl+C, detiene ambos workers para que no queden procesos sueltos
trap 'kill $(jobs -p) 2>/dev/null || true' EXIT

echo "=== 1. Reiniciando base de datos (cluster.db) ==="
python3 ./src/init_db.py

echo "=== 2. Arrancando nodos trabajadores en paralelo ==="
python3 ./src/nodo.py --nombre "Computadora A" --fallar-en-mes 3 &
PID_A=$! & sleep 0.5

python3 ./src/nodo.py --nombre "Computadora B" &
PID_B=$!


# Esperar a que Computadora B termine los 12 meses (Computadora A caerá en el mes 3)
wait $PID_A 2>/dev/null || true
wait $PID_B

echo "=== 3. Simulación completada con éxito ==="
