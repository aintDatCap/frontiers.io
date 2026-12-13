"""Second-pass sculpt. Continuous joint surfaces with authored blend weights.

Weight A/B target names are defined in the runtime prototype binding.
All shape coordinates are in the same bind space as the pose solver.
"""


def polish(parts, detail):
    def reset(name):
        parts[name] = Surface()
        return parts[name]

    def boxy(j, t, a, b):
        # Rounded rectangular cross section, not a circular sack.
        return (
            a / max(0.001, abs(cos(t))) ** 0.30,
            b / max(0.001, abs(sin(t))) ** 0.30,
            0,
        )

    for s in (-1, 1):
        x = s * 0.074
        prefix = "leg_" + str(s) + "_" + PREFIX
        pants = reset(prefix + "thigh")
        # A single closed trouser shell, knee rings on both sides of pivot.
        vertical(
            pants,
            [
                (0.168, x, -0.007, 0.034, 0.038),
                (0.186, x, -0.009, 0.039, 0.043),
                (0.235, x, -0.013, 0.044, 0.048),
                (0.278, x, -0.005, 0.046, 0.048),
                (0.302, x, 0.001, 0.047, 0.049),
                (0.32, x, 0.005, 0.047, 0.049),
                (0.339, x, 0.003, 0.048, 0.051),
                (0.366, x, -0.003, 0.053, 0.057),
                (0.43, x, -0.010, 0.061, 0.064),
                (0.50, x, -0.004, 0.063, 0.065),
                (0.55, x, 0, 0.057, 0.058),
                (0.587, x, 0, 0.042, 0.044),
            ],
            "pants",
            12 if detail else 8,
            lambda j, t, a, b: (
                a * (1 + 0.035 * cos(3 * t + j)),
                b * (1 + 0.06 * sin(t * 3 + j * 0.8)),
                0.003 * sin(2 * t + j),
            ),
            weights=[
                (1, 0),
                (1, 0),
                (1, 0),
                (1, 0),
                (0.80, 0),
                (0.5, 0),
                (0.19, 0),
                (0, 0),
                (0, 0),
                (0, 0),
                (0, 0.35),
                (0, 1),
            ],
        )
        boot = reset(prefix + "shin")
        # Continuous upper and vamp, bound to ankle/foot with a graded hinge.
        vertical(
            boot,
            [
                (0.014, x, 0.039, 0.037, 0.078),
                (0.025, x, 0.039, 0.040, 0.080),
                (0.039, x, 0.040, 0.040, 0.078),
                (0.060, x, 0.025, 0.037, 0.064),
                (0.080, x, 0.009, 0.035, 0.050),
                (0.093, x, -0.003, 0.032, 0.039),
                (0.108, x, -0.005, 0.032, 0.037),
                (0.132, x, -0.007, 0.035, 0.040),
                (0.170, x, -0.008, 0.040, 0.045),
                (0.183, x, -0.008, 0.041, 0.044),
                (0.188, x, -0.008, 0.037, 0.041),
            ],
            [
                "boot",
                "boot",
                "bootHighlight",
                "boot",
                "boot",
                "boot",
                "boot",
                "boot",
                "boot",
                "bootHighlight",
                "boot",
            ],
            12 if detail else 8,
            boxy,
            weights=[
                (1, 0),
                (1, 0),
                (1, 0),
                (1, 0),
                (0.86, 0),
                (0.5, 0),
                (0.15, 0),
                (0, 0),
                (0, 0),
                (0, 0),
                (0, 0),
            ],
        )
        sole = reset(prefix + "foot")
        vertical(
            sole,
            [
                (0.001, x, 0.039, 0.038, 0.079),
                (0.006, x, 0.039, 0.041, 0.082),
                (0.014, x, 0.039, 0.041, 0.081),
                (0.019, x, 0.039, 0.038, 0.079),
            ],
            ["sole", "sole", "bootHighlight", "boot"],
            12 if detail else 8,
            boxy,
        )

    body = reset(PREFIX + "body")
    # Coat hem extends around upper thighs; shoulder silhouette drawn to meet sleeve.
    vertical(
        body,
        [
            (0.487, 0, -0.005, 0.128, 0.088),
            (0.505, 0, -0.005, 0.143, 0.102),
            (0.541, 0, -0.002, 0.137, 0.102),
            (0.573, 0, 0.003, 0.121, 0.092),
            (0.610, 0, 0.005, 0.119, 0.086),
            (0.653, 0, 0.011, 0.130, 0.096),
            (0.702, 0, 0.020, 0.144, 0.101),
            (0.741, 0, 0.025, 0.151, 0.093),
            (0.766, 0, 0.025, 0.137, 0.081),
            (0.785, 0, 0.025, 0.108, 0.068),
            (0.809, 0, 0.027, 0.051, 0.049),
        ],
        "cloth",
        16,
        lambda j, t, a, b: (
            a * (1 + 0.022 * cos(4 * t + j)),
            b * (1 + 0.045 * cos(5 * t + j)),
            0.003 * sin(3 * t + j),
        ),
    )
    vertical(
        body,
        [
            (0.796, 0, 0.030, 0.046, 0.044),
            (0.825, 0.001, 0.035, 0.044, 0.042),
            (0.850, 0.002, 0.040, 0.045, 0.044),
        ],
        "skin",
        12,
    )

    # Head: asymmetric cheek / jaw landmarks and an integrated nose bridge.
    def face(j, t, a, b):
        forward = max(0, sin(t))
        nose = ([0, 0, 0.004, 0.012, 0.021, 0.009, 0.002, 0, 0][j]) * forward**22
        return (
            a + 0.0025 * sin(t * 2 + j * 0.4),
            b + nose + 0.002 * cos(t * 3 + j),
            0.002 * sin(t + j * 0.7),
        )

    vertical(
        body,
        [
            (0.829, 0.003, 0.047, 0.028, 0.035),
            (0.843, 0.004, 0.050, 0.042, 0.044),
            (0.868, 0.003, 0.046, 0.053, 0.053),
            (0.892, 0.001, 0.042, 0.056, 0.054),
            (0.910, -0.001, 0.039, 0.059, 0.057),
            (0.929, -0.002, 0.033, 0.061, 0.057),
            (0.949, -0.002, 0.027, 0.060, 0.055),
            (0.978, -0.001, 0.024, 0.044, 0.043),
            (0.994, 0, 0.024, 0.018, 0.019),
        ],
        "skin",
        20 if detail else 12,
        face,
    )

    # Low shell, deliberately shaped skirt with rolled lip and shallow brow.
    def brim(j, t, a, b):
        front = max(0, sin(t))
        back = max(0, -sin(t))
        # Lift the front edge over the eyes, drop the temple and rear skirt.
        h = (0.014 * front - 0.009 * back - 0.010 * abs(cos(t))) * max(0, 1 - j / 5)
        return a * (1 + 0.035 * back), b * (1 + 0.08 * front), h

    vertical(
        body,
        [
            (0.944, 0, 0.020, 0.071, 0.085),
            (0.942, 0, 0.020, 0.083, 0.093),
            (0.948, 0, 0.020, 0.085, 0.095),
            (0.957, 0, 0.018, 0.078, 0.086),
            (0.980, 0, 0.016, 0.072, 0.077),
            (1.004, 0, 0.015, 0.062, 0.066),
            (1.025, 0, 0.014, 0.044, 0.048),
            (1.035, 0, 0.014, 0.025, 0.030),
            (1.039, 0, 0.014, 0.006, 0.007),
        ],
        [
            "rim",
            "rim",
            "helmet",
            "helmet",
            "helmet",
            "helmet",
            "helmet",
            "helmet",
            "helmet",
        ],
        24 if detail else 12,
        brim,
    )
    # Field belt with a flat edged profile.
    vertical(
        body,
        [
            (0.550, 0, 0, 0.133, 0.101),
            (0.554, 0, 0, 0.136, 0.105),
            (0.574, 0, 0.003, 0.129, 0.100),
            (0.578, 0, 0.003, 0.125, 0.097),
        ],
        "leather",
        14,
    )
    # Compact rectangular canvas pack with rounded corners, layered flap and seam.
    vertical(
        body,
        [
            (0.563, 0, -0.107, 0.073, 0.043),
            (0.575, 0, -0.116, 0.092, 0.055),
            (0.595, 0, -0.119, 0.096, 0.060),
            (0.676, 0, -0.120, 0.098, 0.059),
            (0.727, 0, -0.118, 0.096, 0.055),
            (0.743, 0, -0.109, 0.086, 0.047),
        ],
        "pack",
        16 if detail else 10,
        boxy,
    )
    vertical(
        body,
        [
            (0.679, 0, -0.127, 0.092, 0.057),
            (0.690, 0, -0.129, 0.100, 0.061),
            (0.729, 0, -0.125, 0.101, 0.059),
            (0.751, 0, -0.110, 0.093, 0.048),
            (0.758, 0, -0.101, 0.077, 0.033),
        ],
        "packFlap",
        16 if detail else 10,
        boxy,
    )
    for s in (-1, 1):
        # One continuous strap from pack over shoulder down front.
        body.strip(
            [
                (s * 0.067, 0.718, -0.179),
                (s * 0.067, 0.748, -0.124),
                (s * 0.078, 0.770, -0.048),
                (s * 0.088, 0.773, 0.030),
                (s * 0.089, 0.738, 0.100),
                (s * 0.085, 0.663, 0.104),
                (s * 0.080, 0.580, 0.096),
            ],
            0.012,
            0.006,
            "web",
        )
        vertical(
            body,
            [
                (0.520, s * 0.092, 0.094, 0.026, 0.015),
                (0.536, s * 0.092, 0.108, 0.031, 0.023),
                (0.578, s * 0.092, 0.109, 0.032, 0.022),
                (0.596, s * 0.092, 0.105, 0.028, 0.019),
            ],
            "leather",
            8,
            boxy,
        )
        if detail:
            body.patch(
                [
                    (s * 0.071, 0.596, 0.132),
                    (s * 0.111, 0.596, 0.130),
                    (s * 0.109, 0.580, 0.134),
                    (s * 0.090, 0.573, 0.136),
                    (s * 0.072, 0.580, 0.134),
                ],
                "web",
                0.009,
            )
            # Back straps and buckles are flush to pack rather than hovering.
            body.strip(
                [
                    (s * 0.063, 0.730, -0.180),
                    (s * 0.063, 0.688, -0.189),
                    (s * 0.063, 0.625, -0.176),
                    (s * 0.063, 0.589, -0.166),
                ],
                0.010,
                0.005,
                "packDark",
            )
            body.patch(
                [
                    (s * 0.052, 0.661, -0.183),
                    (s * 0.074, 0.661, -0.181),
                    (s * 0.074, 0.640, -0.181),
                    (s * 0.052, 0.640, -0.183),
                ],
                "web",
                -0.006,
            )
            body.patch(
                [
                    (s * 0.024, 0.806, 0.078),
                    (s * 0.060, 0.782, 0.095),
                    (s * 0.076, 0.750, 0.105),
                    (s * 0.043, 0.766, 0.116),
                ],
                "clothLight",
                0.014,
            )
            body.patch(
                [
                    (s * 0.026, 0.715, 0.121),
                    (s * 0.071, 0.712, 0.112),
                    (s * 0.074, 0.655, 0.105),
                    (s * 0.026, 0.650, 0.111),
                ],
                "cloth",
                0.010,
            )
            body.patch(
                [
                    (s * 0.025, 0.716, 0.126),
                    (s * 0.073, 0.712, 0.117),
                    (s * 0.068, 0.699, 0.118),
                    (s * 0.047, 0.693, 0.128),
                    (s * 0.025, 0.700, 0.125),
                ],
                "clothLight",
                0.009,
            )
            # Eye surfaces lie in front of face: asymmetric brows, narrow painted eye slits.
            dy = 0.002 if s < 0 else -0.001
            body.oval((s * 0.059, 0.905 + dy, 0.032), (0.008, 0.018, 0.011), "skin", 8)
            body.patch(
                [
                    (s * 0.015, 0.929 + dy, 0.093),
                    (s * 0.028, 0.932 + dy, 0.092),
                    (s * 0.044, 0.929 + dy, 0.080),
                    (s * 0.030, 0.925 + dy, 0.095),
                ],
                "skinShadow",
                0.003,
            )
            body.patch(
                [
                    (s * 0.016, 0.928 + dy, 0.096),
                    (s * 0.029, 0.932 + dy, 0.094),
                    (s * 0.041, 0.927 + dy, 0.085),
                    (s * 0.028, 0.923 + dy, 0.094),
                ],
                "eyeWhite",
                0.002,
            )
            body.patch(
                [
                    (s * 0.025, 0.931 + dy, 0.096),
                    (s * 0.032, 0.930 + dy, 0.095),
                    (s * 0.032, 0.924 + dy, 0.096),
                    (s * 0.025, 0.924 + dy, 0.098),
                ],
                "eye",
                0.002,
            )
            body.strip(
                [
                    (s * 0.016, 0.936 + dy, 0.092),
                    (s * 0.029, 0.940 + dy, 0.092),
                    (s * 0.045, 0.934 + dy, 0.081),
                ],
                0.0025,
                0.002,
                "eye",
            )
            body.strip(
                [
                    (s * 0.074, 0.950, 0.027),
                    (s * 0.062, 0.903, 0.048),
                    (s * 0.044, 0.861, 0.073),
                ],
                0.003,
                0.0025,
                "leather",
            )
    if detail:
        body.patch(
            [
                (-0.018, 0.872, 0.094),
                (0.001, 0.873, 0.103),
                (0.019, 0.876, 0.094),
                (0.004, 0.869, 0.104),
            ],
            "lip",
            0.003,
        )
        body.patch(
            [
                (-0.010, 0.896, 0.110),
                (0.002, 0.901, 0.119),
                (0.011, 0.895, 0.111),
                (0.002, 0.891, 0.112),
            ],
            "skinShadow",
            0.004,
        )
        body.oval((0.003, 0.559, 0.106), (0.020, 0.010, 0.006), "steel", 8)
        body.oval((0.128, 0.552, -0.049), (0.035, 0.050, 0.029), "web", 10)
        body.strip(
            [(0, 0.780, 0.100), (0, 0.715, 0.127), (0, 0.65, 0.116), (0, 0.58, 0.104)],
            0.003,
            0.003,
            "clothLight",
        )

    right = Vector((0.065, 0.72, 0.12))
    left = Vector((0.065, 0.675, 0.3))
    for s, suffix, e, h in [
        (-1, "L", (-0.12, 0.6, 0.19), left),
        (1, "R", (0.19, 0.61, 0.07), right),
    ]:
        sh = Vector((s * 0.125, 0.75, 0.025))
        el = Vector(e)
        sleeve = reset(PREFIX + "upper" + suffix)
        # One mesh from shoulder to wrist with a continuous elbow cross-section.
        rings = [
            (sh + Vector((-s * 0.047, -0.004, 0)), 0.029, 0.032),
            (sh + Vector((-s * 0.022, -0.010, 0)), 0.044, 0.045),
        ]
        rings += [
            (mix(sh, el, t), w, d)
            for t, w, d in [
                (0.15, 0.051, 0.052),
                (0.38, 0.051, 0.050),
                (0.70, 0.047, 0.045),
                (0.88, 0.043, 0.043),
                (1, 0.043, 0.043),
            ]
        ]
        rings += [
            (mix(el, h, t), w, d)
            for t, w, d in [
                (0.13, 0.043, 0.042),
                (0.30, 0.041, 0.040),
                (0.60, 0.036, 0.034),
                (0.82, 0.030, 0.029),
                (0.97, 0.026, 0.026),
            ]
        ]
        sleeve.add(
            rings,
            "cloth",
            12 if detail else 8,
            lambda j, t, a, b: (
                a * (1 + 0.04 * cos(3 * t + j)),
                b * (1 + 0.045 * sin(3 * t + j)),
                0,
            ),
            weights=[
                (0, 1),
                (0, 0.75),
                (0, 0.22),
                (0, 0),
                (0, 0),
                (0.22, 0),
                (0.5, 0),
                (0.78, 0),
                (1, 0),
                (1, 0),
                (1, 0),
                (1, 0),
            ],
        )
        cuff = reset(PREFIX + "lower" + suffix)
        segment(
            cuff,
            el,
            h,
            [(0.83, 0.031, 0.030), (0.89, 0.031, 0.030), (0.98, 0.027, 0.027)],
            "cloth",
            10 if detail else 6,
        )

    prop = reset(PREFIX + "prop")
    # A purely visual sculpt, with a continuous dark walnut silhouette and steel accents.
    segment(
        prop,
        right,
        left,
        [
            (-0.98, 0.014, 0.030),
            (-0.90, 0.017, 0.033),
            (-0.66, 0.015, 0.025),
            (-0.40, 0.012, 0.016),
            (-0.16, 0.012, 0.013),
            (0.12, 0.015, 0.017),
            (0.50, 0.014, 0.016),
            (1.10, 0.011, 0.013),
            (1.52, 0.009, 0.011),
        ],
        "wood",
        12,
        boxy,
    )
    segment(
        prop,
        right,
        left,
        [
            (0.08, 0.015, 0.014),
            (0.40, 0.015, 0.014),
            (1.55, 0.010, 0.010),
            (2.12, 0.007, 0.007),
        ],
        "steel",
        10,
    )
    # Narrow accent on butt, two restrained hardware color changes.
    segment(
        prop, right, left, [(-0.985, 0.016, 0.030), (-0.955, 0.017, 0.031)], "steel", 8
    )
    if detail:
        # Distinct dark top-plane and restrained period visual cues, not working hardware.
        up = Vector((0, 0.012, 0))
        segment(
            prop,
            right + up,
            left + up,
            [
                (-0.08, 0.010, 0.007),
                (0.05, 0.013, 0.008),
                (0.39, 0.013, 0.008),
                (0.46, 0.010, 0.006),
            ],
            "steel",
            8,
            boxy,
        )
        segment(
            prop, right, left, [(0.46, 0.016, 0.017), (0.51, 0.016, 0.017)], "steel", 8
        )
        segment(
            prop, right, left, [(1.36, 0.012, 0.014), (1.41, 0.012, 0.014)], "steel", 8
        )
    for s, h in [(-1, left), (1, right)]:
        # Rounded palm and thumb overlap stock, cuff covers wrist transition.
        prop.oval(
            h + Vector((s * 0.012, -0.008, 0.001)), (0.024, 0.022, 0.025), "skin", 10
        )
        if detail:
            prop.oval(
                h + Vector((s * 0.011, 0.009, 0.012)), (0.012, 0.012, 0.015), "skin", 8
            )
            prop.strip(
                [
                    h + Vector((s * 0.022, -0.001, -0.012)),
                    h + Vector((s * 0.020, -0.010, 0.006)),
                    h + Vector((s * 0.010, -0.014, 0.016)),
                ],
                0.006,
                0.005,
                "skinShadow",
            )
