"""Compose one labelled before/after panel per exported GLB; original PNGs remain intact."""
import argparse
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path("docs/unit-model-review/polishing")
VIEWS = ("front", "rear", "side", "top", "map")
SIZE = 384


def panel(path: Path):
    result = Image.new("RGB", (SIZE * 5, (SIZE + 28) * 2 + 28), "#17232a")
    draw = ImageDraw.Draw(result)
    draw.text((8, 8), str(path.relative_to(ROOT)), fill="white")
    for row, stage in enumerate(("before", "after")):
        for col, view in enumerate(VIEWS):
            source = path / stage / (view + ".png")
            with Image.open(source) as frame:
                if view == "map":
                    # Preserve the actual pixel scale instead of downsampling.
                    frame = frame.crop((320, 320, 704, 704))
                else:
                    frame = frame.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
                x, y = col * SIZE, 28 + row * (SIZE + 28)
                result.paste(frame, (x, y + 28))
                draw.text((x + 8, y + 8), f"{stage.upper()} / {view}", fill="white")
    result.save(path / "comparison.png", optimize=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model")
    args = parser.parse_args()
    for path in sorted(ROOT.glob("*/*/lod*")):
        if (path / "after").is_dir() and (not args.model or path.parts[-3] == args.model):
            panel(path)


if __name__ == "__main__":
    main()
