"""An original generic European infantry miniature. See README for pipeline."""


def create(stage):
    name = "Infantry Prototype"
    previous = bpy.data.scenes.get(name)
    if previous:
        for obj in list(previous.objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.scenes.remove(previous)
    scene = bpy.data.scenes.new(name)
    coll = bpy.data.collections.new("Infantry " + stage)
    scene.collection.children.link(coll)
    mat = bpy.data.materials.new("Painted matte " + stage)
    mat.use_nodes = True
    mat.diffuse_color = (0.25, 0.28, 0.18, 1)
    bs = mat.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Roughness"].default_value = 0.92
    bs.inputs["Metallic"].default_value = 0.04
    vc = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Paint"
    mat.node_tree.links.new(vc.outputs["Color"], bs.inputs["Base Color"])
    global QUALITY
    QUALITY = stage
    detail = stage == "detailed"
    low = stage == "lod1"
    parts = {}

    def part(n):
        parts[n] = Surface()
        return parts[n]

    polish(parts, detail)
    relax_jacket(parts)
    body = parts[PREFIX + "body"]
    for side in (-1, 1):
        fit_harness(body, body.harness_faces, side, detail)
    objects = {n: p.mesh(n + "_blender", coll, mat) for n, p in parts.items()}
    smooth_jacket_seams(parts, objects)
    return scene, coll
