"""Compara versiones registradas y actualiza el alias tras una revisión manual."""

from pathlib import Path

from src.mlops.inferencia import cargar_registro, escribir_json, leer_json, verificar_visor


METRICAS = ("cobertura", "silhouette_interna", "ari_bloques_min")


def comparar(registro: Path) -> dict:
    champion, actual = cargar_registro(registro, "champion")
    challenger, candidato = cargar_registro(registro, "challenger")
    if champion.version == challenger.version:
        raise ValueError("Champion y challenger deben ser versiones distintas.")
    claves = ("gold", "sha256_lote", "ejecucion")
    if any(actual["procedencia"][clave] != candidato["procedencia"][clave] for clave in claves):
        raise ValueError("Las métricas deben proceder de la misma edición y protocolo de evaluación.")
    valores = {
        nombre: {"champion": actual["metricas"][nombre], "challenger": candidato["metricas"][nombre]}
        for nombre in METRICAS
    }
    retrocesos = [nombre for nombre, par in valores.items() if par["challenger"] < par["champion"]]
    mejora = any(par["challenger"] > par["champion"] for par in valores.values())
    return {
        "champion": champion.version, "challenger": challenger.version,
        "metricas": valores, "retrocesos": retrocesos,
        "elegible": valores["cobertura"]["challenger"] == 1 and mejora and not retrocesos,
    }


def promover(registro: Path, visor: Path) -> dict:
    revision = comparar(registro)
    if not revision["elegible"]:
        raise ValueError("Promoción bloqueada: el candidato no supera el criterio comparativo.")
    verificar_visor(visor, registro, "challenger")
    ruta = registro / "indice.json"
    indice = leer_json(ruta)
    indice["alias"]["champion"] = revision["challenger"]
    indice["alias"]["challenger"] = revision["champion"]
    escribir_json(ruta, indice)
    return revision