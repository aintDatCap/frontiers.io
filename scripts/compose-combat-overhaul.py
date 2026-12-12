"""Compose real browser captures; no synthetic image generation."""
from pathlib import Path
import json
from PIL import Image, ImageDraw

root = Path("docs/unit-model-review/combat-overhaul")
frames_root = root / "after" / "frames"
out = root / "after"
ids = ["infantry", "militia", "garrison", "mountain", "paratrooper", "marine",
       "engineer", "motorized", "mechanized", "carrier", "submarine"]
views = ["front", "side", "threeQuarter", "map"]
labels = ["idle", "move", "combat", "enter", "exit"]
counts = {}
for id in ids:
    review = Image.new("RGB", (1152, 1248), "#293236")
    draw = ImageDraw.Draw(review)
    for lod in (1, 2):
        key = f"{id}-lod{lod}"
        folder = frames_root / key
        long = id in ("carrier", "submarine")
        expected = {"idle": 1, "move": 16, "combat": 60 if long else 24,
                    "enter": 12, "exit": 12}
        duration = {"move": 1.04 if id in ids[:7] else 1.15,
                    "combat": 6 if id == "carrier" else 5 if id == "submarine"
                    else 1.35 if id in ids[:7] else 1.7,
                    "enter": 2.48 if id in ("motorized", "mechanized") else 1.10,
                    "exit": 2.48 if id in ("motorized", "mechanized") else 1.10}
        counts[key] = 0
        for vi, view in enumerate(views):
            paths = {}
            for label in labels:
                paths[label] = sorted(folder.glob(f"{view}-{label}-*.png"))
                assert len(paths[label]) == expected[label], (key, view, label, len(paths[label]))
                counts[key] += len(paths[label])
            # Overview shows all views, both LODs, real map pixels in map row.
            sequence = [("idle", 0), ("move", 0), ("move", 5),
                        ("combat", expected["combat"] // 6), ("combat", expected["combat"] * 4 // 5),
                        ("enter", 4), ("enter", 8), ("exit", 6)]
            for i, (label, index) in enumerate(sequence):
                p = paths[label][index]
                with Image.open(p) as raw:
                    image = raw.convert("RGB")
                if view == "map":
                    image = image.crop((120, 120, 264, 264))
                else:
                    image = image.resize((144, 144), Image.Resampling.LANCZOS)
                x, y = i * 144, ((lod - 1) * 4 + vi) * 156
                review.paste(image, (x, y + 12))
                draw.text((x+3, y), f"L{lod} {view} {label} {index}", fill="white")
            # Full regularly sampled sheets for each pose and each view.
            for label in labels:
                imgs = []
                for p in paths[label]:
                    with Image.open(p) as raw:
                        imgs.append(raw.convert("RGB"))
                n = len(imgs)
                stem = out / f"{key}-{view}-{label}"
                columns = min(8, n)
                sheet = Image.new("RGB", (columns*144, ((n+columns-1)//columns)*160), "#293236")
                text = ImageDraw.Draw(sheet)
                for i, im in enumerate(imgs):
                    x, y = i % columns * 144, i // columns * 160
                    thumb = im.crop((120,120,264,264)) if view == "map" else im.resize((144,144), Image.Resampling.LANCZOS)
                    sheet.paste(thumb, (x, y+16))
                    text.text((x+4, y+2), f"{i:02d}", fill="white")
                sheet.save(stem.with_suffix(".png"), optimize=True)
                if view in ("threeQuarter","map") and label != "idle":
                    total = duration[label]
                    delays = [10*(round((i+1)*total*100/n)-round(i*total*100/n)) for i in range(n)]
                    imgs[0].save(stem.with_suffix(".gif"), save_all=True, append_images=imgs[1:],
                                 duration=delays, loop=0 if label in ("move","combat") else 1,
                                 disposal=2, optimize=True)
        print(key, counts[key], "frames")
    review.save(out / f"{id}-review.png", optimize=True)
(root / "capture-index.json").write_text(json.dumps({"views": views, "poses": labels, "frames": counts,
    "total": sum(counts.values()), "source": "actual WebGL model studio frames"}, indent=2)+"\n")
