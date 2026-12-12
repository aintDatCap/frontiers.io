import { Sculpt, paint as p } from './shapes';
import type { Archetype } from './registry';

type V = [number, number, number];
type Section = [number, number, number, number, number];

const mix = (a: V, b: V, t: number): V => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
];

// Original stylized infantry sculpt. All dimensions are symbolic art units.
// Y-up, +Z forward; no display base. Limbs overlap at the actual joint.
export function figure(s: Sculpt, id: Archetype, x: number, z: number, n: number) {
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

    for (const side of [-1, 1]) {
        const a = side * (mountain ? 0.104 : 0.087);
        const stride = guard ? 0 : side * (n % 2 ? -0.07 : 0.075);
        const kneeZ = stride * 0.58 + (mountain ? 0.023 : 0.012);
        const part = 'leg_' + n + '_' + side;
        const bootY = mountain ? 0.18 : para ? 0.155 : 0.14;
        // Flat sole, shaped toe and narrow heel/ankle, all in one continuous loft.
        s.vertical(
            [
                profile(0, a, stride + 0.035, 0.061, 0.104),
                profile(0.026, a, stride + 0.035, 0.065, 0.108),
                profile(0.065, a, stride + 0.025, 0.064, 0.096),
                profile(0.104, a, stride - 0.018, 0.05, 0.056),
                profile(bootY, a, stride - 0.02, 0.048, 0.052),
            ],
            p.rubber,
            part,
        );
        s.vertical(
            [
                profile(bootY - 0.025, a, stride - 0.02, 0.048, 0.051),
                profile(0.205, a, stride * 0.78, para ? 0.067 : 0.055, 0.058),
                profile(0.29, a, kneeZ, 0.058, 0.063),
                profile(0.41, side * 0.084, stride * 0.2, 0.071, 0.077),
                profile(0.53, side * 0.079, 0, 0.079, 0.085),
            ],
            trousers,
            part,
        );
        if (s.detail && mountain)
            s.vertical(
                [
                    profile(0.15, a, stride - 0.01, 0.054, 0.057),
                    profile(0.205, a, stride * 0.78, 0.057, 0.06),
                ],
                p.cloth,
                part,
            );
    }
    const coatBottom = mountain ? 0.445 : guard ? 0.455 : 0.48;
    s.vertical(
        [
            profile(coatBottom, 0, 0, 0.139, 0.1),
            profile(0.535, 0, 0, 0.129, 0.098),
            profile(0.61, 0, lean * 0.5, 0.122, 0.093),
            profile(0.725, 0, lean, 0.16, 0.107),
            profile(0.779, 0, lean, 0.155, 0.094),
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
            profile(0.926, 0, headZ, 0.076, 0.071),
            profile(0.974, 0, headZ - 0.002, 0.07, 0.066),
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
        const rim = para ? 0.092 : 0.106;
        s.vertical(
            [
                profile(0.948, 0, headZ, rim, rim * 1.03),
                profile(0.966, 0, headZ, rim, rim * 1.05),
                profile(0.991, 0, headZ - 0.012, 0.085, 0.085),
                profile(1.042, 0, headZ - 0.012, 0.064, 0.067),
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

    const low = engineer || militia || (id === 'infantry' && n % 2 !== 0);
    const leftHand = guard ? at(0.1, 0.62, 0.16) : at(-0.095, low ? 0.54 : 0.61, 0.178);
    const rightHand = guard ? at(0.145, 0.76, 0.145) : at(0.085, low ? 0.59 : 0.71, 0.188);
    for (const side of [-1, 1]) {
        const hand = side < 0 ? leftHand : rightHand;
        const elbow = at(side * 0.198, side < 0 ? 0.585 : 0.63, 0.055);
        const shoulder = at(side * 0.133, 0.753, lean);
        const wrist = mix(elbow, hand, 0.88);
        const forearm = mix(elbow, wrist, 0.48);
        s.limb(
            [
                section(shoulder, 0.058, 0.067),
                section(mix(shoulder, elbow, 0.44), 0.063, 0.058),
                section(elbow, 0.052, 0.05),
                section(forearm, 0.046, 0.043),
                section(marine ? mix(elbow, wrist, 0.57) : wrist, 0.037, 0.036),
            ],
            uniform,
        );
        if (marine) s.tube(mix(elbow, wrist, 0.53), wrist, 0.038, 0.034, p.skin);
        s.oval(0.077, 0.064, 0.075, p.skin, ...hand);
    }
    // A single continuous, non-functional carried silhouette passes through both hands.
    const butt = mix(leftHand, rightHand, -0.76);
    const middle = mix(leftHand, rightHand, 1.23);
    const tip = mix(leftHand, rightHand, 2.0);
    s.limb(
        [
            section(butt, 0.027, 0.032),
            section(mix(leftHand, rightHand, -0.27), 0.032, 0.028),
            section(leftHand, 0.022, 0.022),
            section(middle, 0.016, 0.017),
        ],
        p.earth,
    );
    s.tube(mix(leftHand, rightHand, 0.92), tip, 0.018, 0.012, p.dark);
}
