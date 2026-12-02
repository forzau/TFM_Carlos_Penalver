"""Punto de entrada de Atlas de Recarga para inferencia por lotes."""

import argparse
from pathlib import Path

from src.mlops.inferencia import REGISTRO, cargar_registro, escribir_json, leer_json, validar_lote, verificar_visor


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--registro", type=Path, default=REGISTRO)
    acciones = parser.add_subparsers(dest="accion", required=True)
    predecir = acciones.add_parser("predecir", help="Asigna un perfil a cada municipio del lote.")
    predecir.add_argument("entrada", type=Path)
    predecir.add_argument("salida", type=Path)
    predecir.add_argument("--modelo", default="champion", help="Alias o versión del modelo.")
    verificar = acciones.add_parser("verificar-visor", help="Contrasta los perfiles publicados.")
    verificar.add_argument("visor", type=Path)
    args = parser.parse_args()
    try:
        if args.accion == "verificar-visor":
            total = verificar_visor(args.visor, args.registro)
            print(f"{total} perfiles del visor coinciden con el champion.")
        else:
            if args.entrada.resolve() == args.salida.resolve():
                raise ValueError("Usa rutas distintas para la entrada y la salida.")
            modelo, _ = cargar_registro(args.registro, args.modelo)
            municipios = validar_lote(leer_json(args.entrada))
            asignaciones = modelo.predecir(municipios)
            escribir_json(args.salida, {"version_modelo": modelo.version, "asignaciones": asignaciones})
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(1, f"Error: {error}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())