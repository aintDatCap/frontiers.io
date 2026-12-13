"""Editable painted ring surfaces for Blender; runtime coordinates Y-up."""

import bpy
import bmesh
from math import cos, sin, pi
from mathutils import Vector

QUALITY = "detailed"
PREFIX = "fig_regular_0_0_0_25_"
PALETTE = {
    "cloth": "737b64",
    "pants": "626a54",
    "clothLight": "848975",
    "helmet": "555e57",
    "rim": "3e4842",
    "packFlap": "9a8865",
    "packDark": "675a43",
    "bootHighlight": "49463d",
    "eyeWhite": "b3a28a",
    "skin": "c1a083",
    "skinShadow": "9a735b",
    "leather": "4c4031",
    "web": "a08e69",
    "pack": "817552",
    "boot": "383b36",
    "sole": "292d2a",
    "wood": "805c42",
    "steel": "42494a",
    "eye": "51453b",
    "lip": "896851",
}


def rgb(hexcode):
    c = [int(hexcode[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def world(v):
    x, y, z = v
    return (x, -z, y)


def mix(a, b, t):
    return Vector(a).lerp(Vector(b), t)


class Surface:
    def __init__(self):
        self.verts = []
        self.faces = []
        self.colors = []
        self.weights = []

    def add(
        self,
        rings,
        color,
        n=10,
        sculpt=None,
        weights=None,
        fixed_axis=None,
        paint=None,
        preserve_n=False,
    ):
        if QUALITY == "lod1" and not preserve_n:
            n = min(n, 12 if paint else 8 if color in ("helmet", "skin") else 6)
            if len(rings) > 3 and weights is None and sculpt is None:
                if isinstance(color, list):
                    indices = sorted(set((0, 2, 3, 4, len(rings) - 2, len(rings) - 1)))
                    color = [color[i] for i in indices]
                elif color == "helmet":
                    indices = sorted(set((0, 1, 2, len(rings) - 3, len(rings) - 1)))
                elif color == "skin":
                    indices = sorted(set((0, 2, len(rings) - 3, len(rings) - 1)))
                elif len(rings) > 5:
                    indices = [0, len(rings) // 3, 2 * len(rings) // 3, len(rings) - 1]
                else:
                    indices = [0, len(rings) // 2, len(rings) - 1]
                rings = [rings[i] for i in indices]
        centers = [Vector(r[0]) for r in rings]
        start = len(self.verts)
        for j, (center, rx, rz) in enumerate(rings):
            center = Vector(center)
            axis = (
                centers[min(j + 1, len(rings) - 1)] - centers[max(0, j - 1)]
            ).normalized()
            if fixed_axis is not None:
                axis = Vector(fixed_axis)
            u = Vector((1, 0, 0))
            if abs(axis.dot(u)) > 0.92:
                u = Vector((0, 0, 1))
            u = (u - axis * axis.dot(u)).normalized()
            w = u.cross(axis).normalized()
            for k in range(n):
                t = 2 * pi * k / n
                a, b, h = cos(t) * rx, sin(t) * rz, 0
                if sculpt:
                    a, b, h = sculpt(j, t, a, b)
                p = center + u * a + w * b + axis * h
                self.verts.append(world(p))
                self.weights.append(weights[j] if weights else (0.0, 0.0))
                shade = 1 + 0.09 * sin(t) - 0.05 * cos(t) + 0.035 * sin(j * 1.7 + t * 2)
                base = rgb(PALETTE[color[j] if isinstance(color, list) else color])
                if paint:
                    tint, amount = paint(j, t)
                    base = tuple(
                        a * (1 - amount) + b * amount
                        for a, b in zip(base, rgb(PALETTE[tint]))
                    )
                self.colors.append(tuple(min(1, v * shade) for v in base))
        for j in range(len(rings) - 1):
            for k in range(n):
                a = start + j * n + k
                b = start + j * n + (k + 1) % n
                self.faces.append((a, b, b + n, a + n))
        self.faces.extend(
            [
                tuple(start + i for i in reversed(range(n))),
                tuple(start + (len(rings) - 1) * n + i for i in range(n)),
            ]
        )

    def oval(self, center, radii, color, n=10):
        x, y, z = center
        rx, ry, rz = radii
        self.add(
            [
                ((x, y + ry * t, z), rx * f, rz * f)
                for t, f in [
                    (-0.98, 0.15),
                    (-0.7, 0.71),
                    (0, 1),
                    (0.7, 0.71),
                    (0.98, 0.15),
                ]
            ],
            color,
            n,
        )

    def strip(self, points, width, thickness, color):
        self.add([(p, width, thickness) for p in points], color, 6)

    def patch(self, points, color, thickness=0.008):
        start = len(self.verts)
        n = len(points)
        for offset in (-thickness, 0):
            for x, y, z in points:
                self.verts.append(world((x, y, z + offset)))
                self.weights.append((0.0, 0.0))
                self.colors.append(rgb(PALETTE[color]))
        self.faces += [
            tuple(start + i for i in reversed(range(n))),
            tuple(start + n + i for i in range(n)),
        ]
        for i in range(n):
            j = (i + 1) % n
            self.faces.append((start + i, start + j, start + n + j, start + n + i))

    def mesh(self, name, collection, material):
        m = bpy.data.meshes.new(name)
        m.from_pydata(self.verts, [], self.faces)
        m.update()
        attr = m.color_attributes.new(name="Paint", type="FLOAT_COLOR", domain="POINT")
        for d, c in zip(attr.data, self.colors):
            d.color = (*c, 1)
        m.color_attributes.active_color = attr
        for index, attr_name in enumerate(("_blend_a", "_blend_b")):
            attribute = m.attributes.new(name=attr_name, type="FLOAT", domain="POINT")
            for item, weight in zip(attribute.data, self.weights):
                item.value = weight[index]
        bm = bmesh.new()
        bm.from_mesh(m)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        # Open sleeves have no enclosed volume: recalculation alone may pick
        # the inward orientation. Compare radial normals on the forearm.
        if hasattr(self, "outward_ring"):
            start, n = self.outward_ring
            bm.verts.ensure_lookup_table()
            center = sum(
                (bm.verts[i].co for i in range(start, start + 2 * n)), Vector()
            ) / (2 * n)
            bm.normal_update()
            score = sum(
                f.normal.dot(f.calc_center_median() - center)
                for f in bm.faces
                if all(start <= v.index < start + 2 * n for v in f.verts)
            )
            if score < 0:
                bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
        bm.to_mesh(m)
        bm.free()
        for p in m.polygons:
            p.use_smooth = len(p.vertices) == 4
        ob = bpy.data.objects.new(name, m)
        collection.objects.link(ob)
        m.materials.append(material)
        return ob


def vertical(
    surface, rows, color, n=10, sculpt=None, weights=None, paint=None, preserve_n=False
):
    surface.add(
        [((x, y, z), rx, rz) for y, x, z, rx, rz in rows],
        color,
        n,
        sculpt=sculpt,
        weights=weights,
        fixed_axis=(0, 1, 0),
        paint=paint,
        preserve_n=preserve_n,
    )


def segment(surface, a, b, rows, color, n=10, sculpt=None):
    surface.add([(mix(a, b, t), rx, rz) for t, rx, rz in rows], color, n, sculpt=sculpt)
