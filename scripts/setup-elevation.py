"""Generate an offline heightfield from Mapzen public Terrarium elevation tiles."""

import concurrent.futures
import io
import math
import struct
import urllib.request
from pathlib import Path
from PIL import Image

ZOOM = 3
TILES = 2**ZOOM
SIZE = 256 * TILES
WIDTH, HEIGHT = 1440, 600
BASE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"


def tile(pair):
    x, y = pair
    with urllib.request.urlopen(f"{BASE}/{ZOOM}/{x}/{y}.png", timeout=15) as result:
        return x, y, Image.open(io.BytesIO(result.read())).convert("RGB")


def main():
    image = Image.new("RGB", (SIZE, SIZE))
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        for x, y, part in pool.map(
            tile, [(x, y) for x in range(TILES) for y in range(TILES)]
        ):
            image.paste(part, (x * 256, y * 256))
    pixels = image.load()
    result = bytearray(WIDTH * HEIGHT * 2)
    for y in range(HEIGHT):
        lat = math.radians(84 - (y + 0.5) * 150 / HEIGHT)
        sy = min(
            SIZE - 1, max(0, int((1 - math.asinh(math.tan(lat)) / math.pi) * SIZE / 2))
        )
        for x in range(WIDTH):
            sx = int((x + 0.5) * SIZE / WIDTH)
            r, g, b = pixels[sx, sy]
            elevation = max(0, min(9000, round(r * 256 + g + b / 256 - 32768)))
            struct.pack_into("<H", result, (y * WIDTH + x) * 2, elevation)
    Path("public/elevation.bin").write_bytes(result)


if __name__ == "__main__":
    main()
