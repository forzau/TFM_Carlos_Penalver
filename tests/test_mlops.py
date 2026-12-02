import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from src.mlops.inferencia import REGISTRO, cargar_registro, leer_json, validar_lote, verificar_visor


from src.mlops.promocion import comparar, promover


RAIZ = Path(__file__).resolve().parents[1]
VISOR = RAIZ / "desarrollo/frontal/datos/municipios.json"
EJEMPLO = RAIZ / "datos/ejemplos/municipios.json"


class InferenciaBatchTests(unittest.TestCase):
    def test_champion_reproduce_todas_las_asignaciones_publicadas(self):
        self.assertEqual(verificar_visor(VISOR, REGISTRO), 541)

    def test_entrada_invalida_o_duplicada(self):
        filas = leer_json(EJEMPLO)
        campo = "vehiculos_distintivo_0"
        for valor in (-1, 1.0, "1", True, None, 2**63):
            with self.subTest(valor=valor), self.assertRaises(ValueError):
                validar_lote([dict(filas[0], **{campo: valor})])
        with self.assertRaisesRegex(ValueError, "duplicado"):
            validar_lote([filas[0], filas[0]])

    def test_exclusion_de_puebla_de_san_miguel(self):
        modelo, _ = cargar_registro(REGISTRO, "champion")
        fila = dict(leer_json(EJEMPLO)[0], codigo_municipio="46201")
        with self.assertRaisesRegex(ValueError, "excluido"):
            modelo.predecir(validar_lote([fila]))

    def test_comando_genera_salida_y_preserva_el_resultado_ante_errores(self):
        with tempfile.TemporaryDirectory() as carpeta:
            entrada, salida = (Path(carpeta) / nombre for nombre in ("entrada.json", "salida.json"))
            entrada.write_bytes(EJEMPLO.read_bytes())
            cmd = [sys.executable, "-m", "src.mlops", "predecir", str(entrada), str(salida)]
            ejecucion = subprocess.run(cmd, cwd=RAIZ, capture_output=True, check=False)
            self.assertEqual(ejecucion.returncode, 0, ejecucion.stderr)
            respuesta = leer_json(salida)
            self.assertEqual(respuesta["version_modelo"], "kmeans-k6-v1")
            self.assertEqual(respuesta["asignaciones"], [
                {"codigo_municipio": "03001", "perfil": 4},
                {"codigo_municipio": "03095", "perfil": 3},
            ])
            previo = salida.read_bytes()
            entrada.write_text(json.dumps([]), encoding="utf-8")
            ejecucion = subprocess.run(cmd, cwd=RAIZ, capture_output=True, check=False)
            self.assertEqual(ejecucion.returncode, 1)
            self.assertIn(b"lista JSON", ejecucion.stderr)
            self.assertEqual(salida.read_bytes(), previo)

    def test_registro_rechaza_un_artefacto_modificado(self):
        with tempfile.TemporaryDirectory() as carpeta:
            registro = Path(carpeta)
            (registro / "indice.json").write_bytes((REGISTRO / "indice.json").read_bytes())
            (registro / "kmeans-k6-v1.json").write_text("{}", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "huella"):
                cargar_registro(registro, "champion")

class PromocionTests(unittest.TestCase):
    def test_metricas_comparables_bloquean_la_promocion_del_challenger(self):
        revision = comparar(REGISTRO)
        self.assertEqual(revision["challenger"], "kmeans-k5-v1")
        self.assertEqual(revision["retrocesos"], ["silhouette_interna", "ari_bloques_min"])
        self.assertFalse(revision["elegible"])
        ruta = REGISTRO / "indice.json"
        previo = ruta.read_bytes()
        with self.assertRaisesRegex(ValueError, "Promoción bloqueada"):
            promover(REGISTRO, VISOR)
        self.assertEqual(ruta.read_bytes(), previo)
