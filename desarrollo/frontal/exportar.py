"""Prepara los datos del visor a partir de las salidas versionadas del TFM."""

import argparse
import csv
import json
import re
import struct
from pathlib import Path
from tempfile import NamedTemporaryFile

import duckdb

FRONTAL = Path(__file__).resolve().parent
RAIZ = FRONTAL.parents[1]
VERSION_GOLD = "20261020T153200478279Z"
EJECUCION = "20261111T161605225327Z"
MODELO = "kmeans_k6"
GOLD = RAIZ / "resultados/gold/contexto_municipal" / VERSION_GOLD / "gold_municipios.parquet"
RECARGA = GOLD.with_name("gold_recarga_instalaciones.parquet")
ASIGNACIONES = RAIZ / "resultados/modelado/comparacion_descriptiva" / EJECUCION / "asignaciones_municipales.csv"
COMARCAS = FRONTAL / "datos/comarcas.csv"
SALIDA = FRONTAL / "datos/municipios.json"
ETIQUETAS = {
    "0": "Parque elevado y muchos puntos",
    "1": "Parque muy reducido y oferta mínima",
    "2": "Parque intermedio y pocos puntos",
    "3": "Gran concentración de parque y recarga",
    "4": "Parque reducido con oferta registrada",
    "5": "Parque reducido y oferta mínima",
}
RECUENTOS = ("vehiculos_distintivo_0", "puntos_con_municipio_admitido")
PROVINCIAS = {"03": "Alicante/Alacant", "12": "Castellón/Castelló", "46": "Valencia/València"}


def leer_asignaciones():
    asignaciones = {}
    with ASIGNACIONES.open(encoding="utf-8-sig", newline="") as archivo:
        for fila in csv.DictReader(archivo):
            if fila["configuracion"] != MODELO:
                continue
            codigo = fila["codigo_municipio"]
            if not re.fullmatch(r"[0-9]{5}", codigo) or codigo in asignaciones:
                raise ValueError(f"Código de asignación inválido o duplicado: {codigo!r}")
            if fila["version_gold"] != VERSION_GOLD or fila["perfil"] not in ETIQUETAS:
                raise ValueError(f"Versión o perfil inesperado en la asignación de {codigo}")
            asignaciones[codigo] = fila
    if len(asignaciones) != 541 or {fila["perfil"] for fila in asignaciones.values()} != set(ETIQUETAS):
        raise ValueError("Se esperaban 541 códigos asignados a los seis perfiles")
    return asignaciones


def leer_comarcas():
    comarcas = {}
    with COMARCAS.open(encoding="utf-8-sig", newline="") as archivo:
        for fila in csv.DictReader(archivo):
            codigo, comarca = fila["codigo_municipio"], fila["comarca"].strip()
            if not re.fullmatch(r"[0-9]{5}", codigo) or codigo in comarcas or not comarca:
                raise ValueError(f"Asignación comarcal inválida o duplicada: {codigo!r}")
            comarcas[codigo] = comarca
    return comarcas


def calcular_limitrofes(conexion, codigos):
    """Reconoce fronteras compartidas de longitud positiva en los recintos Gold."""
    pares = conexion.execute(
        """
        WITH recintos AS (
            SELECT codigo_municipio AS codigo, geometria, ST_Boundary(geometria) AS borde
            FROM read_parquet(?)
        )
        SELECT a.codigo, b.codigo
        FROM recintos a JOIN recintos b ON a.codigo < b.codigo AND a.geometria && b.geometria
        WHERE ST_Touches(a.geometria, b.geometria)
          AND ST_Length(ST_Intersection(a.borde, b.borde)) > 0
        ORDER BY a.codigo, b.codigo
        """,
        [str(GOLD)],
    ).fetchall()
    limitrofes = {codigo: [] for codigo in codigos}
    for codigo_a, codigo_b in pares:
        limitrofes[codigo_a].append(codigo_b)
        limitrofes[codigo_b].append(codigo_a)
    return limitrofes


def coordenada_svg(x, y):
    return round(x) - 600000, 4520000 - round(y)


def leer_instalaciones(conexion, municipios):
    filas = conexion.execute(
        """
        SELECT r.instalacion_id, r.nombre_instalacion, r.estado_admision,
               r.codigo_municipio_admitido, r.puntos_registrados, r.conectores_registrados,
               ST_X(r.geometria), ST_Y(r.geometria), m.codigo_municipio,
               ST_Y(ubicacion), ST_X(ubicacion),
               CAST(r.fecha_adquisicion_observacion AT TIME ZONE 'UTC' AS DATE)
        FROM read_parquet(?) r
        LEFT JOIN read_parquet(?) m
          ON r.geometria && m.geometria AND ST_Intersects(r.geometria, m.geometria)
        CROSS JOIN LATERAL (
            SELECT ST_Transform(r.geometria, 'EPSG:25830', 'EPSG:4326', always_xy := true) AS ubicacion
        )
        WHERE r.version_gold = ? AND r.presente_copia_principal AND r.estado_geometria = 'admitida'
        ORDER BY r.instalacion_id
        """,
        [str(RECARGA), str(GOLD), VERSION_GOLD],
    ).fetchall()
    ubicaciones = {}
    admitidos = {}
    fechas = set()
    for (identificador, nombre, estado, admitido, puntos, conectores, x, y, recinto,
         latitud, longitud, fecha) in filas:
        pendiente = estado == "pendiente"
        if (identificador in ubicaciones or not recinto or fecha is None
                or estado not in {"pendiente", "admitida_version_principal"}
                or (admitido is not None if pendiente else admitido != recinto)):
            raise ValueError(f"Instalación sin ubicación unívoca o estado incoherente: {identificador}")
        ubicaciones[identificador] = {
            "nombre": (nombre or "").strip() or "Instalación sin nombre en el inventario",
            "posicion": coordenada_svg(x, y), "recinto": recinto, "pendiente": pendiente,
            "coordenadas": [round(latitud, 6), round(longitud, 6)],
            "puntos": puntos, "conectores": conectores,
        }
        if not pendiente:
            admitidos[recinto] = admitidos.get(recinto, 0) + puntos
        fechas.add(fecha.isoformat())
    if len(fechas) != 1 or any(
        admitidos.get(m["codigo_municipio"], 0) != m["puntos_con_municipio_admitido"] for m in municipios
    ):
        raise ValueError("La capa de instalaciones no coincide con la edición o los recuentos municipales")
    return list(ubicaciones.values()), fechas.pop()


def anillos_wkb(wkb):
    """Lee los anillos 2D de un MultiPolygon WKB de Gold, incluidos sus huecos."""
    datos = memoryview(wkb)

    def leer_encabezado(posicion, tipo):
        orden = {0: ">", 1: "<"}[datos[posicion]]
        tipo_leido, cantidad = struct.unpack_from(orden + "II", datos, posicion + 1)
        if tipo_leido != tipo or not cantidad:
            raise ValueError("Tipo geométrico o número de partes inesperado")
        return orden, cantidad, posicion + 9

    _, num_poligonos, posicion = leer_encabezado(0, 6)
    for _ in range(num_poligonos):
        orden, num_anillos, posicion = leer_encabezado(posicion, 3)
        for _ in range(num_anillos):
            num_puntos, = struct.unpack_from(orden + "I", datos, posicion)
            inicio = posicion + 4
            posicion = inicio + num_puntos * 16
            puntos = list(struct.iter_unpack(orden + "dd", datos[inicio:posicion]))
            if len(puntos) < 4 or len(puntos) != num_puntos or puntos[0] != puntos[-1]:
                raise ValueError("Anillo municipal vacío, incompleto o abierto")
            yield puntos[:-1]
    if posicion != len(datos):
        raise ValueError("La geometría contiene bytes fuera de los anillos esperados")


def ruta_municipal(wkb):
    """Representa las coordenadas originales en un plano SVG, a un metro."""
    partes = []
    xs, ys = [], []
    for anillo in anillos_wkb(wkb):
        puntos = [coordenada_svg(x, y) for x, y in anillo]
        x, y = zip(*puntos)
        xs.extend(x)
        ys.extend(y)
        partes.append("M" + " ".join(f"{px},{py}" for px, py in puntos) + "Z")
    return " ".join(partes), [min(xs), min(ys), max(xs), max(ys)]


def exportar():
    asignaciones = leer_asignaciones()
    comarcas = leer_comarcas()
    with (RAIZ / "config/exclusiones_segmentacion.json").open(encoding="utf-8") as archivo:
        excluidos = {
            fila["codigo_municipio"] for fila in json.load(archivo)["municipios_excluidos"]
        }
    extensiones = RAIZ / ".venv/duckdb_extensions"
    config = {"extension_directory": str(extensiones)} if extensiones.is_dir() else {}
    with duckdb.connect(config=config) as conexion:
        conexion.execute("LOAD spatial")
        cursor = conexion.execute(
            """
            SELECT version_gold, codigo_municipio, codigo_provincia, nombre_municipio,
                   vehiculos_distintivo_0, puntos_con_municipio_admitido,
                   poblacion_total, anio_poblacion, instalaciones_pendientes_relacionadas,
                   instalaciones_ausentes_relacionadas, hay_incertidumbre_sin_localizar,
                   ST_AsWKB(geometria) AS wkb
            FROM read_parquet(?)
            ORDER BY codigo_municipio
            """,
            [str(GOLD)],
        )
        campos = [columna[0] for columna in cursor.description]
        filas = [dict(zip(campos, valores, strict=True)) for valores in cursor.fetchall()]
        codigos = {fila["codigo_municipio"] for fila in filas}
        if len(filas) != 542 or len(codigos) != 542:
            raise ValueError("Gold debe contener 542 municipios únicos")
        if set(comarcas) != codigos or len(set(comarcas.values())) != 33:
            raise ValueError("La tabla comarcal debe cubrir los municipios de Gold en 33 comarcas")
        limitrofes = calcular_limitrofes(conexion, codigos)
        instalaciones, fecha_recarga = leer_instalaciones(conexion, filas)
    if set(asignaciones) - codigos or codigos - set(asignaciones) != excluidos:
        raise ValueError("La cobertura de las asignaciones y las exclusiones no coincide con Gold")

    for fila in filas:
        codigo = fila["codigo_municipio"]
        asignacion = asignaciones.get(codigo)
        provincia = fila["codigo_provincia"]
        if (not re.fullmatch(r"[0-9]{5}", codigo) or provincia not in PROVINCIAS
                or not codigo.startswith(provincia) or not fila["nombre_municipio"]):
            raise ValueError(f"Identificación municipal inválida para {codigo}")
        if fila.pop("version_gold") != VERSION_GOLD or fila.pop("anio_poblacion") != 2025:
            raise ValueError(f"Versión Gold o año de población inesperado en {codigo}")
        if asignacion and any(fila[campo] != int(asignacion[campo]) for campo in RECUENTOS):
            raise ValueError(f"Los recuentos de Gold y K-means no coinciden para {codigo}")
        fila["perfil"] = asignacion["perfil"] if asignacion else None
        fila["comarca"] = comarcas[codigo]
        fila["limitrofes"] = limitrofes[codigo]
        fila["trazado"], fila["limites"] = ruta_municipal(fila.pop("wkb"))

    return {
        "versiones": {
            "gold": VERSION_GOLD, "ejecucion": EJECUCION, "modelo": MODELO,
            "etiquetas": "Entrega 03, apartado 5", "geometria": "EPSG:25830",
            "comarcas": "BOE-A-2023-5482, artículo 228",
            "captura_recarga": fecha_recarga,
        },
        "perfiles": ETIQUETAS,
        "provincias": PROVINCIAS,
        "municipios": filas,
        "instalaciones": instalaciones,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--salida", type=Path, default=SALIDA, help="Ruta del JSON de navegación.")
    salida = parser.parse_args().salida
    provisional = None
    try:
        datos = exportar()
        salida.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=salida.parent, delete=False) as temporal:
            provisional = Path(temporal.name)
            json.dump(datos, temporal, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        provisional.replace(salida)
    except (OSError, ValueError, duckdb.Error) as error:
        parser.exit(1, f"No se pudo exportar el visor: {error}\n")
    finally:
        if provisional is not None:
            provisional.unlink(missing_ok=True)
    print(f"Exportados {len(datos['municipios'])} municipios, 541 perfiles y "
          f"{len(datos['instalaciones'])} instalaciones en {salida.name}.")


if __name__ == "__main__":
    main()
