"""Generate an offline terrain albedo/shaded-relief texture from Natural Earth I."""

import argparse
import shutil
import tempfile
import urllib.request
import zipfile
from pathlib import Path

from PIL import Image

URL = "https://naturalearth.s3.amazonaws.com/50m_raster/NE1_50M_SR_W.zip"
DEST = Path(__file__).resolve().parents[1] / "public" / "terrain.webp"


def convert(source: Path):
    with Image.open(source) as image:
        if image.size != (10800, 5400):
            raise ValueError(f"Unexpected Natural Earth dimensions: {image.size}")
        # Equirectangular source -180..180, 90..-90. Display: -160..200, 84..-66.
        crop = image.crop((0, 180, 10800, 4680)).convert("RGB")
        shifted = Image.new("RGB", crop.size)
        shifted.paste(crop.crop((600, 0, 10800, 4500)), (0, 0))
        shifted.paste(crop.crop((0, 0, 600, 4500)), (10200, 0))
        shifted.resize((7200, 3000), Image.Resampling.LANCZOS).save(
            DEST, "WEBP", quality=89, method=5
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--source", type=Path, help="Use an already extracted source TIFF"
    )
    args = parser.parse_args()
    if args.source:
        convert(args.source)
        return
    with tempfile.TemporaryDirectory() as work:
        archive = Path(work) / "terrain.zip"
        with (
            urllib.request.urlopen(URL, timeout=90) as response,
            archive.open("wb") as file,
        ):
            shutil.copyfileobj(response, file)
        with zipfile.ZipFile(archive) as source:
            tif = Path(work) / "terrain.tif"
            with (
                source.open("NE1_50M_SR_W/NE1_50M_SR_W.tif") as reader,
                tif.open("wb") as writer,
            ):
                shutil.copyfileobj(reader, writer)
        convert(tif)


if __name__ == "__main__":
    main()
