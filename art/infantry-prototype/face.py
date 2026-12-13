"""Low-poly facial sculpture with projected, deliberately readable features."""


def sculpt_face(body, detail):
    # Ring landmarks include chin, lower lip, upper lip, nose tip, eye line,
    # brow and crown. The nose and eye socket are part of the head surface.
    face_start = len(body.faces)

    def planes(j, t, a, b):
        forward = max(0, sin(t))
        nose = [0, 0, 0.002, 0.006, 0.022, 0.014, 0.006, 0.002, 0, 0][j]
        sockets = 0.008 if j == 6 else 0.003 if j == 5 else 0
        # Broader bridge, recessed eye plane, cheek ridge; not a separate cone.
        return (a, b + nose * forward**12 - sockets * forward * (abs(cos(t)) ** 0.8), 0)

    vertical(
        body,
        [
            (0.828, 0.002, 0.041, 0.030, 0.035),
            (0.843, 0.002, 0.043, 0.043, 0.043),
            (0.861, 0.001, 0.038, 0.053, 0.051),
            (0.875, 0, 0.035, 0.057, 0.055),
            (0.893, 0, 0.034, 0.060, 0.057),
            (0.908, 0, 0.030, 0.062, 0.056),
            (0.923, 0, 0.027, 0.063, 0.056),
            (0.937, 0, 0.024, 0.062, 0.056),
            (0.957, 0, 0.021, 0.057, 0.053),
            (0.989, 0, 0.020, 0.023, 0.024),
        ],
        "skin",
        20 if detail else 12,
        planes,
        preserve_n=True,
    )

    # Project actual feature vertices onto triangulated head surface, then
    # offset a fraction of a millimeter in miniature space to avoid z-fighting.
    # This makes the eyes and mouth visible independent of lighting/pose.
    triangles = []
    for face in body.faces[face_start:]:
        if len(face) != 4:
            continue
        p = [body.verts[i] for i in face]
        triangles.extend([(p[0], p[1], p[2]), (p[0], p[2], p[3])])

    def front_z(x, y):
        zs = []
        for a, b, c in triangles:
            x1, z1, y1 = a
            x2, z2, y2 = b
            x3, z3, y3 = c
            den = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3)
            if abs(den) < 1e-10:
                continue
            u = ((y2 - y3) * (x - x3) + (x3 - x2) * (y - y3)) / den
            v = ((y3 - y1) * (x - x3) + (x1 - x3) * (y - y3)) / den
            w = 1 - u - v
            if min(u, v, w) >= -1e-6:
                zs.append(-(u * z1 + v * z2 + w * z3))
        if not zs:
            raise ValueError(f"Facial landmark outside head: {x}, {y}")
        return max(zs)

    def feature(points, color, lift=0.003, center=None):
        # Closed shallow relief; rear vertices are embedded in the head.
        if (
            sum(
                x * y2 - x2 * y
                for (x, y), (x2, y2) in zip(points, points[1:] + points[:1])
            )
            < 0
        ):
            points = list(reversed(points))
        if center is None:
            center = (
                sum(x for x, y in points) / len(points),
                sum(y for x, y in points) / len(points),
            )
        base = len(body.verts)
        n = len(points)
        for x, y in [center] + points:
            body.verts.append(world((x, y, front_z(x, y) + lift)))
            body.colors.append(rgb(PALETTE[color]))
            body.weights.append((0, 0))
        back = len(body.verts)
        for x, y in points:
            body.verts.append(world((x, y, front_z(x, y) - 0.006)))
            body.colors.append(rgb(PALETTE[color]))
            body.weights.append((0, 0))
        body.faces.append(tuple(reversed(range(back, back + n))))
        for i in range(n):
            j = (i + 1) % n
            body.faces.extend(
                [
                    (base, base + 1 + i, base + 1 + j),
                    (base + 1 + j, base + 1 + i, back + i, back + j),
                ]
            )

    for s in (-1, 1):
        cx = s * 0.027
        cy = 0.920 + (0.001 if s < 0 else 0)
        # Almond-shaped eye aperture, restrained tan sclera and dark iris;
        # deliberately large enough to read as eyes rather than shading.
        feature(
            [
                (cx - 0.012, cy),
                (cx - 0.006, cy + 0.005),
                (cx + 0.005, cy + 0.005),
                (cx + 0.012, cy),
                (cx + 0.005, cy - 0.004),
                (cx - 0.006, cy - 0.004),
            ],
            "eyeWhite",
            0.0040,
        )
        feature(
            [
                (cx - 0.0048, cy),
                (cx - 0.0028, cy - 0.0035),
                (cx + 0.0028, cy - 0.0035),
                (cx + 0.0048, cy),
                (cx + 0.0028, cy + 0.0035),
                (cx - 0.0028, cy + 0.0035),
            ],
            "eye",
            0.0062,
        )
        feature(
            [
                (cx - 0.013, cy + 0.006),
                (cx - 0.005, cy + 0.009),
                (cx + 0.008, cy + 0.008),
                (cx + 0.013, cy + 0.005),
                (cx + 0.005, cy + 0.005),
                (cx - 0.007, cy + 0.006),
            ],
            "eye",
            0.0038,
        )
    feature(
        [
            (-0.015, 0.868),
            (-0.005, 0.870),
            (0.002, 0.869),
            (0.012, 0.870),
            (0.016, 0.867),
            (0.005, 0.864),
            (-0.006, 0.864),
        ],
        "lip",
        0.0046,
    )
    feature(
        [(-0.010, 0.889), (0, 0.887), (0.010, 0.889), (0.004, 0.891), (-0.004, 0.891)],
        "skinShadow",
        0.0035,
    )
