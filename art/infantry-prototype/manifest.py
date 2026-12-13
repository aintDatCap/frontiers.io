"""Generate studio-only metadata from the actual exported GLBs."""

import json
import struct
from pathlib import Path

root = Path(__file__).resolve().parents[2]
directory = root / "public/models/units"
entries = []
for lod in (1, 2):
    key = f"infantry-blender-lod{lod}"
    data = (directory / f"{key}.glb").read_bytes()
    (length,) = struct.unpack_from("<I", data, 12)
    gltf = json.loads(data[20 : 20 + length])
    primitives = [p for m in gltf["meshes"] for p in m["primitives"]]
    accessors = gltf["accessors"]
    positions = [accessors[p["attributes"]["POSITION"]] for p in primitives]
    lower = [min(a["min"][i] for a in positions) for i in range(3)]
    upper = [max(a["max"][i] for a in positions) for i in range(3)]
    assert all(
        not any(k in n for k in ("matrix", "translation", "rotation", "scale"))
        for n in gltf["nodes"]
    )
    assert all(
        all(k in p["attributes"] for k in ("COLOR_0", "NORMAL", "_BLEND_A", "_BLEND_B"))
        for p in primitives
    )
    names = [n["name"] for n in gltf["nodes"]]
    assert len(names) == len(set(names)) == 12
    entries.append(
        dict(
            key=key,
            id="infantry",
            category="land",
            lod=lod,
            preset="generic",
            palette="generic",
            triangles=sum(accessors[p["indices"]]["count"] // 3 for p in primitives),
            meshes=len(primitives),
            materials=len(gltf["materials"]),
            bytes=len(data),
            bounds=dict(
                min=lower, max=upper, size=[b - a for a, b in zip(lower, upper)]
            ),
            movingParts=names,
            combatAnchors=[
                dict(
                    part="fig_regular_0_0_0_25_prop_blender",
                    position=[0.065, 0.6246, 0.5016],
                    direction=[0, -0.25, 1],
                )
            ],
            pivot=[0, 0, 0],
            seed=1,
            version=1,
            path=f"/models/units/{key}.glb",
        )
    )
(directory / "infantry-blender-manifest.json").write_text(
    json.dumps(
        dict(version=1, entries=entries, palettes={"generic": 16777215}), indent=4
    )
    + "\n"
)
