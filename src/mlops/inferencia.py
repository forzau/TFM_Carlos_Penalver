"""Contrato y predicción por lotes del modelo K-means registrado."""

import hashlib
import json
import math
import re
from dataclasses import dataclass
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import TypedDict


REGISTRO = Path(__file__).with_name("registro")
VARIABLES = ("vehiculos_distintivo_0", "puntos_con_municipio_admitido")
CLAVE = "codigo_municipio"
CAMPOS = (CLAVE, *VARIABLES)


class Municipio(TypedDict):
    codigo_municipio: str
    vehiculos_distintivo_0: int
    puntos_con_municipio_admitido: int


class Asignacion(TypedDict):
    codigo_municipio: str
    perfil: int


@dataclass(frozen=True)
class Modelo:
    version: str
    media: tuple[float, float]
    escala: tuple[float, float]
    centros: tuple[tuple[float, float], ...]
    excluidos: tuple[str, ...]

    def predecir(self, municipios: list[Municipio]) -> list[Asignacion]:
        resultado: list[Asignacion] = []
        for fila in municipios:
            codigo = fila[CLAVE]
            if codigo in self.excluidos:
                raise ValueError(f"{codigo} está excluido de la segmentación.")
            x, y = (
                (math.log1p(fila[campo]) - media) / escala
                for campo, media, escala in zip(VARIABLES, self.media, self.escala, strict=True)
            )
            perfil = min(
                range(len(self.centros)),
                key=lambda i: (x - self.centros[i][0]) ** 2 + (y - self.centros[i][1]) ** 2,
            )
            resultado.append({"codigo_municipio": codigo, "perfil": perfil})
        return resultado


def leer_json(ruta: Path):
    return json.loads(ruta.read_text(encoding="utf-8"))


def escribir_json(ruta: Path, contenido) -> None:
    provisional = None
    try:
        with NamedTemporaryFile(
            mode="w", encoding="utf-8", newline="\n", dir=ruta.parent, delete=False,
        ) as archivo:
            provisional = Path(archivo.name)
            json.dump(contenido, archivo, ensure_ascii=False, indent=2, allow_nan=False)
            archivo.write("\n")
        provisional.replace(ruta)
    finally:
        if provisional is not None:
            provisional.unlink(missing_ok=True)


def validar_lote(datos: object) -> list[Municipio]:
    if not isinstance(datos, list) or not datos:
        raise ValueError("La entrada debe ser una lista JSON con al menos un municipio.")
    vistos = set()
    for indice, fila in enumerate(datos, start=1):
        if not isinstance(fila, dict) or set(fila) != set(CAMPOS):
            raise ValueError(f"Fila {indice}: se esperaban {', '.join(CAMPOS)}.")
        codigo = fila[CLAVE]
        if not isinstance(codigo, str) or not re.fullmatch(r"(03|12|46)[0-9]{3}", codigo):
            raise ValueError(f"Fila {indice}: código INE valenciano de cinco dígitos requerido.")
        if codigo in vistos:
            raise ValueError(f"Fila {indice}: código duplicado {codigo}.")
        vistos.add(codigo)
        for campo in VARIABLES:
            valor = fila[campo]
            if type(valor) is not int or not 0 <= valor <= 2**63 - 1:
                raise ValueError(f"Fila {indice}: {campo} debe ser un recuento entero no negativo.")
    return datos


def huella_lote(municipios: list[Municipio]) -> str:
    filas = sorted(municipios, key=lambda fila: fila[CLAVE])
    texto = json.dumps(filas, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(texto.encode("utf-8")).hexdigest()


def cargar_registro(ruta: Path, referencia: str) -> tuple[Modelo, dict]:
    indice = leer_json(ruta / "indice.json")
    try:
        version = indice["alias"].get(referencia, referencia)
        sello = indice["versiones"][version]
    except KeyError as error:
        raise ValueError(f"Versión o alias desconocido: {referencia}.") from error
    if not re.fullmatch(r"kmeans-k[2-6]-v[1-9][0-9]*", version):
        raise ValueError("Identificador de versión inválido.")
    contenido = (ruta / f"{version}.json").read_bytes()
    if hashlib.sha256(contenido).hexdigest() != sello:
        raise ValueError(f"La huella del artefacto {version} no coincide con el registro.")
    artefacto = json.loads(contenido)
    if (
        artefacto["formato"] != 1 or artefacto["version"] != version
        or tuple(artefacto["variables"]) != VARIABLES
        or artefacto["algoritmo"] != "kmeans"
    ):
        raise ValueError("Formato, versión o variables del artefacto incompatibles.")
    media = tuple(artefacto["media_log1p"])
    escala = tuple(artefacto["escala"])
    centros = tuple(map(tuple, artefacto["centros"]))
    if (
        len(centros) != int(version.split("-")[1][1:])
        or any(len(vector) != len(VARIABLES) for vector in (media, escala, *centros))
        or any(not math.isfinite(valor) for vector in (media, escala, *centros) for valor in vector)
        or any(valor <= 0 for valor in escala)
    ):
        raise ValueError("Parámetros numéricos del artefacto incompatibles.")
    return Modelo(version, media, escala, centros, tuple(artefacto["excluidos"])), artefacto


def lote_del_visor(visor: dict) -> list[Municipio]:
    return validar_lote([
        {campo: fila[campo] for campo in CAMPOS}
        for fila in visor["municipios"] if fila["perfil"] is not None
    ])


def verificar_visor(ruta: Path, registro: Path, referencia: str = "champion") -> int:
    visor = leer_json(ruta)
    modelo, artefacto = cargar_registro(registro, referencia)
    lote = lote_del_visor(visor)
    ficha = artefacto["procedencia"]
    if visor["versiones"]["gold"] != ficha["gold"] or huella_lote(lote) != ficha["sha256_lote"]:
        raise ValueError("La copia municipal del visor no coincide con el snapshot registrado.")
    if visor["versiones"]["modelo"] != ficha["configuracion"] or set(visor["perfiles"]) != {
        str(perfil) for perfil in range(len(modelo.centros))
    }:
        raise ValueError("La versión o las etiquetas del visor no coinciden con el modelo.")
    predicho = {fila[CLAVE]: str(fila["perfil"]) for fila in modelo.predecir(lote)}
    observado = {fila[CLAVE]: fila["perfil"] for fila in visor["municipios"]}
    if len(observado) != len(visor["municipios"]) or set(observado) != set(predicho) | set(modelo.excluidos):
        raise ValueError("Cobertura municipal del visor incompatible con el modelo.")
    if any(observado[codigo] != predicho.get(codigo) for codigo in observado):
        raise ValueError("Los perfiles publicados del visor no coinciden con el modelo registrado.")
    return len(predicho)