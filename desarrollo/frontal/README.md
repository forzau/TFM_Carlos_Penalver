# Atlas de Recarga

Visor municipal de oferta de recarga pública y demanda potencial de la
Comunitat Valenciana.

## Ejecutar el visor

Con Python 3 disponible, ejecuta este comando desde la raíz del repositorio:

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory desarrollo/frontal
```

En la [portada local](http://127.0.0.1:8000/) encontrarás «Abrir el visor» y
el enlace a [Datos y metodología](http://127.0.0.1:8000/metodologia.html).
El [visor](http://127.0.0.1:8000/visor.html) se puede abrir directamente. El JSON incluido en
`desarrollo/frontal/datos/municipios.json` contiene los recintos, indicadores,
perfiles, comarcas, municipios colindantes e instalaciones representadas. La ejecución
utiliza la biblioteca estándar de Python y los archivos incluidos. Para detener el servidor,
pulsa Ctrl+C.

Si el navegador muestra una versión anterior del visor, abre la dirección
del servidor y pulsa Ctrl+F5 una vez para renovar los archivos en caché.

## Prueba rápida

El visor y la página de metodología comparten «Inicio», «Visor» y «Datos y
Metodología» en la barra superior. En el visor, «Visor» vuelve a los filtros
del mapa. Junto al título, «Análisis» abre el gráfico de dispersión y «Para
revisar» muestra la lista y el número de municipios guardados.

| Buscar | Ficha esperada |
| --- | --- |
| `Hondon de las Nieves` | Parque intermedio y pocos puntos · 77 vehículos · 2 puntos · 2.775 habitantes. |
| `Albatera` | Parque elevado y muchos puntos · aviso de una instalación con asignación municipal pendiente. |
| `Puebla de San Miguel` | Sin perfil · 65 vehículos · 0 puntos · 53 habitantes · aviso de exclusión. |

Desde la ficha de Albatera, abre El Baix Segura / la Vega Baja para ver sus
27 municipios. En «Ver municipios colindantes» aparecen siete, entre ellos
Crevillent, de El Baix Vinalopó. Añade ambos municipios a la comparación para
ver sus cifras y avisos en paralelo. Se pueden comparar hasta tres municipios.

El resumen de la Vega Baja muestra 27 municipios, 321 puntos de recarga
validados y 8 municipios con avisos de recarga. Sus totales y su lista abarcan
todas las comarcas seleccionadas. La lista se puede ordenar por municipio,
puntos de recarga o vehículos con Distintivo 0.

Usa «Colorear por» para elegir el perfil, los puntos de recarga validados o
los vehículos con Distintivo 0. Cada indicador emplea los mismos rangos con
cualquier filtro. El cero y los datos ausentes tienen categorías propias.
Los perfiles se ordenan de menor a mayor mediana de vehículos con Distintivo 0
por municipio. «Sin perfil» aparece al final.

«Guardar para revisar» añade un municipio a una lista que conserva su contenido
al recargar en el mismo navegador. Ábrela desde «Para revisar» en la parte
superior. «Exportar CSV» incluye el código INE, la comarca, las cifras, el
perfil y los avisos. El archivo usa UTF-8 y punto y coma como separador.

Activa «Mostrar instalaciones» y elige una comarca o un municipio. El mapa
sitúa las instalaciones registradas por coordenada. Cada ubicación pendiente
se distingue en la leyenda y conserva su aviso en el detalle. El desplegable
permite consultar cada instalación cuando varias comparten ubicación.
Al seleccionar una instalación verás su latitud y longitud en grados decimales
(WGS 84) y podrás abrir esas coordenadas en Google Maps en otra pestaña.

Abre «Dispersión municipal», debajo del mapa, para ver los vehículos con
Distintivo 0 frente a los puntos validados. En «Ámbito», elige «Municipio y
colindantes» para sumar las cifras de cada municipio y sus colindantes de la
Comunitat Valenciana. Los filtros eligen los municipios de referencia y el
color representa su perfil municipal. La parte inferior derecha del gráfico
ayuda a localizar ámbitos con más vehículos y menos puntos.

Los ejes aplican `log(1 + valor)` y las marcas muestran los recuentos en sus
unidades originales. Al pulsar una marca en ese ámbito se abre el desglose
de la ficha. Si varios municipios tienen las mismas cifras, elige uno de la lista. Por
ejemplo, Vallanca registra 0 vehículos y 0 puntos en el municipio, mientras
que sus cuatro colindantes reúnen 223 vehículos y 2 puntos validados.

Puedes marcar varias comarcas, provincias y perfiles. Cada desplegable admite
cualquiera de las opciones marcadas y el mapa aplica todos los filtros activos.
Con todas las casillas de un desplegable vacías, ese filtro incluye todas sus
opciones. «Restablecer» limpia la búsqueda y las selecciones. Las sugerencias
se abren en el buscador y respetan los filtros.
Usa las flechas para recorrerlas, Intro para elegir y Esc para cerrar el
desplegable. El botón «Modo oscuro» está en la cabecera y guarda la elección
en el navegador.

## Datos

El exportador conserva los 542 municipios de Gold `20261020T153200478279Z` y
añade las 541 asignaciones de K-means k6 de la ejecución
`20261111T161605225327Z` por código municipal. Comprueba cobertura, claves y
coincidencia de ambos recuentos. La etiqueta de cada grupo procede del apartado
5 de la Entrega 03. El mapa usa el plano EPSG:25830 de Gold y conserva los
recintos, sus partes y sus huecos en trazados con resolución de un metro.

La tabla `datos/comarcas.csv` relaciona los códigos INE con 33 comarcas. El
exportador comprueba que cubre los 542 códigos de Gold. Los municipios colindantes
se calculan a partir de tramos compartidos de longitud positiva entre los
recintos de Gold. Un contacto en un único punto queda fuera del cálculo.

La capa de instalaciones usa `gold_recarga_instalaciones` de la misma versión
de Gold. Representa la copia del 18 de octubre de 2026 con 1.517 instalaciones
georreferenciadas. En 51 casos la asignación municipal está pendiente. Para
ubicarlos se usa el recinto que contiene sus coordenadas, con el estado pendiente
visible. Los recuentos municipales suman las instalaciones con código validado.
Las cifras del detalle corresponden a esa fecha de captura.

El indicador de vehículos aproxima demanda potencial. El de recarga cuenta
puntos de la copia registrada cuya instalación tiene una asignación municipal
admitida. Los perfiles describen similitudes en ambos recuentos y sirven para
elegir municipios que estudiar con más detalle.

## Regenerar los datos del visor

La [preparación de datos](../../docs/entregas/02_datos_y_preparacion.md) y el
[modelado](../../docs/entregas/03_machine_learning.md) se ejecutan por separado.
Para regenerar el JSON hay que disponer de las tablas de municipios e
instalaciones de Gold, la salida de modelado, la tabla comarcal incluida y
DuckDB 1.5.0 con la extensión `spatial`, instalada según las instrucciones del
README principal. Desde la raíz, con el entorno activado, ejecuta:

```powershell
python desarrollo/frontal/exportar.py
```

Si cambia la copia de recarga, actualiza en `metodologia.html` la fecha de
captura indicada por `versiones.captura_recarga` en el JSON exportado.

## Procedencia de la copia incluida

El visor incluye indicadores agregados por municipio y una capa de instalaciones
derivada del inventario público de recarga. Los recintos se han proyectado y
convertido en trazados SVG. Las cifras se han unido por código municipal y se
han añadido los perfiles calculados en el proyecto.

- Recintos del [IGN](https://www.ign.es/web/es/ign/portal/ide-area-nodo-ide-ign),
  copia del 15 de octubre de 2026. Obra derivada de BDLJE CC-BY 4.0 ign.es.
  [Licencia y reconocimiento del producto](https://centrodedescargas.cnig.es/CentroDescargas/detalleArchivo?sec=12408588).
- Vehículos con Distintivo 0 de los
  [datos municipales de la DGT de 2025](https://www.dgt.es/menusecundario/dgt-en-cifras/dgt-en-cifras-resultados/dgt-en-cifras-detalle/Datos-municipales-informacion-general-2025/).
- Puntos de recarga del [inventario público del MITECO](https://catalogo.datosabiertos.miteco.gob.es/catalogo/api/3/action/package_show?id=6ee8d46f-93bd-478f-8e29-3ba4f6d8405c),
  copia del 18 de octubre de 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es).
- Población municipal del [Censo anual de población del INE](https://ine.es/dyngs/INEbase/es/operacion.htm?c=Estadistica_C&cid=1254736176992&idp=1254735572981&menu=resultados),
  año 2025, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es).
- Comarcas del anexo cartográfico publicado en el artículo 228 de la
  [Ley 8/2022 de la Generalitat](https://www.boe.es/buscar/doc.php?id=BOE-A-2023-5482),
  cruzado con la relación de códigos municipales del INE de 2025. Tres variantes
  de nombre se conciliaron manualmente con su código INE: la Granja Rocamora
  (`03074`), Alfarp (`46026`) y Bicorb (`46071`).
