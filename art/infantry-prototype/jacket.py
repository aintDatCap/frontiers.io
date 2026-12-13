"""Continuous jacket armholes with a split only for the existing runtime palette.

Each open sleeve starts on the actual torso boundary, not inside or over
a closed torso. The shared boundary uses identical positions, paint, normals
and 100% torso influence. The rest of the sleeve blends to the arm solver.
"""


def torso_point(p):
    x, nz, y = p
    return (x, nz + 0.021 * max(0, min(1, (y - 0.55) / 0.20)), y)


def cut_armholes(body, n, bottom=5, top=9):
    """Cut two rectangular patches in the ring grid, return oriented loops."""
    half = 2 if n == 16 else 1
    remove = set()
    loops = {}
    for side in (-1, 1):
        center = 0 if side > 0 else n // 2
        lo, hi = center - half, center + half
        index = lambda row, k: row * n + k % n
        for row in range(bottom, top):
            for k in range(lo, hi):
                remove.add(row * n + k % n)
        loop = (
            [index(bottom, k) for k in range(lo, hi + 1)]
            + [index(row, hi) for row in range(bottom + 1, top + 1)]
            + [index(top, k) for k in range(hi - 1, lo - 1, -1)]
            + [index(row, lo) for row in range(top - 1, bottom, -1)]
        )
        loops[side] = loop
    body.faces = [face for i, face in enumerate(body.faces) if i not in remove]
    return loops


def attach_sleeve(body, sleeve, loop, shoulder, elbow, hand):
    n = len(loop)
    # First free ring below the shoulder; the armhole itself replaces the old
    # cap and deltoid bulb. A short eased loft preserves the cloth silhouette.
    side = 1 if shoulder.x > 0 else -1
    # Sleeve leaves the chest *outward* first, then turns down/forward
    # toward the elbow. Transport the cross-section frame around that bend.
    # This avoids a reversed left armhole when the forearm reaches inward.
    rings = [
        (
            mix(shoulder, elbow, 0.20) + Vector((side * 0.027, 0.008, -0.005)),
            0.050,
            0.048,
        ),
        (mix(shoulder, elbow, 0.43) + Vector((side * 0.010, 0, 0)), 0.049, 0.047),
        (mix(shoulder, elbow, 0.73), 0.045, 0.044),
        (mix(shoulder, elbow, 0.90), 0.043, 0.043),
        (elbow, 0.043, 0.043),
    ] + [
        (mix(elbow, hand, t), w, d)
        for t, w, d in [
            (0.13, 0.043, 0.042),
            (0.30, 0.041, 0.040),
            (0.60, 0.036, 0.034),
            (0.82, 0.030, 0.029),
            (0.97, 0.026, 0.026),
        ]
    ]
    weights = [
        (0, 0.52),
        (0, 0.19),
        (0, 0),
        (0.28, 0),
        (0.5, 0),
        (0.78, 0),
        (1, 0),
        (1, 0),
        (1, 0),
        (1, 0),
    ]
    previous_axis = Vector((side * 0.85, -0.30, 0.35)).normalized()
    u = Vector((0, 0, 1))
    u = (u - previous_axis * u.dot(previous_axis)).normalized()
    for j, (center, rx, rz) in enumerate(rings):
        if j == 0:
            axis = previous_axis
        else:
            axis = (rings[min(j + 1, len(rings) - 1)][0] - rings[j - 1][0]).normalized()
            u = previous_axis.rotation_difference(axis) @ u
            u = (u - axis * u.dot(axis)).normalized()
        w = u.cross(axis).normalized()
        for k in range(n):
            angle = 2 * pi * k / n
            p = center + u * (rx * cos(angle)) + w * (rz * sin(angle))
            sleeve.verts.append(world(p))
            shade = 1 + 0.09 * sin(angle) - 0.05 * cos(angle)
            sleeve.colors.append(
                tuple(min(1, v * shade) for v in rgb(PALETTE["cloth"]))
            )
            sleeve.weights.append(weights[j])
        previous_axis = axis
    for j in range(len(rings) - 1):
        for k in range(n):
            a = j * n + k
            b = j * n + (k + 1) % n
            sleeve.faces.append((a, b, b + n, a + n))
    sleeve.faces.extend(
        [tuple(reversed(range(n))), tuple((len(rings) - 1) * n + k for k in range(n))]
    )
    first = [Vector(p) for p in sleeve.verts[:n]]
    # Preserve the orientation of the hole boundary: never reverse a loop
    # just to minimize distance. Cyclic shifts alone keep a manifold shell.
    choices = [[loop[(offset + k) % n] for k in range(n)] for offset in range(n)]
    ordered = min(
        choices,
        key=lambda ids: sum(
            (Vector(torso_point(body.verts[i])) - first[k]).length_squared
            for k, i in enumerate(ids)
        ),
    )
    root = [Vector(torso_point(body.verts[i])) for i in ordered]
    # Remove the proximal cap. Bridge two transition loops from the actual
    # armhole to the first free arm ring. Never insert an overlapping shell.
    del sleeve.faces[-2]
    base = len(sleeve.verts)
    for k, i in enumerate(ordered):
        sleeve.verts.append(tuple(root[k]))
        sleeve.colors.append(body.colors[i])
        sleeve.weights.append((0, 1))
    middle = len(sleeve.verts)
    for k, i in enumerate(ordered):
        p = root[k].lerp(first[k], 0.48)
        # Fill the top of the deltoid rather than drawing a straight slope.
        height = max(0, min(1, (root[k].z - 0.728) / 0.057))
        side = 1 if shoulder.x > 0 else -1
        p.x += side * 0.006 * height
        p.z += 0.004 * height
        sleeve.verts.append(tuple(p))
        sleeve.colors.append(
            tuple(0.55 * a + 0.45 * b for a, b in zip(body.colors[i], sleeve.colors[k]))
        )
        sleeve.weights.append((0, 0.82))
    for k in range(n):
        j = (k + 1) % n
        sleeve.faces.extend(
            [
                (base + k, base + j, middle + j, middle + k),
                (middle + k, middle + j, j, k),
            ]
        )
    sleeve.seam = [(i, base + k) for k, i in enumerate(ordered)]
    sleeve.outward_ring = (7 * n, n)


def smooth_jacket_seams(parts, objects):
    """Share bind normals on the exact duplicated boundary across mesh nodes."""
    body = objects[PREFIX + "body"].data
    normals = [v.normal.copy() for v in body.vertices]
    for suffix in ("L", "R"):
        name = PREFIX + "upper" + suffix
        mesh = objects[name].data
        arm_normals = [v.normal.copy() for v in mesh.vertices]
        for a, b in parts[name].seam:
            assert (body.vertices[a].co - mesh.vertices[b].co).length < 1e-6
            normal = (normals[a] + arm_normals[b]).normalized()
            normals[a] = normal
            arm_normals[b] = normal
        mesh.normals_split_custom_set_from_vertices(arm_normals)
    body.normals_split_custom_set_from_vertices(normals)


def relax_jacket(parts):
    """Taubin-style relaxation across the *shared* armhole topology.

    Relax the first two free rings and the seam, preserving the chest/neck,
    waist, arm lengths, cuffs and the rest of the garment. Both seam copies
    are updated from one vertex, so no numerical crack can be introduced.
    """
    body = parts[PREFIX + "body"]
    for suffix in ("L", "R"):
        sleeve = parts[PREFIX + "upper" + suffix]
        n = len(sleeve.seam)
        root = dict((b, a) for a, b in sleeve.seam)
        offset = len(body.verts)

        def arm_id(i):
            return root.get(i, offset + i)

        positions = [Vector(v) for v in body.verts + sleeve.verts]
        adjacency = {}

        def connect(face):
            for a, b in zip(face, face[1:] + face[:1]):
                adjacency.setdefault(a, set()).add(b)
                adjacency.setdefault(b, set()).add(a)

        for f in body.faces:
            connect(f)
        for f in sleeve.faces:
            connect(tuple(arm_id(i) for i in f))
        influence = {a: 0.45 for a, b in sleeve.seam}
        # Free ring 0/1 and the bridge middle ring. Proximal region only.
        influence.update({offset + i: 0.65 if i < n else 0.25 for i in range(2 * n)})
        influence.update({offset + i: 0.90 for i in range(11 * n, 12 * n)})
        for _ in range(4):
            for step in (0.42, -0.33):
                updates = {}
                for i, w in influence.items():
                    neighbors = adjacency.get(i, ())
                    if not neighbors:
                        continue
                    avg = sum((positions[j] for j in neighbors), Vector()) / len(
                        neighbors
                    )
                    updates[i] = positions[i].lerp(avg, step * w)
                for i, v in updates.items():
                    positions[i] = v
        for a, b in sleeve.seam:
            body.verts[a] = tuple(positions[a])
            sleeve.verts[b] = tuple(positions[a])
        for i in range(len(sleeve.verts)):
            if i not in root:
                sleeve.verts[i] = tuple(positions[offset + i])


def fit_harness(body, faces, side, detail):
    """Project a closed canvas ribbon against the actual coat and pack."""
    from mathutils.bvhtree import BVHTree

    tree = BVHTree.FromPolygons([Vector(v) for v in body.verts], faces)
    rows = []
    for deg in range(10, 181, 5 if detail else 10):
        t = deg * pi / 180
        rows.append((0.059, 0.676, Vector((0, cos(t), sin(t)))))
    lower = (
        (
            (0.062, 0.665),
            (0.064, 0.65),
            (0.065, 0.64),
            (0.069, 0.62),
            (0.073, 0.60),
            (0.080, 0.562),
        )
        if detail
        else ((0.065, 0.64), (0.073, 0.60), (0.080, 0.562))
    )
    for x, y in lower:
        rows.append((x, y, Vector((0, -1, 0))))
    start = len(body.verts)
    for x, y, radial in rows:
        hits = []
        for edge in (-1, 1):
            center = Vector((side * x + edge * 0.010, -0.02, y))
            hit, _, _, _ = tree.ray_cast(center + radial * 0.5, -radial, 1)
            if hit is None:
                raise RuntimeError("Harness projection missed garment")
            hits.append(hit)
        for hit, offset in (
            (hits[0], 0.003),
            (hits[1], 0.003),
            (hits[1], 0.010),
            (hits[0], 0.010),
        ):
            body.verts.append(tuple(hit + radial * offset))
            body.weights.append((0, 0))
            body.colors.append(rgb(PALETTE["web"]))
    for j in range(len(rows) - 1):
        for k in range(4):
            a = start + j * 4 + k
            b = start + j * 4 + (k + 1) % 4
            body.faces.append((a, b, b + 4, a + 4))
    body.faces.extend(
        (
            tuple(start + k for k in reversed(range(4))),
            tuple(start + (len(rows) - 1) * 4 + k for k in range(4)),
        )
    )
