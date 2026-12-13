"""Export only the six regional prototype scenes, without touching other assets."""
from pathlib import Path
import re
import bpy

qa = Path.cwd() / "test-results/strategic-atlas/prototypes"
for scene in bpy.data.scenes:
    if not scene.name.startswith("Atlas "):
        continue
    bpy.context.window.scene = scene
    name = re.sub(r"\.\d+$", "", scene.name.removeprefix("Atlas "))
    bpy.ops.export_scene.gltf(filepath=str(qa / f"{name}.glb"), export_format="GLB", use_active_scene=True, export_yup=True, export_animations=False)
