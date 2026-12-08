# Atlas de Recarga

**Visor municipal de infraestructura pública de recarga eléctrica en la Comunitat Valenciana.**

Atlas de Recarga ayuda a los equipos que planifican la infraestructura de recarga a elegir qué municipios estudiar con más detalle. El mapa reúne la oferta pública registrada y el parque de vehículos con Distintivo 0, con avisos sobre las instalaciones cuya asignación municipal sigue pendiente.

La **versión 1.2** incorpora una portada, una página de datos y metodología y un análisis del municipio y sus colindantes. El visor cubre **542 municipios y 33 comarcas**. Incluye seis perfiles municipales y una capa con **1.517 instalaciones georreferenciadas** del inventario. Es el producto del Trabajo de Fin de Máster de Carlos Peñalver.

![Mapa de perfiles municipales de Atlas de Recarga con la ficha de Albatera abierta](docs/entregas/imagenes/atlas-de-recarga-v1.jpg)

## Ejecutar el visor

Con Python 3 instalado, ejecuta estos comandos:

```console
git clone https://github.com/forzau/TFM_Carlos_Penalver.git
cd TFM_Carlos_Penalver
python -m http.server 8000 --bind 127.0.0.1 --directory desarrollo/frontal
```

Entra en la [portada local](http://127.0.0.1:8000/) y pulsa «Abrir el visor». También puedes ir directamente al [visor](http://127.0.0.1:8000/visor.html) o a [Datos y metodología](http://127.0.0.1:8000/metodologia.html). La web usa HTML, CSS y JavaScript y carga los datos que vienen en el repositorio. [Instrucciones y recorridos de prueba](desarrollo/frontal/README.md).

La [versión web de Atlas de Recarga](https://atlas-de-recarga.carlospenalverperez.workers.dev/) está disponible en Cloudflare. También existe una [versión de pruebas](https://atlas-de-recarga-pruebas.carlospenalverperez.workers.dev/). La [guía de despliegue](desarrollo/frontal/DESPLIEGUE.md) explica cómo generar y comprobar la copia estática y el flujo de publicación previsto.

## Qué puedes hacer

- **Explorar el territorio.** Buscar municipios y seleccionar varias comarcas, provincias o perfiles a la vez. Cambiar el mapa entre perfiles, puntos de recarga validados y vehículos con Distintivo 0.
- **Comparar municipios.** Consultar la ficha y los municipios colindantes, abrir el resumen comarcal o comparar hasta tres municipios con sus indicadores y avisos.
- **Examinar la oferta registrada.** Consultar las coordenadas, los puntos, los conectores y el estado de asignación de las instalaciones del inventario. Abrir su ubicación en Google Maps.
- **Revisar casos.** Explorar el parque y la oferta del municipio y su entorno en la dispersión. Abrir el desglose de la ficha o guardar municipios en una lista del navegador y exportarla a CSV.

Para un primer recorrido, busca **Albatera**. Su ficha muestra 10 puntos de recarga con municipio validado y un aviso de asignación pendiente. Desde allí puedes abrir la Vega Baja y comparar Albatera con un municipio colindante como Crevillent.

## Datos y metodología

El parque con Distintivo 0 procede de la DGT y sirve como aproximación a la demanda potencial de **2025**. La oferta usa la copia del inventario público del MITECO capturada el **18 de octubre de 2026**. Cada total municipal suma los puntos de las instalaciones con asignación validada. El INE aporta la población, el IGN los límites municipales y la Generalitat Valenciana la referencia comarcal. [Procedencia de los datos incluidos en el visor](desarrollo/frontal/README.md#procedencia-de-la-copia-incluida).

El modelado comparó una segmentación de referencia, k-means y mezclas gaussianas. El visor utiliza **k-means con seis perfiles** calculados para 541 municipios a partir de los recuentos de vehículos y puntos de recarga validados. Puebla de San Miguel conserva su ficha y aparece como «Sin perfil». Evaluar un emplazamiento concreto requiere contrastar potencia, uso y disponibilidad con fuentes operativas.

## Estructura del repositorio

| Ruta | Contenido |
| --- | --- |
| [`desarrollo/frontal/`](desarrollo/frontal/) | Web, datos para su ejecución local y exportador. |
| [`src/datos_y_preparacion/`](src/datos_y_preparacion/) | Flujo Bronze, Silver y Gold con validaciones por fuente. |
| [`src/modelado/`](src/modelado/) | Segmentación de referencia, comparación de modelos y verificaciones. |
| [`resultados/informes/modelado/`](resultados/informes/modelado/RESULTADOS.md) | Resultados, métricas y figuras de la comparación. |
| [`tests/`](tests/) | Pruebas de preparación, modelado y trazabilidad. |

## Documentación del TFM

1. [Problema y propuesta de producto](docs/entregas/01_ideas_producto.md).
2. [Fuentes y preparación de datos](docs/entregas/02_datos_y_preparacion.md).
3. [Segmentación y evaluación](docs/entregas/03_machine_learning.md).
4. [Diseño del frontal y experiencia de usuario](docs/entregas/04_diseno_frontal_ux.md).
5. [MLOps e inferencia por lotes](docs/entregas/05_mlops.md).

## Reproducir la preparación y el modelado

La reproducción completa requiere Python 3.12 y las copias originales que describe el [catálogo de entradas](config/catalogo_bronze.json). Los originales y las bases completas se guardan fuera del repositorio. El [mapa de la estructura](docs/ESTRUCTURA.md) describe los puntos de entrada y las salidas.

Desde la raíz, en PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -c "import duckdb; c=duckdb.connect(config={'extension_directory':'.venv/duckdb_extensions'}); c.execute('INSTALL spatial'); c.close()"
.\.venv\Scripts\python.exe -m src.datos_y_preparacion --comprobar-entradas
.\.venv\Scripts\python.exe -m src.datos_y_preparacion
.\.venv\Scripts\python.exe -m src.modelado
```

La preparación escribe tablas y manifiestos en `resultados/entrega02/`. El modelado utiliza los datos Gold y genera sus propias salidas de comparación y verificación. La [guía del visor](desarrollo/frontal/README.md#regenerar-los-datos-del-visor) indica qué versiones utiliza el exportador.

Para ejecutar las pruebas desde la raíz:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -t .
```

## Inferencia por lotes

Con Python 3.12 y desde la raíz, asigna perfiles de K-means a los dos municipios del ejemplo y comprueba la copia que consume el visor:

```console
python -m src.mlops predecir datos/ejemplos/municipios.json predicciones.json
python -m src.mlops verificar-visor desarrollo/frontal/datos/municipios.json
```

El comando carga el modelo `champion` del registro y devuelve el perfil numérico por código INE. La [ficha de MLOps](docs/entregas/05_mlops.md) explica el contrato, el registro y las métricas. El visor sirve las asignaciones precalculadas en un sitio estático.

## Ejecutar con Docker

```console
docker build --tag atlas-de-recarga:1.2 .
docker run --rm --publish 127.0.0.1:8000:8000 atlas-de-recarga:1.2
```

El contenedor sirve la [portada local](http://127.0.0.1:8000/). La guía de
[MLOps](docs/entregas/05_mlops.md#arquitectura-y-control-de-calidad) incluye
el comando de salud y las comprobaciones automatizadas.
