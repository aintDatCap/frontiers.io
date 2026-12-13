import bpy, sys
from mathutils import Vector

s = bpy.context.scene
print(s.name, len(s.objects))
s.render.engine = "BLENDER_WORKBENCH"
s.display.shading.light = "STUDIO"
s.display.shading.color_type = "VERTEX"
s.display.shading.show_shadows = True
s.display.shading.show_cavity = True
s.display.shading.cavity_type = "BOTH"
s.display.shading.background_type = "WORLD"
s.world = bpy.data.worlds.new("Review")
s.world.color = (0.15, 0.18, 0.18)
s.render.resolution_x = s.render.resolution_y = 480
s.render.resolution_percentage = 100
s.render.image_settings.file_format = "PNG"
cam = bpy.data.objects.new("Review", bpy.data.cameras.new("Review"))
s.collection.objects.link(cam)
s.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = 1.28
center = Vector((0, 0, 0.53))
for n, p in [
    ("front", (0, -4, 0)),
    ("side", (4, 0, 0)),
    ("rear", (0, 4, 0)),
    ("threequarter", (3, -4, 1.4)),
]:
    cam.location = center + Vector(p)
    cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
    s.render.filepath = (
        "test-results/blender-infantry/" + sys.argv[-1] + "-" + n + ".png"
    )
    bpy.ops.render.render(write_still=True)
