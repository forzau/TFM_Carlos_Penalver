"""Prepara una copia estática del visor sin publicar archivos adicionales."""

import json
import shutil
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
ORIGEN = RAIZ / "desarrollo" / "frontal"
DESTINO = RAIZ / "web-produccion"
ARCHIVOS = (
    "index.html", "visor.html", "metodologia.html", "estilos.css", "tema.js",
    "visor.js", "assets/logo-atlas-de-recarga.png", "datos/municipios.json",
)
CABECERAS = """/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Cache-Control: public, max-age=0, must-revalidate
"""


def main():
    if DESTINO.is_symlink():
        raise SystemExit("La carpeta de salida no puede ser un enlace simbólico")
    esperados = set(ARCHIVOS) | {"_headers"}
    if DESTINO.exists():
        extras = [str(p.relative_to(DESTINO)) for p in DESTINO.rglob("*")
                  if p.is_symlink() or (p.is_file() and p.relative_to(DESTINO).as_posix() not in esperados)]
        if extras:
            raise SystemExit("La salida contiene archivos ajenos; revísalos: " + ", ".join(extras))
    datos = json.loads((ORIGEN / "datos/municipios.json").read_text(encoding="utf-8"))
    if len(datos["municipios"]) != 542 or len(datos["instalaciones"]) != 1517 or len(datos["perfiles"]) != 6:
        raise SystemExit("Los datos no coinciden con la versión esperada; revisar antes de desplegar")
    municipios = datos["municipios"]
    codigos = {municipio["codigo_municipio"] for municipio in municipios}
    if (len(codigos) != len(municipios)
            or sum(municipio["perfil"] is not None for municipio in municipios) != 541
            or any(not municipio["trazado"] or not set(municipio["limitrofes"]) <= codigos
                   for municipio in municipios)):
        raise SystemExit("Los municipios o sus relaciones están incompletos; revisar los datos")
    for nombre in ARCHIVOS:
        fuente = ORIGEN / nombre
        if not fuente.is_file() or fuente.is_symlink():
            raise SystemExit(f"Falta un archivo regular: {nombre}")
    for nombre in ARCHIVOS:
        archivo = DESTINO / nombre
        archivo.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ORIGEN / nombre, archivo)
    (DESTINO / "_headers").write_text(CABECERAS, encoding="utf-8", newline="\n")
    total = sum((DESTINO / nombre).stat().st_size for nombre in esperados)
    print(f"Copia preparada: {len(esperados)} archivos, {total} bytes en web-produccion/.")


if __name__ == "__main__":
    main()
