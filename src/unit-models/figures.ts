import { SphereGeometry } from 'three';
import { Sculpt, paint as p } from './shapes';
import type { Archetype } from './registry';
import { figureBind, figurePrefix, type FigureRole } from './figure-animation';

type V = [number, number, number];
type Section = [number, number, number, number, number];

const mix = (a: V, b: V, t: number): V => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
];

// Original stylized infantry sculpt. All dimensions are symbolic art units.
// Y-up, +Z forward; no display base. Limbs overlap at the actual joint.
export function figure(
    s: Sculpt,
    id: Archetype,
    x: number,
    z: number,
    n: number,
    role: FigureRole = 'regular',
) {
    const previous = s.defaultPart;
    const at = (a: number, b: number, c: number): V => [x + a, b, z + c];
    const section = (a: V, rx: number, rz: number): Section => [...a, rx, rz];
    const profile = (y: number, a: number, b: number, rx: number, rz: number): Section => [
        y,
        x + a,
        z + b,
        rx,
        rz,
    ];
    const militia = id === 'militia',
        mountain = id === 'mountain',
        para = id === 'paratrooper',
        marine = id === 'marine',
        engineer = id === 'engineer',
        guard = id === 'garrison';
    const uniform = militia ? 0x827565 : marine ? 0x5e7062 : mountain ? 0x777e70 : p.olive;
    const trousers = militia ? 0x706a60 : para ? 0x77735d : 0x626c57;
    const kit = marine ? 0x9b9973 : para ? 0x9c8b65 : 0x8c7956;
    const lean = guard ? 0 : 0.025;
    const bagDepth = mountain ? 0.16 : para ? 0.135 : militia ? 0.07 : 0.105;
    const prefix = figurePrefix(role, x, z, n, lean);

    const legLoft = (sections: Section[], color: number, part: string) => {
        const profile =
            !s.detail && sections.length > 3
                ? [
                      sections[0],
                      sections[Math.floor(sections.length / 2)],
                      sections[sections.length - 1],
                  ]
                : sections;
        s.vertical(profile, color, part);
    };
    // Independent legs retain their previous gait phase and allow the second figure to kneel.
    for (const side of role === 'crew' ? [] : [-1, 1]) {
        const a = side * (mountain ? 0.091 : 0.076);
        const leg = 'leg_' + side * (n % 2 ? -1 : 1) + '_' + prefix;
        legLoft(
            [
                profile(0.295, a, 0, 0.044, 0.043),
                profile(0.32, a, 0, 0.05, 0.049),
                profile(0.41, a, 0, 0.056, 0.058),
                profile(0.55, a, 0, 0.061, 0.065),
                profile(0.58, a, 0, 0.054, 0.058),
            ],
            trousers,
            leg + '_thigh',
        );
        legLoft(
            [
                profile(0.075, a, 0, 0.033, 0.037),
                profile(0.135, a, 0, 0.04, 0.041),
                profile(0.22, a, 0, 0.046, 0.047),
                profile(0.31, a, 0, 0.046, 0.045),
                profile(0.335, a, 0, 0.043, 0.043),
            ],
            trousers,
            leg + '_shin',
        );
        const bootY = mountain ? 0.17 : para ? 0.145 : 0.13;
        legLoft(
            [
                profile(0, a, 0.029, 0.043, 0.075),
                profile(0.019, a, 0.029, 0.047, 0.079),
                profile(0.051, a, 0.026, 0.045, 0.073),
                profile(0.08, a, 0, 0.036, 0.046),
                profile(0.103, a, 0, 0.033, 0.037),
            ],
            p.rubber,
            leg + '_foot',
        );
        legLoft(
            [profile(0.072, a, 0, 0.035, 0.039), profile(bootY, a, 0, 0.041, 0.042)],
            p.rubber,
            leg + '_shin',
        );
    }
    s.defaultPart = prefix + '_body';
    const coatBottom = mountain ? 0.495 : guard ? 0.505 : 0.515;
    s.vertical(
        [
            profile(coatBottom, 0, 0, 0.139, 0.1),
            profile(0.555, 0, 0, 0.115, 0.085),
            profile(0.625, 0, lean * 0.5, 0.112, 0.083),
            profile(0.725, 0, lean, 0.147, 0.098),
            profile(0.779, 0, lean, 0.142, 0.087),
            profile(0.815, 0, lean, 0.07, 0.067),
        ],
        uniform,
    );
    s.vertical(
        [profile(0.804, 0, lean, 0.054, 0.055), profile(0.86, 0, lean + 0.012, 0.05, 0.053)],
        p.skin,
    );

    const headZ = lean + 0.014;
    s.vertical(
        [
            profile(0.842, 0, headZ + 0.018, 0.042, 0.045),
            profile(0.875, 0, headZ + 0.013, 0.064, 0.065),
            profile(0.926, 0, headZ, 0.066, 0.064),
            profile(0.974, 0, headZ - 0.002, 0.063, 0.06),
            profile(0.998, 0, headZ, 0.04, 0.044),
        ],
        p.skin,
    );
    if (s.detail) {
        s.oval(0.029, 0.036, 0.032, p.skin, x, 0.91, z + headZ + 0.066);
        for (const side of [-1, 1]) {
            s.oval(0.022, 0.04, 0.028, p.skin, x + side * 0.071, 0.909, z + headZ);
            s.oval(0.026, 0.011, 0.012, 0x65594d, x + side * 0.032, 0.932, z + headZ + 0.061);
        }
    }

    if (militia || mountain) {
        const cap = mountain ? 0x697362 : 0x77766b;
        s.vertical(
            [
                profile(0.957, 0, headZ, 0.082, 0.08),
                profile(0.982, 0, headZ, 0.089, 0.081),
                profile(1.035, 0, headZ - 0.012, 0.07, 0.065),
                profile(1.047, 0, headZ - 0.012, 0.033, 0.039),
            ],
            cap,
        );
        s.oval(0.143, 0.022, 0.098, cap, x, 0.964, z + headZ + 0.06);
    } else {
        const helmet = para ? 0x656f60 : marine ? 0x546356 : p.steel;
        const rim = para ? 0.082 : 0.092;
        s.vertical(
            [
                profile(0.948, 0, headZ, rim, rim * 1.03),
                profile(0.966, 0, headZ, rim, rim * 1.05),
                profile(0.991, 0, headZ - 0.012, 0.076, 0.076),
                profile(1.042, 0, headZ - 0.012, 0.058, 0.06),
                profile(1.061, 0, headZ - 0.012, 0.026, 0.027),
            ],
            helmet,
        );
    }

    if (s.detail || !militia) {
        s.vertical([profile(0.53, 0, 0, 0.14, 0.106), profile(0.566, 0, 0, 0.139, 0.104)], kit);
    }
    const packY = mountain ? 0.71 : para ? 0.71 : 0.68;
    const packWidth = mountain ? 0.15 : para ? 0.142 : militia ? 0.087 : 0.12;
    s.vertical(
        [
            profile(packY - 0.135, 0, -0.082 - bagDepth * 0.5, packWidth * 0.82, bagDepth * 0.55),
            profile(packY - 0.09, 0, -0.087 - bagDepth * 0.5, packWidth, bagDepth),
            profile(packY + 0.075, 0, -0.083 - bagDepth * 0.5, packWidth, bagDepth),
            profile(packY + 0.14, 0, -0.074 - bagDepth * 0.5, packWidth * 0.72, bagDepth * 0.67),
        ],
        kit,
    );
    if (mountain || guard)
        s.tube(at(-0.15, 0.86, -0.14), at(0.15, 0.86, -0.14), 0.055, 0.055, p.cloth);
    if (para) {
        s.block(0.18, 0.18, 0.065, kit, x, 0.664, z + 0.09, 0.025);
        if (s.detail)
            s.limb(
                [
                    section(at(-0.09, 0.77, 0.09), 0.012, 0.012),
                    section(at(0, 0.71, 0.127), 0.012, 0.012),
                    section(at(0.09, 0.58, 0.1), 0.012, 0.012),
                ],
                p.sand,
            );
    }
    if (engineer) {
        // Shovel-shaped accessory and broad utility satchel against the pack.
        s.tube(at(0.105, 0.49, -0.135), at(0.105, 0.87, -0.135), 0.016, 0.016, p.earth);
        s.block(0.13, 0.135, 0.04, p.steel, x + 0.105, 0.51, z - 0.15, 0.025);
        s.block(0.135, 0.16, 0.12, kit, x - 0.13, 0.56, z - 0.03, 0.025);
    }
    if (marine) s.block(0.21, 0.095, 0.075, kit, x, 0.59, z + 0.09, 0.017);
    if (s.detail) {
        for (const side of [-1, 1]) {
            if (!militia)
                s.limb(
                    [
                        section(at(side * 0.1, 0.79, 0.015), 0.019, 0.011),
                        section(at(side * 0.1, 0.73, 0.098), 0.019, 0.012),
                        section(at(side * 0.09, 0.59, 0.096), 0.018, 0.012),
                    ],
                    kit,
                );
            if (!para && !marine)
                s.block(0.068, 0.082, 0.05, kit, x + side * 0.084, 0.585, z + 0.099, 0.012);
        }
        if (!militia) s.oval(0.09, 0.115, 0.075, p.cloth, x + 0.135, 0.535, z - 0.064);
    }

    // Each arm has two independent, overlapping segments. The grip centers
    // are shared with the animation solver; the carried prop is a separate mesh.
    const leftHand = at(...figureBind(role, -1, lean).hand);
    const rightHand = at(...figureBind(role, 1, lean).hand);
    for (const side of [-1, 1]) {
        const bind = figureBind(role, side, lean);
        const shoulder = at(...bind.shoulder);
        const elbow = at(...bind.elbow);
        const hand = at(...bind.hand);
        const suffix = side < 0 ? 'L' : 'R';
        s.defaultPart = prefix + '_upper' + suffix;
        s.limb(
            [
                section(shoulder, 0.047, 0.05),
                ...(s.detail ? [section(mix(shoulder, elbow, 0.45), 0.051, 0.047)] : []),
                section(mix(shoulder, elbow, 1.08), 0.041, 0.04),
            ],
            uniform,
        );
        // Upper and lower sleeves overlap around the elbow; no extra sphere.
        s.defaultPart = prefix + '_lower' + suffix;
        s.limb(
            [
                section(mix(elbow, hand, -0.07), 0.038, 0.038),
                ...(s.detail ? [section(mix(elbow, hand, 0.48), 0.035, 0.034)] : []),
                section(mix(elbow, hand, 0.88), 0.03, 0.031),
            ],
            uniform,
        );
        s.add(new SphereGeometry(1, 6, 3).scale(0.0305, 0.026, 0.031), p.skin, ...hand);
    }
    s.defaultPart = prefix + '_prop';
    const butt = mix(rightHand, leftHand, -0.55);
    const tip = mix(rightHand, leftHand, role === 'crew' ? 2.85 : 2);
    s.limb(
        [
            section(butt, 0.022, 0.027),
            section(rightHand, 0.023, 0.024),
            section(leftHand, 0.016, 0.016),
        ],
        role === 'crew' ? p.steel : p.earth,
    );
    s.tube(
        mix(rightHand, leftHand, 0.8),
        tip,
        role === 'crew' ? 0.024 : 0.013,
        role === 'crew' ? 0.016 : 0.009,
        p.dark,
    );
    if (role === 'crew') s.block(0.1, 0.07, 0.16, p.steel, x + 0.065, 0.78, z + 0.18, 0.015);
    s.anchor(tip, role === 'crew' ? [0, 0, 1] : [0, -0.25, 1]);
    s.defaultPart = previous;
}
