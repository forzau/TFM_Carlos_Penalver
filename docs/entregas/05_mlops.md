# MLOps de Atlas de Recarga

Atlas de Recarga publica perfiles municipales calculados por lotes. La
preparación y el modelado se ejecutan fuera del servidor estático. El
navegador carga el JSON versionado del visor. El comando de inferencia
permite repetir la asignación de un lote con el modelo registrado.

## Ficha de K-means k6

| Campo | Evidencia |
| --- | --- |
| Uso previsto | Describir patrones conjuntos de parque con Distintivo 0 y oferta pública registrada, para elegir municipios que estudiar con más detalle. |
| Versión de referencia operativa | `kmeans-k6-v1`, los seis grupos de Atlas de Recarga 1.0. |
| Entrenamiento | 541 municipios de Gold `20261020T153200478279Z`. Parque DGT 2025 y copia del MITECO del 18 de octubre de 2026. Puebla de San Miguel conserva su ficha sin perfil. |
| Transformación | `log1p` y estandarización por variable. Se asigna el índice del centro más cercano. |
| Evaluación descriptiva | Silhouette interna 0,4786, ARI espacial medio 0,9550 y mínimo 0,8784. Los seis perfiles tienen entre 27 y 162 municipios. |
| Límites | La evaluación describe la fotografía usada en el ajuste. Los recuentos aproximan el parque domiciliado y la oferta registrada. La potencia, el uso y la disponibilidad requieren otra evidencia. |

La [Entrega 03](03_machine_learning.md) describe la selección y la
[comparación completa](../../resultados/informes/modelado/RESULTADOS.md)
recoge métricas, sensibilidad a avisos y verificaciones. El baseline
heurístico de esa entrega es una referencia de investigación. El alias
`baseline` del registro identifica la primera versión operativa del modelo.

## Firma y registro

La entrada es una lista JSON de municipios, con el código INE de cinco
dígitos como texto y los campos `vehiculos_distintivo_0` y
`puntos_con_municipio_admitido` como enteros no negativos. Cada código debe
ser único en el lote. El comando devuelve `version_modelo` y una lista de
`asignaciones` con `codigo_municipio` y `perfil` entero. Conserva el orden
de la entrada, rechaza los datos inválidos y escribe la salida completa de
forma atómica. Los índices de los perfiles identifican grupos y sus
etiquetas dependen de la versión desplegada.

El [registro en Git](../../src/mlops/registro/) guarda cada versión como
JSON con los centros, la transformación, la procedencia y la firma de las
variables. El índice contiene los alias y el SHA-256 de cada artefacto.
Se crea un identificador nuevo `kmeans-k<K>-v<N>` para un nuevo ajuste.
El índice `champion` determina la versión que se usa por defecto. El
[ejemplo](../../datos/ejemplos/municipios.json) contiene dos filas de la
copia municipal publicada.

```console
python -m src.mlops predecir datos/ejemplos/municipios.json predicciones.json
python -m src.mlops verificar-visor desarrollo/frontal/datos/municipios.json
```

La primera orden produce los perfiles 4 y 3 en ese orden. La segunda
compara el modelo registrado con los 541 perfiles que carga el visor y
comprueba la huella de sus entradas.
## Reproducir el ajuste desde un clon

Con las dependencias de `requirements.txt` instaladas, ejecuta:

```console
python -m scripts.mlops_entrenar desarrollo/frontal/datos/municipios.json
python -m scripts.mlops_entrenar desarrollo/frontal/datos/municipios.json --minimo
```

La primera orden toma los dos recuentos públicos de los 541 municipios de
entrenamiento, comprueba su huella y repite el ajuste principal con los
mismos parámetros y semilla. Compara la partición con el baseline operativo
usando ARI e informa si coincide. El modo mínimo ajusta dos grupos con 24
municipios para probar la ruta de entrenamiento. La reproducción completa
de Bronze, Gold y las comparaciones de estabilidad sigue el [README](../../README.md)
y usa las copias originales que indica el catálogo.

## Comparación y promoción

`kmeans-k5-v1` es el `challenger` de la primera revisión. Es la
alternativa de menor complejidad que se contrastó directamente con seis
perfiles en la decisión del producto. En la misma ejecución tiene mayor
ARI espacial medio (0,9639 frente a 0,9550), menor silhouette interna
(0,4580 frente a 0,4786) y menor ARI espacial mínimo (0,7142 frente a
0,8784). Ambos modelos cubren los 541 municipios.

```console
python -m src.mlops comparar-modelos
python -m src.mlops promover desarrollo/frontal/datos/municipios.json
```

La promoción es manual. Compara métricas de la misma edición y ejecución
de evaluación. Exige cobertura completa, alguna mejora y ningún retroceso
en cobertura, silhouette interna o ARI espacial mínimo. Si pasa, requiere
una copia regenerada del visor con los perfiles del candidato y comprueba
sus asignaciones antes de cambiar los alias. La pull request debe incluir
ficha, etiquetas y datos del visor de esa versión. La comparación de
referencia bloquea la promoción a k5. Para volver a una versión publicada,
revierte juntos el cambio de alias y su copia del visor.

## Observabilidad y revisión del ajuste

El comando batch emite un evento JSON por lote en la salida de errores.
Cada evento registra fecha UTC, nivel, mensaje, versión y duración. Los
lotes procesados incluyen el número de municipios. Para conservarlos:

```console
python -m src.mlops predecir datos/ejemplos/municipios.json predicciones.json 2> eventos.jsonl
python -m src.mlops monitorizar eventos.jsonl desarrollo/frontal/datos/municipios.json nuevo-lote.json
```

La última orden espera una fotografía nueva en el formato de entrada batch
con los mismos 541 códigos. Compara los dos recuentos con la copia de
referencia, cuya huella consta en el registro. Devuelve lotes correctos y
fallidos, volumen, versiones usadas y duración media de los lotes correctos.
Para detectar drift usa la distancia de variación total entre histogramas
con cortes fijos en recuentos. Un valor de 0,15 o más en cualquiera de las
dos variables genera una alerta y termina con código 2. El umbral inicial
se prueba con una variante sintética de la copia publicada.

Ante una nueva edición de la DGT o del MITECO, valida cobertura, fechas y
consistencia de las entradas antes de comparar. Ante una alerta, revisa
primero el origen del cambio y los municipios con incidencias. Si la
variación corresponde a los datos actualizados, reevalúa el champion y
un ajuste candidato sobre la misma edición y protocolo. Contrasta los
casos frontera y la interpretación de los perfiles antes de promover.

## Arquitectura y control de calidad

El visor se sirve desde un contenedor Python con HTML, CSS, JavaScript,
el logo y el JSON municipal. El modelo registrado y su CLI también están
en la imagen y se pueden ejecutar como un proceso batch. La preparación de
datos y el entrenamiento se ejecutan fuera del contenedor del visor.

```console
docker build --tag atlas-de-recarga:1.1 .
docker run --rm atlas-de-recarga:1.1 python -m src.mlops verificar-visor /srv/atlas/datos/municipios.json
docker run --detach --name atlas-recarga --publish 127.0.0.1:8000:8000 atlas-de-recarga:1.1
docker inspect --format '{{.State.Health.Status}}' atlas-recarga
```

Abre el [visor local](http://127.0.0.1:8000/visor.html). El estado
`healthy` confirma que el servidor responde para el JSON municipal. Usa
`docker stop atlas-recarga` y `docker rm atlas-recarga` al terminar.

El [workflow](../../.github/workflows/mlops.yml) ejecuta las pruebas del
repositorio, mide la cobertura global e impone un mínimo del 60 %
al paquete de MLOps. También comprueba lint, secretos, dependencias,
entrenamiento mínimo, reentrenamiento, inferencia desde un wheel
instalado y salud del contenedor. Examina el resultado de cada job en
GitHub Actions antes de considerar apto un cambio para integración. Para
hacer obligatorio el control en `main`, el administrador puede requerir
los checks `calidad` y `contenedor` en la protección de la rama.
El [notebook de perfiles](../../notebooks/perfiles_municipales.ipynb)
describe el reparto de la copia pública y conserva su salida ejecutada.
