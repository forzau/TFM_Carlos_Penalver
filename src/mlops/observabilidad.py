"""Eventos de inferencia, métricas agregadas y comprobación de drift."""

import json
import sys
from bisect import bisect_left
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path


from src.mlops.inferencia import CLAVE, cargar_registro, huella_lote, leer_json, lote_del_visor, validar_lote


CORTES = {
    "vehiculos_distintivo_0": (0, 20, 100, 500),
    "puntos_con_municipio_admitido": (0, 2, 10, 50),
}
UMBRAL_DRIFT = 0.15


def registrar(nivel: str, mensaje: str, **datos) -> None:
    evento = {
        "fecha_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "evento": "inferencia_batch", "nivel": nivel, "mensaje": mensaje, **datos,
    }
    print(json.dumps(evento, ensure_ascii=True, allow_nan=False), file=sys.stderr)


def resumir_eventos(ruta: Path) -> dict:
    correctos = fallidos = municipios = 0
    duracion = 0.0
    versiones: Counter[str] = Counter()
    with ruta.open(encoding="utf-8-sig") as archivo:
        for numero, linea in enumerate(archivo, start=1):
            evento = json.loads(linea)
            if evento["evento"] != "inferencia_batch" or evento["nivel"] not in {"INFO", "ERROR"}:
                raise ValueError(f"Evento de inferencia inválido en la línea {numero}.")
            if evento["nivel"] == "ERROR":
                fallidos += 1
            else:
                correctos += 1
                municipios += evento["municipios"]
                duracion += evento["duracion_ms"]
                versiones[evento["modelo"]] += 1
    if not correctos and not fallidos:
        raise ValueError("El archivo de logs está vacío.")
    return {
        "lotes_correctos": correctos, "lotes_fallidos": fallidos,
        "municipios_procesados": municipios, "lotes_por_version": dict(versiones),
        "duracion_media_ms": round(duracion / correctos, 3) if correctos else None,
    }


def medir_drift(referencia, actual) -> dict:
    if {fila[CLAVE] for fila in referencia} != {fila[CLAVE] for fila in actual}:
        raise ValueError("El drift requiere el mismo conjunto de municipios en las dos fotografías.")
    variables = {}
    for clave, cortes in CORTES.items():
        base = Counter(bisect_left(cortes, fila[clave]) for fila in referencia)
        nueva = Counter(bisect_left(cortes, fila[clave]) for fila in actual)
        distancia = sum(abs(base[i] - nueva[i]) for i in range(len(cortes) + 1)) / (2 * len(referencia))
        variables[clave] = {
            "distancia": distancia, "cortes_inclusivos": cortes, "alerta": distancia >= UMBRAL_DRIFT,
        }
    return {
        "municipios": len(referencia), "umbral": UMBRAL_DRIFT, "variables": variables,
        "alerta": any(variable["alerta"] for variable in variables.values()),
    }


def monitorizar(logs: Path, visor: Path, nuevo: Path, registro: Path) -> dict:
    referencia = lote_del_visor(leer_json(visor))
    _, artefacto = cargar_registro(registro, "baseline")
    if huella_lote(referencia) != artefacto["procedencia"]["sha256_lote"]:
        raise ValueError("La fotografía de referencia no coincide con el baseline del registro.")
    actual = validar_lote(leer_json(nuevo))
    return {"metricas": resumir_eventos(logs), "drift": medir_drift(referencia, actual)}