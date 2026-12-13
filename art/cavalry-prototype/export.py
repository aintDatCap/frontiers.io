"""Export each editable scene into identity-transform, vertex-painted GLB."""

from pathlib import Path
import bpy
import sys

root = Path.cwd()
if sys.argv[-1] == "assemble":
    bpy.context.window.scene = bpy.data.scenes["Cavalry LOD2 master"]
    bpy.ops.wm.save_as_mainfile(
        filepath=str(root / "art/cavalry-prototype/cavalry.blend")
    )

for lod in (1, 2):
    scene = bpy.data.scenes[f"Cavalry LOD{lod} master"]
    bpy.context.window.scene = scene
    for obj in bpy.data.objects:
        if "runtime_part" in obj:
            obj.name = f"reserve_{obj.name}"
    for obj in scene.objects:
        obj.name = obj["runtime_part"]
    bpy.ops.export_scene.gltf(
        filepath=str(root / "public/models/units" / f"cavalry-blender-lod{lod}.glb"),
        export_format="GLB",
        use_active_scene=True,
        export_yup=True,
        export_vertex_color="ACTIVE",
        export_animations=False,
        export_attributes=True,
    )
