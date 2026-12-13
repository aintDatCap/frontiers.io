"""Original painted cavalry miniature, sculpted in Blender MCP.

Coordinates below are game Y-up, +Z forward; conversion occurs once on export.
"""

import math
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

COAT = (0.46, 0.30, 0.19)
DARK = (0.23, 0.16, 0.12)
MANE = (0.19, 0.135, 0.105)
HOOF = (0.19, 0.18, 0.16)
OLIVE = (0.40, 0.45, 0.30)
CLOTH = (0.46, 0.48, 0.34)
LEATHER = (0.29, 0.21, 0.15)
BLANKET = (0.54, 0.48, 0.34)
SKIN = (0.68, 0.49, 0.35)
HELMET = (0.34, 0.38, 0.32)
STEEL = (0.57, 0.60, 0.59)
BOOT = (0.23, 0.23, 0.20)


def shade(c, k):
    return tuple(min(1, v * k) for v in c)


def linear(c):
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def xyz(p):
    x, y, z = p
    return (x, -z, y)


class Part:
    def __init__(self):
        self.v = []
        self.f = []
        self.c = []
        self.weights = []
        self.smooth = []

    def loft(self, rings, colors, weights=None, smooth=True):
        n = len(rings[0])
        base = len(self.v)
        for j, ring in enumerate(rings):
            self.v.extend(ring)
            color = colors[j] if len(colors) == len(rings) else colors[0]
            self.c.extend([color] * n)
            self.weights.extend([weights[j] if weights else (0.0, 0.0)] * n)
        for j in range(len(rings) - 1):
            for i in range(n):
                self.f.append(
                    tuple(
                        base + k
                        for k in (
                            j * n + i,
                            j * n + (i + 1) % n,
                            (j + 1) * n + (i + 1) % n,
                            (j + 1) * n + i,
                        )
                    )
                )
                self.smooth.append(smooth)
        self.f.extend(
            [
                tuple(base + i for i in range(n - 1, -1, -1)),
                tuple(base + (len(rings) - 1) * n + i for i in range(n)),
            ]
        )
        self.smooth.extend([False, False])

    def finish(self, scene, name, mat):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([xyz(v) for v in self.v], [], self.f)
        mesh.update()
        for p, s in zip(mesh.polygons, self.smooth):
            p.use_smooth = s
        paint = mesh.color_attributes.new(
            name="Paint", type="FLOAT_COLOR", domain="POINT"
        )
        a = mesh.attributes.new("_BLEND_A", "FLOAT", "POINT")
        b = mesh.attributes.new("_BLEND_B", "FLOAT", "POINT")
        for i, (c, w) in enumerate(zip(self.c, self.weights)):
            paint.data[i].color = (*linear(c), 1)
            a.data[i].value = w[0]
            b.data[i].value = w[1]
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bmesh.ops.triangulate(bm, faces=list(bm.faces))
        assert all(e.is_manifold for e in bm.edges), name
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(mat)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        obj["runtime_part"] = name
        scene.collection.objects.link(obj)
        return obj


def ellipse(cx, cy, cz, rx, ry, n, axis):
    return [
        (
            cx + rx * math.cos(2 * math.pi * i / n),
            cy + (ry * math.sin(2 * math.pi * i / n) if axis == "z" else 0),
            cz + (ry * math.sin(2 * math.pi * i / n) if axis == "y" else 0),
        )
        for i in range(n)
    ]


def vertical(p, levels, n, colors, weights=None, smooth=True):
    p.loft(
        [ellipse(x, y, z, rx, rz, n, "y") for y, x, z, rx, rz in levels],
        colors,
        weights,
        smooth,
    )


def lengthwise(p, levels, n, colors, smooth=True):
    p.loft(
        [ellipse(x, y, z, rx, ry, n, "z") for z, x, y, rx, ry in levels],
        colors,
        smooth=smooth,
    )


def sweep(p, levels, n, colors, smooth=True, weights=None):
    # Rings perpendicular to local centerline, stable across bends.
    points = [Vector(v[:3]) for v in levels]
    rings = []
    for i, (_, _, _, rx, ry) in enumerate(levels):
        tangent = (
            points[min(i + 1, len(points) - 1)] - points[max(0, i - 1)]
        ).normalized()
        ref = Vector((1, 0, 0))
        if abs(tangent.dot(ref)) > 0.95:
            ref = Vector((0, 0, 1))
        u = (ref - tangent * ref.dot(tangent)).normalized()
        v = tangent.cross(u).normalized()
        rings.append(
            [
                tuple(
                    points[i]
                    + u * (rx * math.cos(2 * math.pi * j / n))
                    + v * (ry * math.sin(2 * math.pi * j / n))
                )
                for j in range(n)
            ]
        )
    p.loft(rings, colors, weights=weights, smooth=smooth)


def tube(p, a, b, r, n, color):
    sweep(p, [(*a, r, r), (*b, r, r)], n, [color])


def box(p, x, y, z, w, h, d, c, n=8):
    vertical(
        p,
        [(y - h / 2, x, z, w / 2, d / 2), (y + h / 2, x, z, w / 2, d / 2)],
        n,
        [c],
        smooth=False,
    )


def create(lod):
    high = lod == 2
    n = 10 if high else 6
    name = f"Cavalry LOD{lod} master"
    old = bpy.data.scenes.get(name)
    if old and old != bpy.context.scene and old.get("frontiers_cavalry"):
        bpy.data.scenes.remove(old)
    scene = bpy.data.scenes.new(name)
    scene["frontiers_cavalry"] = True
    mat = bpy.data.materials.get("Cavalry matte paint")
    if mat is None:
        mat = bpy.data.materials.new("Cavalry matte paint")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Roughness"].default_value = 0.92
        color = mat.node_tree.nodes.new("ShaderNodeVertexColor")
        color.layer_name = "Paint"
        mat.node_tree.links.new(color.outputs["Color"], bsdf.inputs["Base Color"])
    parts = {}

    def part(name):
        parts[name] = Part()
        return parts[name]

    body = Part()
    # Broad barrel; shoulder and croup narrow in plan, belly rises at flank.
    lengthwise(
        body,
        [
            (-0.57, 0, 0.745, 0.045, 0.080),
            (-0.49, 0, 0.715, 0.145, 0.170),
            (-0.33, 0, 0.695, 0.215, 0.225),
            (-0.12, 0, 0.675, 0.225, 0.225),
            (0.12, 0, 0.69, 0.205, 0.226),
            (0.30, 0, 0.73, 0.18, 0.224),
            (0.44, 0, 0.765, 0.105, 0.17),
            (0.49, 0, 0.77, 0.045, 0.09),
        ],
        n,
        [
            shade(COAT, 0.9),
            COAT,
            shade(COAT, 1.06),
            COAT,
            COAT,
            shade(COAT, 1.04),
            COAT,
            COAT,
        ],
    )
    # Arched neck with a broad base and deep throat; long tapered head.
    vertical(
        body,
        [
            (0.72, 0, 0.30, 0.136, 0.19),
            (0.87, 0, 0.34, 0.145, 0.191),
            (1.00, 0, 0.43, 0.113, 0.154),
            (1.14, 0, 0.49, 0.085, 0.112),
            (1.215, 0, 0.54, 0.065, 0.076),
        ],
        n,
        [COAT, COAT, shade(COAT, 1.06), COAT, COAT],
    )
    lengthwise(
        body,
        [
            (0.46, 0, 1.19, 0.045, 0.067),
            (0.54, 0, 1.19, 0.095, 0.105),
            (0.64, 0, 1.14, 0.083, 0.101),
            (0.75, 0, 1.067, 0.063, 0.071),
            (0.84, 0, 1.036, 0.064, 0.058),
            (0.87, 0, 1.037, 0.044, 0.044),
        ],
        n,
        [COAT, COAT, COAT, shade(COAT, 0.92), DARK, DARK],
    )
    # Voxel union removes the neck/barrel and jaw seams; controlled collapse
    # keeps the organic form economical. The final editable mesh is baked.
    core = body.finish(scene, "cavb_core_temp", mat)
    remesh = core.modifiers.new("Anatomical union", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = 0.018
    remesh.use_smooth_shade = True
    smooth = core.modifiers.new("Sculpt smoothing", "SMOOTH")
    smooth.factor = 0.72
    smooth.iterations = 3
    with bpy.context.temp_override(scene=scene, view_layer=scene.view_layers[0]):
        deps = bpy.context.evaluated_depsgraph_get()
        evaluated = core.evaluated_get(deps)
        temp = evaluated.to_mesh()
        temp.calc_loop_triangles()
        ratio = min(1, (720 if high else 360) / len(temp.loop_triangles))
        evaluated.to_mesh_clear()
        dec = core.modifiers.new("Silhouette LOD", "DECIMATE")
        dec.ratio = ratio
        deps.update()
        evaluated = core.evaluated_get(deps)
        temp = evaluated.to_mesh()
        body = part("cavb_body")
        for v in temp.vertices:
            x, y, z = v.co
            body.v.append((x, z, -y))
            muzzle = max(0, min(1, (-y - 0.72) / 0.12))
            base = tuple(COAT[i] * (1 - muzzle) + DARK[i] * muzzle for i in range(3))
            body.c.append(shade(base, 0.90 + 0.17 * max(0, min(1, (z - 0.46) / 0.6))))
            body.weights.append((0.0, 0.0))
        for poly in temp.polygons:
            body.f.append(tuple(poly.vertices))
            body.smooth.append(True)
        evaluated.to_mesh_clear()
    bpy.data.objects.remove(core, do_unlink=True)
    # Fit tack to the *actual* decimated core of each LOD, not an approximate
    # ellipsoid. Rays start inside the barrel and follow its radial surface.
    barrel = BVHTree.FromPolygons([Vector(v) for v in body.v], body.f)

    def fitted(z, angle, offset):
        direction = Vector((math.cos(angle), math.sin(angle), 0))
        hit, _, _, _ = barrel.ray_cast(Vector((0, 0.675, z)), direction)
        if hit is None:
            raise RuntimeError("Missing barrel surface")
        return tuple(hit + direction * offset)

    # Ear silhouette, mane hugging the crest, tack and facial marks.
    for side in (-1, 1):
        sweep(
            body,
            [
                (side * 0.049, 1.249, 0.54, 0.033, 0.025),
                (side * 0.067, 1.305, 0.525, 0.024, 0.020),
                (side * 0.075, 1.365, 0.535, 0.007, 0.008),
            ],
            6,
            [COAT, shade(COAT, 0.92), DARK],
        )
        if high:
            sweep(
                body,
                [
                    (side * 0.082, 1.185, 0.626, 0.015, 0.013),
                    (side * 0.093, 1.185, 0.626, 0.013, 0.011),
                ],
                6,
                [DARK],
            )
            sweep(
                body,
                [
                    (side * 0.057, 1.044, 0.838, 0.013, 0.011),
                    (side * 0.064, 1.044, 0.838, 0.010, 0.008),
                ],
                6,
                [MANE],
            )
        # cheek strap from poll to nose band
        sweep(
            body,
            [
                (side * 0.073, 1.24, 0.55, 0.013, 0.009),
                (side * 0.093, 1.175, 0.62, 0.012, 0.008),
                (side * 0.071, 1.066, 0.79, 0.011, 0.008),
            ],
            4,
            [LEATHER],
            smooth=False,
        )
    sweep(
        body,
        [
            (0, 0.89, 0.184, 0.042, 0.026),
            (0, 1.01, 0.285, 0.044, 0.035),
            (0, 1.15, 0.388, 0.038, 0.028),
            (0, 1.24, 0.48, 0.033, 0.023),
            (0, 1.26, 0.55, 0.023, 0.020),
        ],
        n,
        [MANE],
    )
    # Nose band conforms to the muzzle, with cheek straps remaining outside.
    sweep(
        body,
        [
            (-0.071, 1.052, 0.788, 0.011, 0.010),
            (-0.052, 1.094, 0.788, 0.011, 0.010),
            (0, 1.108, 0.788, 0.011, 0.010),
            (0.052, 1.094, 0.788, 0.011, 0.010),
            (0.071, 1.052, 0.788, 0.011, 0.010),
        ],
        4,
        [LEATHER],
        smooth=False,
    )
    reins = part("cavb_reins")
    # Both reins follow the exterior; cross behind the crest, never through it.
    for side in (-1, 1):
        route = [
            (side * 0.071, 1.055, 0.782, 0.010, 0.009),
            (side * 0.106, 1.08, 0.64, 0.010, 0.009),
            (side * 0.142, 1.105, 0.46, 0.010, 0.009),
            (side * 0.13, 1.115, 0.325, 0.010, 0.009),
        ]
        if side > 0:
            route.extend(
                [
                    (0.015, 1.115, 0.285, 0.010, 0.009),
                    (-0.10, 1.095, 0.25, 0.010, 0.009),
                ]
            )
        else:
            route.append((-0.10, 1.095, 0.25, 0.010, 0.009))
        sweep(
            reins,
            route,
            4,
            [LEATHER],
            smooth=False,
            weights=[(0.0, 0.0)] * (len(route) - 2) + [(0.25, 0.0), (1.0, 0.0)],
        )

    # Fit a short blanket above the swept shoulder/haunch envelope.
    # A narrow inset shell, rather than a solid slab, follows the coat.
    def pad_ring(z, end):
        steps = 6
        edge = math.radians(26 if end else 19)
        angles = [edge + (math.pi - 2 * edge) * i / (steps - 1) for i in range(steps)]
        outer = [fitted(z, a, 0.026) for a in angles]
        inner = [fitted(z, a, -0.009) for a in reversed(angles)]
        return outer + inner

    body.loft(
        [
            pad_ring(z, end)
            for z, end in [
                (-0.262, True),
                (-0.19, False),
                (0.065, False),
                (0.164, True),
            ]
        ],
        [BLANKET],
        smooth=False,
    )
    lengthwise(
        body,
        [
            (-0.235, 0, 0.925, 0.12, 0.064),
            (-0.13, 0, 0.925, 0.162, 0.065),
            (0.08, 0, 0.922, 0.15, 0.049),
            (0.155, 0, 0.925, 0.10, 0.045),
        ],
        8,
        [LEATHER],
    )
    # Continuous narrow hollow girth following the barrel; no solid end cap
    # can protrude below the belly. Angular strip loops are closed at the seam.
    base = len(body.v)
    count = 12
    for i in range(count):
        angle = 2 * math.pi * i / count
        # On the belly the leather is nearly flush, not a pendant tab.
        outer = 0.004 + 0.018 * max(0.0, 1.0 + math.sin(angle))
        outer = min(0.022, outer)
        for z, offset in [
            (-0.039, outer),
            (0.003, outer),
            (0.003, -0.012),
            (-0.039, -0.012),
        ]:
            body.v.append(fitted(z, angle, offset))
            body.c.append(LEATHER)
            body.weights.append((0.0, 0.0))
    for i in range(count):
        for j in range(4):
            body.f.append(
                tuple(
                    base + k
                    for k in (
                        4 * i + j,
                        4 * i + (j + 1) % 4,
                        4 * ((i + 1) % count) + (j + 1) % 4,
                        4 * ((i + 1) % count) + j,
                    )
                )
            )
            body.smooth.append(j == 0)
    for side in (-1, 1):
        vertical(
            body,
            [
                (0.751, side * 0.174, -0.252, 0.054, 0.072),
                (0.774, side * 0.18, -0.252, 0.066, 0.087),
                (0.868, side * 0.18, -0.252, 0.068, 0.087),
                (0.898, side * 0.177, -0.252, 0.058, 0.075),
            ],
            8 if high else 6,
            [LEATHER],
        )
        if high:
            vertical(
                body,
                [
                    (0.859, side * 0.187, -0.252, 0.071, 0.089),
                    (0.884, side * 0.187, -0.252, 0.069, 0.086),
                ],
                8,
                [shade(LEATHER, 1.22)],
                smooth=False,
            )
        # Stirrup leather outside the calf, connected to a metal cradle under
        # the boot. Keep a reduced but complete cradle in the operative LOD.
        sweep(
            body,
            [
                (side * 0.166, 0.86, -0.034, 0.010, 0.009),
                (side * 0.251, 0.70, 0.033, 0.011, 0.009),
                (side * 0.291, 0.553, 0.057, 0.011, 0.009),
            ],
            4,
            [LEATHER],
            smooth=False,
        )
        sweep(
            body,
            [
                (side * 0.291, 0.559, 0.057, 0.012, 0.011),
                (side * 0.291, 0.510, 0.076, 0.012, 0.011),
                (side * 0.247, 0.503, 0.084, 0.012, 0.011),
                (side * 0.204, 0.511, 0.084, 0.012, 0.011),
                (side * 0.204, 0.55, 0.055, 0.012, 0.011),
            ],
            4,
            [STEEL],
            smooth=False,
        )
    sweep(
        body,
        [
            (-0.16, 0.948, -0.247, 0.045, 0.045),
            (0, 0.96, -0.247, 0.057, 0.05),
            (0.16, 0.948, -0.247, 0.045, 0.045),
        ],
        8,
        [BLANKET],
    )
    rider = part("cavb_rider")
    # Rider seated: continuous jacket, purposeful collar/belt and compact helmet.
    vertical(
        rider,
        [
            (0.925, 0, -0.045, 0.108, 0.079),
            (0.995, 0, -0.034, 0.122, 0.092),
            (1.065, 0, -0.025, 0.108, 0.074),
            (1.17, 0, -0.018, 0.123, 0.082),
            (1.23, 0, -0.008, 0.145, 0.087),
            (1.27, 0, -0.007, 0.109, 0.066),
            (1.29, 0, -0.006, 0.058, 0.044),
        ],
        n,
        [OLIVE, OLIVE, shade(OLIVE, 0.9), OLIVE, CLOTH, OLIVE, OLIVE],
        weights=[
            (1.0, 0.0),
            (0.25, 0.0),
            (0.0, 0.0),
            (0.0, 0.0),
            (0.0, 0.0),
            (0.0, 0.0),
            (0.0, 0.0),
        ],
    )
    vertical(
        rider,
        [(1.035, 0, -0.025, 0.113, 0.081), (1.065, 0, -0.024, 0.113, 0.081)],
        n,
        [LEATHER],
        smooth=False,
    )
    vertical(
        rider,
        [(1.273, 0, -0.004, 0.041, 0.039), (1.33, 0, 0.003, 0.042, 0.039)],
        6,
        [SKIN],
    )
    vertical(
        rider,
        [
            (1.313, 0, 0.016, 0.042, 0.046),
            (1.35, 0, 0.016, 0.062, 0.060),
            (1.405, 0, 0.01, 0.068, 0.066),
            (1.45, 0, 0.006, 0.060, 0.055),
        ],
        n,
        [shade(SKIN, 0.85), SKIN, SKIN, SKIN],
    )
    if high:
        lengthwise(
            rider,
            [(0.055, 0, 1.365, 0.025, 0.023), (0.078, 0, 1.369, 0.014, 0.017)],
            6,
            [SKIN],
            smooth=False,
        )
        # Broad painted eye/brow indication, no minute eyeball spheres.
        for side in (-1, 1):
            sweep(
                rider,
                [
                    (side * 0.022, 1.399, 0.062, 0.007, 0.006),
                    (side * 0.047, 1.395, 0.056, 0.007, 0.006),
                ],
                4,
                [shade(SKIN, 0.56)],
                smooth=False,
            )
    vertical(
        rider,
        [
            (1.414, 0, 0.004, 0.087, 0.098),
            (1.435, 0, 0.004, 0.092, 0.10),
            (1.474, 0, -0.001, 0.077, 0.081),
            (1.503, 0, -0.004, 0.052, 0.054),
            (1.518, 0, -0.004, 0.024, 0.026),
        ],
        n,
        [shade(HELMET, 0.8), HELMET, shade(HELMET, 1.12), HELMET, HELMET],
    )
    # Continuous thigh-to-boot surface, without exposed opposing end caps.
    for side in (-1, 1):
        sweep(
            body,
            [
                (side * 0.070, 0.974, -0.045, 0.066, 0.066),
                (side * 0.151, 0.862, 0.024, 0.069, 0.073),
                (side * 0.221, 0.778, 0.091, 0.053, 0.054),
                (side * 0.226, 0.753, 0.089, 0.052, 0.054),
                (side * 0.239, 0.667, 0.064, 0.043, 0.043),
                (side * 0.247, 0.553, 0.039, 0.037, 0.039),
                (side * 0.247, 0.54, 0.092, 0.041, 0.035),
                (side * 0.247, 0.534, 0.134, 0.034, 0.025),
            ],
            n,
            [OLIVE, OLIVE, shade(OLIVE, 0.88), BOOT, BOOT, BOOT, BOOT, BOOT],
        )
    # Left sleeve is embedded inside shoulder, both reins end in its hand.
    sweep(
        rider,
        [
            (-0.083, 1.225, -0.007, 0.043, 0.046),
            (-0.13, 1.207, 0.014, 0.054, 0.055),
            (-0.172, 1.112, 0.10, 0.046, 0.048),
            (-0.106, 1.095, 0.23, 0.035, 0.034),
        ],
        n,
        [OLIVE, OLIVE, OLIVE, CLOTH],
    )
    sweep(
        rider,
        [(-0.106, 1.095, 0.219, 0.035, 0.030), (-0.10, 1.095, 0.27, 0.030, 0.026)],
        6,
        [SKIN],
    )
    # Right arm is a separate connected articulated group; saber is an artistic
    # nonfunctional symbol for mounted combat, with no firing/smoke cue.
    arm = part("cavb_arm")
    sweep(
        arm,
        [
            (0.079, 1.225, -0.007, 0.044, 0.045),
            (0.13, 1.211, 0.008, 0.055, 0.055),
            (0.174, 1.12, 0.025, 0.048, 0.048),
            (0.24, 1.037, 0.149, 0.034, 0.035),
        ],
        n,
        [OLIVE, OLIVE, OLIVE, CLOTH],
        weights=[(1.0, 0.0), (0.45, 0.0), (0.0, 0.0), (0.0, 0.0)],
    )
    sweep(
        arm,
        [(0.24, 1.037, 0.145, 0.036, 0.032), (0.245, 1.019, 0.19, 0.031, 0.028)],
        6,
        [SKIN],
    )
    tube(arm, (0.245, 1.025, 0.16), (0.245, 0.991, 0.216), 0.016, 6, LEATHER)
    tube(arm, (0.211, 0.991, 0.218), (0.279, 0.991, 0.218), 0.012, 6, STEEL)
    sweep(
        arm,
        [
            (0.245, 0.986, 0.215, 0.010, 0.019),
            (0.251, 0.86, 0.37, 0.009, 0.018),
            (0.254, 0.765, 0.49, 0.006, 0.013),
            (0.254, 0.73, 0.535, 0.003, 0.003),
        ],
        4,
        [STEEL, STEEL, shade(STEEL, 1.15), STEEL],
        smooth=False,
    )
    tail = part("cavb_tail")
    sweep(
        tail,
        [
            (0, 0.803, -0.48, 0.055, 0.053),
            (0, 0.696, -0.58, 0.054, 0.047),
            (0.017, 0.52, -0.65, 0.041, 0.043),
            (0.024, 0.41, -0.675, 0.030, 0.036),
            (0.022, 0.31, -0.665, 0.012, 0.017),
        ],
        n,
        [MANE, MANE, shade(MANE, 0.9), MANE],
    )
    # Named, seam-matched joint rings. Adjacent meshes share precisely the
    # same bind ring and .5/.5 transforms at the knee and fetlock.
    for front in (True, False):
        h = 0.30 if front else -0.34
        k = 0.33 if front else -0.43
        a = 0.29 if front else -0.35
        ky = 0.415 if front else 0.40
        for side in (-1, 1):
            x = side * 0.144
            prefix = (
                "cavb_"
                + ("front" if front else "rear")
                + "_"
                + ("l" if side < 0 else "r")
            )
            upper = part(prefix + "_upper")
            lower = part(prefix + "_lower")
            foot = part(prefix + "_foot")
            r = 0.040 if front else 0.043
            vertical(
                upper,
                [
                    (0.825, x * 0.66, h, 0.038, 0.045),
                    (
                        0.76,
                        x * 0.96,
                        h,
                        0.079 if front else 0.097,
                        0.091 if front else 0.12,
                    ),
                    (
                        0.59,
                        x,
                        h + (0.026 if front else 0.085),
                        0.061 if front else 0.080,
                        0.072 if front else 0.092,
                    ),
                    (ky + 0.062, x, k + 0.01, r * 1.14, r * 1.16),
                    (ky, x, k, r, r),
                ],
                n,
                [COAT, COAT, COAT, shade(COAT, 0.87), shade(COAT, 0.8)],
                [(0.0, 1.0), (0.0, 0.45), (0.0, 0.0), (0.12, 0.0), (0.5, 0.0)],
            )
            vertical(
                lower,
                [
                    (ky, x, k, r, r),
                    (ky - 0.060, x, k + (0.002 if front else 0.03), r * 0.86, r * 0.87),
                    (0.21, x, a, 0.028, 0.031),
                    (0.126, x, a, 0.029, 0.031),
                    (0.075, x, a, 0.032, 0.036),
                ],
                n,
                [shade(COAT, 0.8), shade(COAT, 0.8), DARK, DARK, DARK],
                [(0.5, 0.0), (0.12, 0.0), (0.0, 0.0), (0.0, 0.10), (0.0, 0.5)],
            )
            vertical(
                foot,
                [
                    (0.075, x, a, 0.032, 0.036),
                    (0.038, x, a + 0.012, 0.041, 0.052),
                    (0, x, a + 0.014, 0.039, 0.049),
                ],
                n,
                [DARK, HOOF, HOOF],
                [(0.5, 0.0), (0.03, 0.0), (0.0, 0.0)],
                smooth=False,
            )
    # All parts share a single matte paint material.
    for name, p in parts.items():
        p.finish(scene, name, mat)
    return scene
