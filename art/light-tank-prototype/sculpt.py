"""Original, nonfunctional light tank miniature, authored in Blender."""

import math
import bpy
import bmesh

OLIVE = (0.42, 0.46, 0.32)
EDGE = (0.51, 0.54, 0.39)
DARK = (0.27, 0.31, 0.22)
STEEL = (0.32, 0.34, 0.32)
RUBBER = (0.14, 0.15, 0.14)
TRACK = (0.29, 0.27, 0.22)


def shade(c, k):
    return tuple(min(1, v * k) for v in c)


def linear(c):
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


class Part:
    def __init__(self):
        self.v, self.f, self.c = [], [], []
        self.uv = None

    def add(self, verts, faces, colors):
        n = len(self.v)
        self.v.extend(verts)
        self.f.extend(tuple(n + i for i in f) for f in faces)
        self.c.extend(colors)

    def loft(self, rings, colors):
        n = len(rings[0])
        faces, cols = [], []
        for j in range(len(rings) - 1):
            for i in range(n):
                faces.append(
                    (
                        j * n + i,
                        j * n + (i + 1) % n,
                        (j + 1) * n + (i + 1) % n,
                        (j + 1) * n + i,
                    )
                )
                cols.append(
                    colors[j]
                    if isinstance(colors[j][0], (float, int))
                    else colors[j][i]
                )
        faces += [
            tuple(range(n - 1, -1, -1)),
            tuple(range((len(rings) - 1) * n, len(rings) * n)),
        ]
        cols += [
            colors[0] if isinstance(colors[0][0], (float, int)) else colors[0][0],
            colors[-1] if isinstance(colors[-1][0], (float, int)) else colors[-1][0],
        ]
        self.add([p for ring in rings for p in ring], faces, cols)

    def finish(self, scene, name, mat):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([(x, -z, y) for x, y, z in self.v], [], self.f)
        mesh.update()
        attr = mesh.color_attributes.new(
            name="Paint", type="FLOAT_COLOR", domain="CORNER"
        )
        for poly, c in zip(mesh.polygons, self.c):
            for i, loop in enumerate(poly.loop_indices):
                value = c[i] if isinstance(c[0], tuple) else c
                attr.data[loop].color = (*linear(value), 1)
        layer = mesh.uv_layers.new(name="TreadLoop")
        if self.uv:
            for poly, uvs in zip(mesh.polygons, self.uv):
                for loop, uv in zip(poly.loop_indices, uvs):
                    layer.data[loop].uv = uv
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


def outline(w, f, r, b):
    return [
        (-w + b, f),
        (w - b, f),
        (w, f - b),
        (w, r + b),
        (w - b, r),
        (-w + b, r),
        (-w, r + b),
        (-w, f - b),
    ]


def armor(p, levels, colors, x=0):
    p.loft(
        [[(xx + x, y, z) for xx, z in outline(w, f, r, b)] for y, w, f, r, b in levels],
        colors,
    )


def panel(p, x, z, y, w, l, h, c, b=0.015):
    if b <= 0.005:
        p.loft(
            [
                [
                    (x + dx, yy, z + dz)
                    for dx, dz in [
                        (-w / 2, -l / 2),
                        (w / 2, -l / 2),
                        (w / 2, l / 2),
                        (-w / 2, l / 2),
                    ]
                ]
                for yy in (y, y + h)
            ],
            [c],
        )
    else:
        armor(
            p,
            [
                (y, w / 2, z + l / 2, z - l / 2, b),
                (
                    y + h,
                    w / 2 - 0.004,
                    z + l / 2 - 0.004,
                    z - l / 2 + 0.004,
                    max(0.002, b - 0.003),
                ),
            ],
            [c],
            x,
        )


def tube(p, axis, center, rings, n, colors):
    cx, cy, cz = center

    def point(a, r, t):
        u, v = r * math.cos(t), r * math.sin(t)
        if axis == "x":
            return cx + a, cy + u, cz + v
        if axis == "y":
            return cx + u, cy + a, cz + v
        return cx + u, cy + v, cz + a

    p.loft(
        [[point(a, r, 2 * math.pi * i / n) for i in range(n)] for a, r in rings], colors
    )


def belt(p, x, high):
    # Closed hollow track, curved ends surround wheels.
    arc = 10 if high else 6
    straight = 2 if high else 1
    path = []
    for i in range(arc + 1):
        a = -math.pi / 2 + math.pi * i / arc
        path.append((0.55, 0.172, math.cos(a), math.sin(a)))
    for i in range(1, straight):
        path.append((0.55 - 1.10 * i / straight, 0.172, 0, 1))
    for i in range(arc + 1):
        a = math.pi / 2 + math.pi * i / arc
        path.append((-0.55, 0.172, math.cos(a), math.sin(a)))
    for i in range(1, straight):
        path.append((-0.55 + 1.10 * i / straight, 0.172, 0, -1))
    verts = []
    for z, y, dz, dy in path:
        for xx, r in [
            (x - 0.093, 0.172),
            (x + 0.093, 0.172),
            (x + 0.093, 0.139),
            (x - 0.093, 0.139),
        ]:
            verts.append((xx, y + r * dy, z + r * dz))
    faces, cols = [], []
    # Seam-aware longitudinal UV, with uniform arc-length pitch on the belt.
    positions = [(z + 0.172 * dz, y + 0.172 * dy) for z, y, dz, dy in path]
    lengths = [0]
    for i, pt in enumerate(positions):
        lengths.append(lengths[-1] + math.dist(pt, positions[(i + 1) % len(path)]))
    p.uv = []
    for i in range(len(path)):
        for j in range(4):
            faces.append(
                (
                    4 * i + j,
                    4 * i + (j + 1) % 4,
                    4 * ((i + 1) % len(path)) + (j + 1) % 4,
                    4 * ((i + 1) % len(path)) + j,
                )
            )
            cols.append(shade(TRACK, 1 if j == 0 else (0.72 if j == 2 else 0.87)))
            u0, u1 = lengths[i] / lengths[-1], lengths[i + 1] / lengths[-1]
            v0, v1 = (0, 1) if j == 0 else (0.05, 0.18) if j in (1, 3) else (1, 0)
            p.uv.append([(u0, v0), (u0, v1), (u1, v1), (u1, v0)])
    p.add(verts, faces, cols)


def create(lod):
    high = lod == 2
    name = f"Light Tank LOD{lod} master"
    # Replace only our isolated, named master scenes, never the active user scene.
    old = bpy.data.scenes.get(name)
    if old and old != bpy.context.scene:
        bpy.data.scenes.remove(old)
    scene = bpy.data.scenes.new(name)
    scene["frontiers_light_tank_prototype"] = True
    mat = bpy.data.materials.get("Light Tank matte paint")
    if mat is None:
        mat = bpy.data.materials.new("Light Tank matte paint")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Roughness"].default_value = 0.92
        bsdf.inputs["Metallic"].default_value = 0.04
        color = mat.node_tree.nodes.new("ShaderNodeVertexColor")
        color.layer_name = "Paint"
        mat.node_tree.links.new(color.outputs["Color"], bsdf.inputs["Base Color"])
    parts = {}

    def part(name):
        parts[name] = Part()
        return parts[name]

    hull = part("hull")
    armor(
        hull,
        [
            (0.095, 0.252, 0.47, -0.48, 0.055),
            (0.265, 0.274, 0.60, -0.60, 0.045),
            (0.302, 0.281, 0.59, -0.60, 0.04),
        ],
        [DARK, shade(OLIVE, 0.78)],
    )
    armor(
        hull,
        [
            (0.272, 0.323, 0.636, -0.624, 0.05),
            (0.357, 0.322, 0.612, -0.611, 0.045),
            (0.492, 0.283, 0.38, -0.565, 0.045),
            (0.514, 0.262, 0.347, -0.541, 0.035),
        ],
        [shade(OLIVE, 0.81), OLIVE, EDGE],
    )
    for side in (-1, 1):
        x = side * 0.337
        hull.loft(
            [
                [
                    (x + dx, y, z)
                    for dx, y in [
                        (-0.095, 0.346),
                        (0.095, 0.346),
                        (0.095, 0.370),
                        (-0.095, 0.370),
                    ]
                ]
                for z in (-0.57, 0.55)
            ],
            [shade(OLIVE, 0.87)],
        )
        # Front light housings sit on the sloped glacis; bright lens planes.
        if high:
            tube(
                hull,
                "z",
                (side * 0.235, 0.397, 0.540),
                [(0, 0.031), (0.027, 0.031), (0.031, 0.023)],
                8,
                [DARK, EDGE],
            )
        # Continuous dark suspension side plate joins the axle centers to the tub.
        hull.loft(
            [
                [
                    (side * 0.281 + dx, y, z)
                    for dx, y in [
                        (-0.045, 0.103),
                        (0.045, 0.103),
                        (0.045, 0.225),
                        (-0.045, 0.225),
                    ]
                ]
                for z in (-0.55, 0.55)
            ],
            [DARK],
        )
    # Driver's observation slit on the actual upper glacis, inset into its plane.
    hull.loft(
        [
            [
                (-0.115, 0.459, 0.425),
                (0.015, 0.459, 0.425),
                (0.015, 0.476, 0.425),
                (-0.115, 0.476, 0.425),
            ],
            [
                (-0.115, 0.445, 0.459),
                (0.015, 0.445, 0.459),
                (0.015, 0.462, 0.459),
                (-0.115, 0.462, 0.459),
            ],
        ],
        [DARK],
    )
    panel(hull, -0.115, 0.245, 0.502, 0.19, 0.16, 0.018, DARK, 0.015 if high else 0.004)
    panel(hull, 0.115, 0.245, 0.502, 0.19, 0.16, 0.018, OLIVE, 0.015 if high else 0.004)
    panel(hull, 0, -0.418, 0.507, 0.35, 0.19, 0.018, DARK, 0.015 if high else 0.004)
    if high:
        for i in range(5):
            panel(hull, 0, -0.48 + i * 0.026, 0.525, 0.30, 0.012, 0.008, STEEL, 0.004)
        for side in (-1, 1):
            panel(
                hull,
                side * 0.195,
                -0.265,
                0.506,
                0.102,
                0.22,
                0.036,
                shade(OLIVE, 0.90),
            )
            tube(
                hull,
                "z",
                (side * 0.19, 0.39, -0.605),
                [(-0.043, 0.036), (0.015, 0.036)],
                8,
                [STEEL],
            )
    turret = part("turret")
    tube(
        turret,
        "y",
        (0, 0, -0.075),
        [(0.508, 0.197), (0.549, 0.197)],
        10 if high else 8,
        [DARK],
    )
    armor(
        turret,
        [
            (0.537, 0.212, 0.20, -0.339, 0.065),
            (0.565, 0.242, 0.225, -0.36, 0.075),
            (0.713, 0.217, 0.181, -0.33, 0.066),
            (0.745, 0.185, 0.146, -0.30, 0.055),
        ],
        [shade(OLIVE, 0.82), OLIVE, EDGE],
    )
    tube(
        turret,
        "y",
        (-0.067, 0, -0.146),
        [(0.741, 0.100), (0.775, 0.100), (0.790, 0.086)],
        10 if high else 6,
        [DARK, EDGE],
    )
    if high:
        panel(turret, 0.087, -0.13, 0.742, 0.112, 0.152, 0.014, shade(OLIVE, 1.08))
    tube(
        turret,
        "z",
        (0, 0.635, 0),
        [(0.177, 0.095), (0.233, 0.108), (0.283, 0.083)],
        10 if high else 6,
        [OLIVE, DARK],
    )
    gun = part("recoil_front")
    tube(
        gun,
        "z",
        (0, 0.635, 0),
        [
            (0.218, 0.059),
            (0.326, 0.059),
            (0.360, 0.036),
            (0.749, 0.026),
            (0.769, 0.030),
            (0.786, 0.029),
        ],
        10 if high else 6,
        [STEEL, EDGE, STEEL, shade(STEEL, 1.18), STEEL],
    )
    tube(
        gun,
        "z",
        (0, 0.635, 0),
        [(0.786, 0.019), (0.787, 0.019)],
        8 if high else 6,
        [RUBBER],
    )
    for side in (-1, 1):
        label = "l" if side < 0 else "r"
        belt(part("track_" + label), side * 0.337, high)
        for j, (z, y, r) in enumerate(
            [
                (-0.55, 0.172, 0.132),
                (-0.30, 0.129, 0.096),
                (-0.10, 0.129, 0.096),
                (0.10, 0.129, 0.096),
                (0.30, 0.129, 0.096),
                (0.55, 0.172, 0.132),
            ]
        ):
            wheel = part(f"wheel_{label}_{j}")
            x = side * 0.337
            n = 10 if high else 8
            # Single continuous wheel cross-section. No hidden overlapping
            # hub cylinders. A contrast ring makes rotation visible at close range.
            if high:
                rings = [
                    (-0.075, r * 0.92),
                    (0.060, r),
                    (0.078, r * 0.86),
                    (0.091, r * 0.38),
                ]
                colors = [
                    RUBBER,
                    shade(RUBBER, 1.35),
                    [shade(OLIVE, 1.17 if i % 2 == 0 else 0.8) for i in range(n)],
                ]
            else:
                rings = [(-0.068, r), (0.071, r)]
                colors = [RUBBER]
            tube(wheel, "x", (x, y, z), [(side * a, rr) for a, rr in rings], n, colors)
            if not high:
                # Painted cap with contrasting hub and rim, no extra solid.
                wheel.f.pop()
                wheel.c.pop()
                wheel.v.append((x + side * 0.071, y, z))
                for i in range(n):
                    wheel.f.append((n + i, n + (i + 1) % n, 2 * n))
                    wheel.c.append((RUBBER, RUBBER, EDGE))

    for name, p in parts.items():
        p.finish(scene, name, mat)
    return scene
