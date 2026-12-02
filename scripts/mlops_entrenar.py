"""Reproduce el ajuste descriptivo de K-means a partir de sus entradas públicas."""

import argparse
from pathlib import Path

from sklearn.metrics import adjusted_rand_score
from threadpoolctl import threadpool_limits

from src.mlops.inferencia import CLAVE, REGISTRO, cargar_registro, huella_lote, leer_json, lote_del_visor
from src.modelado.pasos import baseline, comparar_modelos


def entrenar(lote, k):
    filas = [dict(fila, bloque_espacial=None) for fila in sorted(lote, key=lambda x: x[CLAVE])]
    # El ajuste principal usa el universo completo. El bloque solo se usa en las omisiones espaciales.
    representadas, _ = baseline.representar(filas, filas)
    with threadpool_limits(limits=2):
        return comparar_modelos.ajustar("kmeans", k, baseline.SEMILLA, representadas, representadas)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("visor", type=Path)
    parser.add_argument("--minimo", action="store_true", help="Ajusta K-means k2 con 24 filas.")
    args = parser.parse_args()
    visor = leer_json(args.visor)
    lote = lote_del_visor(visor)
    referencia, artefacto = cargar_registro(REGISTRO, "baseline")
    procedencia = artefacto["procedencia"]
    if visor["versiones"]["gold"] != procedencia["gold"] or huella_lote(lote) != procedencia["sha256_lote"]:
        parser.error("Las entradas no coinciden con la edición Gold de referencia.")
    if args.minimo:
        lote = lote[:24]
        _, grupos, info = entrenar(lote, 2)
        if len(grupos) != 24 or info["k_observado_ajuste"] != 2 or info["avisos"]:
            parser.error("El entrenamiento mínimo no generó dos grupos para las 24 filas.")
        print("Entrenamiento mínimo verificado: 24 municipios y dos grupos.")
        return
    _, grupos, info = entrenar(lote, len(referencia.centros))
    asignaciones = referencia.predecir(lote)
    ari = adjusted_rand_score(
        [fila["perfil"] for fila in asignaciones],
        [grupos[fila[CLAVE]] for fila in asignaciones],
    )
    if ari != 1.0 or info["avisos"]:
        parser.error(f"El reajuste no reproduce la partición de referencia (ARI={ari}).")
    print(f"Entrenamiento reproducido: {len(grupos)} municipios, ARI={ari:.3f}.")


if __name__ == "__main__":
    main()