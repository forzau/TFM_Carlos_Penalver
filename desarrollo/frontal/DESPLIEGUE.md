# Preparación del despliegue web

La web es estática: Cloudflare Workers Static Assets sirve la portada, el visor,
la metodología y el JSON precalculado. No se ejecutan Python, entrenamiento ni
inferencia al visitar el sitio. La configuración actual identifica un servicio
de **pruebas**, `atlas-de-recarga-pruebas`, disponible en [workers.dev](https://atlas-de-recarga-pruebas.carlospenalverperez.workers.dev/).
La primera versión publicada corresponde al commit `6b6a090` y a la versión
Cloudflare `3a038ab9-4df5-436a-98b2-0a14d9aa5174`.
La configuración `wrangler.produccion.jsonc` prepara un servicio independiente
llamado `atlas-de-recarga`; su publicación y URL definitiva están pendientes.

## Preparar y comprobar

Con Python 3 y Node.js 24.23.0 (la versión fijada en `.node-version`), desde la
raíz del repositorio:

```console
python scripts/preparar_web.py
npm ci
npx wrangler dev --local
```

El script copia únicamente los ocho recursos web y genera `_headers` en
`web-produccion/`, excluida de Git. Detiene el proceso si encuentra archivos
ajenos en la salida o si los recuentos de datos no coinciden con la versión
actual. Cuando se actualice el inventario hay que verificar los nuevos datos y
revisar explícitamente estos controles. No usa `dist/`, reservado al wheel Python.
Wrangler está fijado en `package-lock.json`; requiere Node >=22.12.0. La copia
del visor también sigue funcionando según las instrucciones del README principal.

## Antes de publicar

La configuración apunta al servicio de pruebas, separado de la futura producción.
Antes de una nueva publicación, revisar datos y pruebas, el nombre del servicio,
la cuenta y el coste previsto. El primer despliegue se realizó con Workers Free
y la autenticación local de Wrangler. El subdominio de cuenta ya existía.

```console
npx wrangler deploy --dry-run
npx wrangler deploy
```

Para el servicio definitivo, tras la autorización de publicación, usar
`npx wrangler deploy --config wrangler.produccion.jsonc`. La cuenta necesita
permisos para crear ese Worker. El token de GitHub para pruebas solo tiene acceso
al servicio de pruebas y no se utiliza para publicar el servicio definitivo.

No se deben guardar tokens ni identificadores privados en Git. La comparación
posterior de los ocho recursos y de tres rutas inexistentes se puede ejecutar así:

```console
python -m scripts.comprobar_web https://atlas-de-recarga-pruebas.carlospenalverperez.workers.dev
```

## Despliegue manual con GitHub Actions

El flujo `despliegue-pruebas.yml` está preparado para ejecución manual y llama
al workflow existente de calidad y contenedor. Solo si ambos terminan bien,
genera y comprueba la copia, despliega el servicio de pruebas y contrasta sus
archivos públicos. La ejecución está limitada a `desarrollo/despliegue`, usa
concurrencia serializada y requiere el entorno `cloudflare-pruebas`. El flujo
todavía no se ha ejecutado en GitHub ni activa despliegues automáticos.
En la propuesta de la rama `desarrollo/despliegue`, el workflow de calidad genera la web, ejecuta
las pruebas de empaquetado y comprueba ambas configuraciones con `--dry-run`, sin credenciales
ni publicación. Esta comprobación no sustituye una ejecución real del flujo manual.

El entorno `cloudflare-pruebas` de este repositorio está restringido a la rama
`desarrollo/despliegue` y requiere la aprobación del propietario. Para habilitar
el despliegue, añadir allí los secretos
`CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`; no enviarlos por chat ni
guardarlos en archivos. Generar el token siguiendo las [instrucciones oficiales](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/),
restringirlo a la cuenta y, cuando sea posible, al Worker de pruebas con el
permiso de edición mínimo. No añadir permisos de R2 ni de facturación. Revisar
la configuración y la rama antes de aprobar cada ejecución.

GitHub exige que un workflow con `workflow_dispatch` exista en la rama
predeterminada antes de permitir su ejecución manual. Por ello, este flujo no
se puede validar mediante dispatch mientras solo exista en la rama de desarrollo;
no se debe modificar `main` para saltarse la aprobación de integración. Esa
limitación debe resolverse con el responsable del repositorio antes del cierre.

## Costes y recuperación

No se necesita R2: el JSON actual mide aproximadamente 3,46 MB. El plan Free
admite 20.000 activos por versión y 25 MiB por archivo. Las solicitudes que
sirven activos estáticos sin ejecutar código Worker y su almacenamiento son
gratuitas según la [documentación de Cloudflare](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).
Las solicitudes que invoquen código Worker se contabilizan aparte; revisar
[límites vigentes](https://developers.cloudflare.com/workers/platform/limits/)
y consumo en el panel antes de introducir servicios adicionales. No se han
activado servicios de pago.

Antes de cada despliegue, registrar commit, versión y URL. Para recuperar una
versión previa, comprobar las versiones disponibles y usar el procedimiento
de [rollback de Cloudflare](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/),
o regenerar y desplegar el commit anterior tras verificar sus datos. La copia
generada se puede volver a crear desde los archivos versionados; regenerar el
JSON original requiere las entradas de preparación y modelado descritas en el
README del frontal. Para desactivar el servicio se revisarán primero sus rutas
y se retirará el Worker de pruebas desde el panel, tras confirmar su identidad.
