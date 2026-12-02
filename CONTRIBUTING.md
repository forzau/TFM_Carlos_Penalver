# Contribuir a Atlas de Recarga

Crea una rama de trabajo a partir de `main` y agrupa cada cambio verificable
en un commit. La implementación de MLOps se revisa en `desarrollo/mlops`.
Abre una pull request hacia `main` con los comandos que ejecutaste y las
evidencias de pruebas. Para revertir un cambio ya publicado, usa
`git revert` sobre el commit correspondiente y revisa sus dependencias.

Prepara Python 3.12 como indica el [README](README.md) y ejecuta la suite
desde la raíz con `python -m unittest discover -s tests -t .`. Si cambias
el modelo o los datos que ve el navegador, verifica el contrato batch y
ejecuta `python -m src.mlops verificar-visor desarrollo/frontal/datos/municipios.json`.

Versiona únicamente las entradas, salidas agregadas y artefactos declarados
para el producto. Mantén fuera de Git las fuentes originales, las
credenciales y los resultados de trabajo completos. Antes de promover un
modelo, revisa su ficha, sus perfiles y el mecanismo de
[promoción](docs/entregas/05_mlops.md#comparación-y-promoción).