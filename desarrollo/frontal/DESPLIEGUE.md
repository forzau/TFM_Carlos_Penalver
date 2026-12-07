# Preparación del despliegue web

La web es estática: Cloudflare Workers Static Assets sirve la portada, el visor,
la metodología y el JSON precalculado. No se ejecutan Python, entrenamiento ni
inferencia al visitar el sitio. La configuración actual identifica un servicio
de **pruebas**, `atlas-de-recarga-pruebas`; todavía no hay una URL publicada.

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

Completar las pruebas funcionales y de visualización, revisar atribuciones y
conceder autorización expresa para la primera publicación. Una vez autorizada,
se requiere una cuenta Cloudflare con Workers Free, subdominio workers.dev y
autenticación de Wrangler. La configuración actual apunta al servicio de pruebas,
separado de la futura producción. No ejecutar el comando de publicación sin
haber comprobado que nombre, cuenta, contenido y coste son los previstos.

```console
npx wrangler deploy --dry-run
npx wrangler deploy
```

No se deben guardar tokens ni identificadores privados en Git. La automatización
de GitHub Actions se incorporará después de validar el despliegue manual; la
configuración actual no despliega de forma automática.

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
