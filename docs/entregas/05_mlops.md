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
