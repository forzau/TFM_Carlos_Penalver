"""Comprueba la selección de archivos que se publicaría en la web."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts import preparar_web


class PrepararWebTest(unittest.TestCase):
    def test_solo_copia_recursos_permitidos_y_preserva_su_contenido(self):
        with tempfile.TemporaryDirectory() as carpeta:
            destino = Path(carpeta) / "web"
            with patch.object(preparar_web, "DESTINO", destino):
                preparar_web.main()
                preparar_web.main()
            archivos = {p.relative_to(destino).as_posix() for p in destino.rglob("*") if p.is_file()}
            self.assertEqual(archivos, set(preparar_web.ARCHIVOS) | {"_headers"})
            for nombre in preparar_web.ARCHIVOS:
                self.assertEqual((destino / nombre).read_bytes(), (preparar_web.ORIGEN / nombre).read_bytes())

    def test_no_sobrescribe_salida_con_archivos_ajenos(self):
        with tempfile.TemporaryDirectory() as carpeta:
            destino = Path(carpeta)
            ajeno = destino / "privado.txt"
            ajeno.write_text("conservar", encoding="utf-8")
            with patch.object(preparar_web, "DESTINO", destino), self.assertRaises(SystemExit):
                preparar_web.main()
            self.assertEqual(ajeno.read_text(encoding="utf-8"), "conservar")


if __name__ == "__main__":
    unittest.main()
