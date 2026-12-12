import importlib.util
import tempfile
import unittest
from pathlib import Path
import json
from PIL import Image

spec = importlib.util.spec_from_file_location(
    "hoi3", Path(__file__).resolve().parents[1] / "scripts/import-hoi3.py"
)
hoi3 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hoi3)


class ImportTest(unittest.TestCase):
    def test_snapshot(self):
        self.assertEqual(
            hoi3.snapshot(
                hoi3.parse("owner=AAA 1937.1.1={owner=CCC} 1936.1.1={owner=BBB}")
            )["owner"],
            "BBB",
        )

    def test_sparse_raster(self):
        with tempfile.TemporaryDirectory() as d:
            base = Path(d) / "base"
            (base / "map").mkdir(parents=True)
            (base / "map/definition.csv").write_text(
                "province;red;green;blue;name\n7;1;2;3;A\n900;4;5;6;B\n"
            )
            im = Image.new("RGB", (3, 1))
            im.putdata([(1, 2, 3), (4, 5, 6), (0, 0, 0)])
            im.save(base / "map/provinces.bmp")
            out = Path(d) / "out"
            hoi3.run(base, None, out)
            data = json.loads((out / "map.json").read_text())
            self.assertEqual(data["unknownPixels"], 1)
            self.assertEqual(data["provinces"][0]["neighbors"], [900])
            with Image.open(out / "province-ids.png") as raster:
                self.assertEqual(raster.getpixel((1, 0)), (0, 3, 132))

    def test_date_and_oob(self):
        with tempfile.TemporaryDirectory() as d:
            base = Path(d) / "base"
            for folder in (
                "map",
                "history/provinces",
                "history/countries",
                "history/units",
            ):
                (base / folder).mkdir(parents=True)
            (base / "map/definition.csv").write_text(
                "province;red;green;blue;name\n7;1;2;3;A\n900;4;5;6;B\n"
            )
            im = Image.new("RGB", (2, 1))
            im.putdata([(1, 2, 3), (4, 5, 6)])
            im.save(base / "map/provinces.bmp")
            (base / "history/provinces/7 - A.txt").write_text(
                "owner=AAA 1939.9.1={owner=BBB}"
            )
            (base / "history/countries/BBB - Test.txt").write_text("capital=7")
            (base / "history/units/BBB_1936.txt").write_text(
                "division={location=7 regiment={type=militia_brigade}}"
            )
            (base / "history/units/BBB_1939.9.1.txt").write_text(
                'army={name="Army" location=7 regiment={type=hq_brigade} '
                'corps={name="Corps" division={name="First" location=900 '
                "regiment={type=infantry_brigade strength=0.6} "
                "regiment={type=artillery_brigade strength=80} "
                "regiment={type=unknown_brigade}} "
                "division={location=999 regiment={type=infantry_brigade}}}}"
            )
            out = Path(d) / "out"
            hoi3.run(base, None, out)
            data = json.loads((out / "map.json").read_text())
            self.assertEqual(data["date"], "1936-01-01")
            self.assertNotIn("initialUnits", data)
            self.assertEqual(data["provinces"][0]["history"]["owner"], "AAA")
            hoi3.run(base, None, out, date="1939-09-01", include_oob=True)
            data = json.loads((out / "map.json").read_text())
            self.assertEqual(data["date"], "1939-09-01")
            self.assertEqual(data["provinces"][0]["history"]["owner"], "BBB")
            army, corps, division = data["initialUnits"]
            self.assertEqual(corps["parent"], army["id"])
            self.assertEqual(division["parent"], corps["id"])
            self.assertEqual(division["province"], 900)
            self.assertEqual(division["brigades"], ["infantry", "artillery"])
            self.assertEqual(division["strength"], 70)
            self.assertEqual(data["oobImport"]["skipped"]["unknownBrigadeType"], 1)
            self.assertEqual(data["oobImport"]["skipped"]["missingLocation"], 1)
            hoi3.run(base, None, out, date="1939-09-02", include_oob=True)
            self.assertEqual(
                json.loads((out / "map.json").read_text())["initialUnits"], []
            )

    def test_invalid_date(self):
        with self.assertRaises(ValueError):
            hoi3.parse_date("1939-02-30")


if __name__ == "__main__":
    unittest.main()
