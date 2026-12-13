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

    # Hip .55, knee .32, ankle .09, shoulder .75, stature 1.06.
    for s in (-1, 1):
        x = s * 0.074
        leg = "leg_" + str(s) + "_" + PREFIX
        thigh = part(leg + "thigh")
        vertical(
            thigh,
            [
                (0.291, x, 0.004, 0.030, 0.032),
                (0.318, x, 0.004, 0.038, 0.040),
                (0.365, x, -0.007, 0.056, 0.060),
                (0.43, x, -0.012, 0.063, 0.071),
                (0.5, x, -0.006, 0.064, 0.071),
                (0.565, x, 0, 0.058, 0.061),
                (0.588, x, 0, 0.042, 0.049),
            ],
            "pants",
            10,
            lambda j, t, a, b: (
                a * (1 + 0.07 * cos(3 * t + j)),
                b * (1 + 0.08 * sin(3 * t + j)),
                0,
            ),
        )
        shin = part(leg + "shin")
        vertical(
            shin,
            [
                (0.077, x, 0, 0.033, 0.036),
                (0.12, x, -0.003, 0.038, 0.043),
                (0.168, x, -0.009, 0.044, 0.048),
                (0.177, x, -0.009, 0.044, 0.048),
                (0.184, x, -0.009, 0.039, 0.043),
                (0.218, x, -0.015, 0.046, 0.054),
                (0.27, x, -0.008, 0.045, 0.047),
                (0.32, x, 0, 0.050, 0.050),
                (0.345, x, 0, 0.048, 0.048),
                (0.367, x, 0, 0.022, 0.025),
            ],
            [
                "boot",
                "boot",
                "boot",
                "boot",
                "pants",
                "pants",
                "pants",
                "pants",
                "pants",
                "pants",
            ],
            12,
        )
        foot = part(leg + "foot")
        vertical(
            foot,
            [
                (0.002, x, 0.031, 0.045, 0.080),
                (0.013, x, 0.031, 0.049, 0.085),
                (0.034, x, 0.03, 0.048, 0.082),
                (0.053, x, 0.022, 0.045, 0.071),
                (0.076, x, 0.001, 0.038, 0.045),
                (0.103, x, -0.002, 0.026, 0.029),
            ],
            "boot",
            12,
        )
        # No overlapping sole shell.
    body = part(PREFIX + "body")
    # Shaped hips, pinched waist, chest, sloping shoulders and folds.
    vertical(
        body,
        [
            (0.503, 0, -0.006, 0.144, 0.103),
            (0.528, 0, -0.005, 0.145, 0.105),
            (0.565, 0, 0, 0.121, 0.092),
            (0.598, 0, 0.006, 0.117, 0.086),
            (0.65, 0, 0.018, 0.128, 0.097),
            (0.707, 0, 0.025, 0.146, 0.108),
            (0.75, 0, 0.025, 0.155, 0.095),
            (0.777, 0, 0.026, 0.13, 0.084),
            (0.81, 0, 0.027, 0.064, 0.057),
        ],
        "cloth",
        14,
        lambda j, t, a, b: (
            a * (1 + 0.025 * cos(5 * t + j)),
            b * (1 + 0.07 * cos(5 * t + j * 1.3)),
            0.004 * sin(3 * t + j),
        ),
    )
    vertical(
        body,
        [(0.797, 0, 0.03, 0.045, 0.045), (0.877, 0, 0.042, 0.046, 0.047)],
        "skin",
        10,
    )
    # Angular jaw, cheekbones, brow, tapered crown.
    vertical(
        body,
        [
            (0.842, 0, 0.054, 0.032, 0.037),
            (0.858, 0, 0.052, 0.045, 0.047),
            (0.883, 0, 0.044, 0.058, 0.057),
            (0.908, 0, 0.037, 0.063, 0.061),
            (0.93, 0, 0.033, 0.063, 0.061),
            (0.956, 0, 0.026, 0.06, 0.058),
            (0.986, 0, 0.023, 0.043, 0.045),
            (0.998, 0, 0.022, 0.021, 0.022),
        ],
        "skin",
        14,
        lambda j, t, a, b: (
            a,
            b + (0.013 * max(0, sin(t)) ** 10 if j in (2, 3) else 0),
            0,
        ),
    )
    # Helmet skirt drops at temples and nape; front brim shallow and raised.
    vertical(
        body,
        [
            (0.944, 0, 0.026, 0.089, 0.092),
            (0.956, 0, 0.026, 0.092, 0.096),
            (0.97, 0, 0.022, 0.087, 0.088),
            (0.995, 0, 0.019, 0.078, 0.079),
            (1.025, 0, 0.018, 0.061, 0.064),
            (1.048, 0, 0.016, 0.036, 0.039),
            (1.058, 0, 0.016, 0.009, 0.01),
        ],
        "helmet",
        18,
        lambda j, t, a, b: (
            a,
            b,
            (-0.013 + 0.018 * max(0, sin(t)) - 0.008 * max(0, -sin(t))) if j < 2 else 0,
        ),
    )
    vertical(
        body,
        [
            (0.545, 0, -0.115, 0.09, 0.047),
            (0.568, 0, -0.127, 0.108, 0.073),
            (0.62, 0, -0.135, 0.115, 0.078),
            (0.72, 0, -0.136, 0.112, 0.071),
            (0.77, 0, -0.139, 0.09, 0.056),
            (0.787, 0, -0.114, 0.065, 0.037),
        ],
        "pack",
        12,
    )
    vertical(
        body,
        [
            (0.548, 0, 0, 0.129, 0.101),
            (0.568, 0, 0, 0.126, 0.099),
            (0.578, 0, 0.002, 0.123, 0.096),
        ],
        "leather",
        14,
    )
    if detail:
        body.oval((0, 0.908, 0.095), (0.013, 0.025, 0.017), "skin", 8)
        for s in (-1, 1):
            body.oval((s * 0.062, 0.903, 0.029), (0.009, 0.021, 0.013), "skin", 8)
            body.strip(
                [
                    (s * 0.013, 0.927, 0.089),
                    (s * 0.03, 0.93, 0.091),
                    (s * 0.046, 0.926, 0.08),
                ],
                0.003,
                0.004,
                "eye",
            )
            body.strip(
                [
                    (s * 0.081, 0.955, 0.02),
                    (s * 0.064, 0.904, 0.037),
                    (s * 0.04, 0.858, 0.075),
                ],
                0.004,
                0.003,
                "leather",
            )
            body.patch(
                [
                    (s * 0.024, 0.805, 0.081),
                    (s * 0.065, 0.779, 0.104),
                    (s * 0.077, 0.748, 0.110),
                    (s * 0.044, 0.759, 0.120),
                ],
                "clothLight",
                0.018,
            )
            body.strip(
                [
                    (s * 0.09, 0.765, -0.074),
                    (s * 0.09, 0.793, 0.02),
                    (s * 0.095, 0.753, 0.103),
                    (s * 0.088, 0.697, 0.110),
                    (s * 0.085, 0.642, 0.092),
                    (s * 0.086, 0.57, 0.087),
                ],
                0.012,
                0.011,
                "web",
            )
            vertical(
                body,
                [
                    (0.51, s * 0.093, 0.105, 0.028, 0.019),
                    (0.53, s * 0.093, 0.116, 0.036, 0.024),
                    (0.59, s * 0.093, 0.118, 0.036, 0.027),
                    (0.605, s * 0.093, 0.114, 0.03, 0.022),
                ],
                "leather",
                8,
            )
            body.strip(
                [
                    (s * 0.083, 0.606, 0.138),
                    (s * 0.093, 0.59, 0.147),
                    (s * 0.103, 0.579, 0.139),
                ],
                0.016,
                0.004,
                "web",
            )
            body.patch(
                [
                    (s * 0.024, 0.714, 0.128),
                    (s * 0.073, 0.710, 0.116),
                    (s * 0.077, 0.655, 0.105),
                    (s * 0.024, 0.65, 0.116),
                ],
                "cloth",
                0.010,
            )
            body.patch(
                [
                    (s * 0.023, 0.715, 0.131),
                    (s * 0.075, 0.712, 0.12),
                    (s * 0.07, 0.697, 0.121),
                    (s * 0.047, 0.691, 0.131),
                    (s * 0.025, 0.699, 0.13),
                ],
                "clothLight",
                0.012,
            )
        body.strip(
            [(-0.019, 0.872, 0.092), (0, 0.869, 0.101), (0.019, 0.872, 0.092)],
            0.003,
            0.003,
            "lip",
        )
        body.strip(
            [(0, 0.785, 0.089), (0, 0.708, 0.128), (0, 0.632, 0.112), (0, 0.58, 0.103)],
            0.004,
            0.004,
            "clothLight",
        )
        body.oval((0, 0.562, 0.105), (0.021, 0.012, 0.008), "steel", 8)
        for s in (-1, 1):
            body.strip(
                [
                    (s * 0.075, 0.755, -0.16),
                    (s * 0.075, 0.71, -0.192),
                    (s * 0.075, 0.61, -0.202),
                    (s * 0.075, 0.568, -0.177),
                ],
                0.009,
                0.006,
                "web",
            )
        body.oval((0.135, 0.54, -0.055), (0.045, 0.065, 0.035), "web", 10)
        body.oval((-0.12, 0.57, -0.09), (0.038, 0.045, 0.04), "pack", 10)
    if low:
        for s in (-1, 1):
            body.strip(
                [
                    (s * 0.09, 0.76, -0.07),
                    (s * 0.09, 0.79, 0.02),
                    (s * 0.095, 0.75, 0.103),
                    (s * 0.086, 0.57, 0.087),
                ],
                0.013,
                0.009,
                "web",
            )
            vertical(
                body,
                [
                    (0.515, s * 0.093, 0.105, 0.024, 0.016),
                    (0.56, s * 0.093, 0.12, 0.034, 0.025),
                    (0.605, s * 0.093, 0.114, 0.028, 0.022),
                ],
                "leather",
                6,
            )
    right = Vector((0.065, 0.72, 0.12))
    left = Vector((0.065, 0.675, 0.3))
    for s, suffix, elbow, hand in [
        (-1, "L", (-0.12, 0.6, 0.19), left),
        (1, "R", (0.19, 0.61, 0.07), right),
    ]:
        shoulder = (s * 0.125, 0.75, 0.025)
        upper = part(PREFIX + "upper" + suffix)
        segment(
            upper,
            shoulder,
            elbow,
            [
                (-0.10, 0.038, 0.043),
                (0.12, 0.05, 0.052),
                (0.34, 0.055, 0.052),
                (0.64, 0.046, 0.047),
                (0.91, 0.042, 0.044),
                (1.14, 0.039, 0.039),
            ],
            "cloth",
            12,
            lambda j, t, a, b: (
                a * (1 + 0.07 * cos(3 * t + j)),
                b * (1 + 0.06 * sin(4 * t + j)),
                0,
            ),
        )
        lower = part(PREFIX + "lower" + suffix)
        segment(
            lower,
            elbow,
            hand,
            [
                (-0.15, 0.039, 0.039),
                (0.1, 0.043, 0.042),
                (0.35, 0.04, 0.041),
                (0.6, 0.036, 0.035),
                (0.85, 0.03, 0.029),
                (0.94, 0.028, 0.027),
            ],
            "cloth",
            12,
        )
        if detail:
            segment(
                lower,
                elbow,
                hand,
                [(0.81, 0.031, 0.03), (0.9, 0.031, 0.03), (0.94, 0.029, 0.028)],
                "clothLight",
                8,
            )
    prop = part(PREFIX + "prop")
    # Non-functional weapon silhouette; hands attached to grip transform.
    segment(
        prop,
        right,
        left,
        [
            (-0.98, 0.016, 0.034),
            (-0.88, 0.022, 0.037),
            (-0.46, 0.018, 0.024),
            (0, 0.021, 0.022),
            (0.4, 0.02, 0.018),
            (1.15, 0.014, 0.017),
            (1.5, 0.012, 0.014),
        ],
        "wood",
        10,
    )
    segment(
        prop,
        right,
        left,
        [(0.32, 0.014, 0.014), (1.5, 0.011, 0.011), (2.12, 0.009, 0.009)],
        "steel",
        8,
    )
    for s, hand in [(-1, left), (1, right)]:
        prop.oval(
            hand + Vector((s * 0.009, -0.007, 0)), (0.029, 0.023, 0.027), "skin", 10
        )
        if detail:
            prop.oval(
                hand + Vector((s * 0.018, 0.009, 0.006)),
                (0.012, 0.012, 0.017),
                "skin",
                8,
            )
    for n, p in parts.items():
        p.mesh(n + "_blender", coll, mat)
    return scene, coll
