"""Assemble the editable two-scene master and export rigid GLBs with Blender.

From repository root:
  blender -b test-results/blender-infantry/detail.blend --python art/infantry-prototype/export.py -- assemble
  blender -b art/infantry-prototype/infantry.blend --python art/infantry-prototype/export.py
"""

import sys
from pathlib import Path
import bpy

root = Path.cwd()
source = root / "art/infantry-prototype/infantry.blend"
if sys.argv[-1] == "assemble":
    high = bpy.context.scene
    high.name = "Infantry LOD2 master"
    for obj in high.objects:
        obj["runtime_part"] = obj.name
        obj.name += "_LOD2"
    with bpy.data.libraries.load(
        str(root / "test-results/blender-infantry/lod1.blend"), link=False
    ) as (available, loaded):
        loaded.scenes = ["Infantry Prototype"]
    low = loaded.scenes[0]
    low.name = "Infantry LOD1 master"
    for obj in low.objects:
        obj["runtime_part"] = obj.name
        obj.name += "_LOD1"
    # The source opens with the detailed sculpt. It contains both editable
    # meshes and the same painted vertex-color material as the export.
    bpy.context.window.scene = high
    bpy.ops.wm.save_as_mainfile(filepath=str(source))

for lod in (1, 2):
    scene = bpy.data.scenes[f"Infantry LOD{lod} master"]
    bpy.context.window.scene = scene
    objects = list(scene.objects)
    mods = []
    for obj in objects:
        obj.data.calc_loop_triangles()
        obj.name = obj["runtime_part"]
        if lod == 2:
            # Decimation is reserved for detail-heavy islands, not joints or
            # helmet/limb profiles in the hand-authored operative mesh.
            kind = obj.name.split("_")[-2].removesuffix("L").removesuffix("R")
            target = {"body": 1990, "prop": 360}.get(kind)
            if target and target < len(obj.data.loop_triangles):
                mod = obj.modifiers.new("Tactical reduction", "DECIMATE")
                mod.ratio = target / len(obj.data.loop_triangles)
                mods.append((obj, mod))
    print(
        "LOD", lod, "master triangles", sum(len(o.data.loop_triangles) for o in objects)
    )
    path = root / "public/models/units" / f"infantry-blender-lod{lod}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_active_scene=True,
        export_apply=True,
        export_yup=True,
        export_vertex_color="ACTIVE",
        export_animations=False,
        export_attributes=True,
    )
    for obj, mod in mods:
        obj.modifiers.remove(mod)
    for obj in objects:
        obj.name += f"_LOD{lod}"
    print(path)
