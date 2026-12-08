"""Contrasta los recursos públicos con la versión estática preparada."""

import hashlib
import sys
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from scripts.preparar_web import ARCHIVOS, DESTINO

AGENTE = "Mozilla/5.0 (compatible; AtlasDeRecarga-verificacion/1.0)"


def obtener(url):
    with urlopen(Request(url, headers={"User-Agent": AGENTE}), timeout=30) as respuesta:
        return respuesta.read()


def main():
    if len(sys.argv) != 2 or not sys.argv[1].startswith("https://"):
        raise SystemExit("Uso: python -m scripts.comprobar_web https://direccion-del-sitio")
    base = sys.argv[1].rstrip("/")
    for nombre in ARCHIVOS:
        ruta = "/" if nombre == "index.html" else "/" + nombre
        publicado = hashlib.sha256(obtener(base + ruta)).digest()
        esperado = hashlib.sha256((DESTINO / nombre).read_bytes()).digest()
        if publicado != esperado:
            raise SystemExit(f"El recurso publicado no coincide: {ruta}")
    for ruta in ("/.git/config", "/exportar.py", "/pagina-inexistente"):
        try:
            obtener(base + ruta)
        except HTTPError as error:
            if error.code == 404:
                continue
            raise
        raise SystemExit(f"La ruta no esperada está accesible: {ruta}")
    print(f"Verificados {len(ARCHIVOS)} recursos y tres rutas inexistentes.")


if __name__ == "__main__":
    main()
