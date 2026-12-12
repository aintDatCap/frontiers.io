import * as T from 'three';
import { Sculpt, paint as p } from './shapes';
import type { Archetype, TankPreset } from './registry';
import { figure } from './figures';
type XY = [number, number];
const darkOlive = 0x535e4f;
const rim = 0x747970;

// Rounded continuous rubber tire, shared by trucks and towed equipment.
// Radius and width are symbolic proportions, not engineering dimensions.
function wheel(
    s: Sculpt,
    x: number,
    y: number,
    z: number,
    radius: number,
    width: number,
    side: number,
) {
    const previous = s.defaultPart;
    s.defaultPart = z > 0.1 ? 'wheel_front' : z < -0.1 ? 'wheel_rear' : 'wheel_axle';
    const a = width / 2;
    const profile = [
        [0, -a],
        [radius * 0.77, -a],
        [radius * 0.94, -a * 0.82],
        [radius, -a * 0.48],
        [radius, a * 0.48],
        [radius * 0.94, a * 0.82],
        [radius * 0.77, a],
        [0, a],
    ].map(([r, v]) => new T.Vector2(r, v));
    const geometry = s.detail
        ? new T.LatheGeometry(profile, 12)
        : new T.CylinderGeometry(radius, radius, width, 10);
    s.add(geometry, p.rubber, x, y, z, 0, 0, Math.PI / 2);
    const outer = x + side * a;
    s.tube(
        [outer - side * 0.009, y, z],
        [outer + side * 0.007, y, z],
        radius * 0.62,
        radius * 0.56,
        rim,
    );
    if (s.detail)
        s.tube(
            [outer + side * 0.005, y, z],
            [outer + side * 0.018, y, z],
            radius * 0.22,
            radius * 0.18,
            darkOlive,
        );
    if (s.detail) {
        for (let k = 0; k < 3; k++) {
            const a = (k * Math.PI * 2) / 3;
            s.oval(
                radius * 0.1,
                radius * 0.14,
                radius * 0.14,
                darkOlive,
                outer + side * 0.014,
                y + Math.cos(a) * radius * 0.43,
                z + Math.sin(a) * radius * 0.43,
            );
        }
    }
    s.defaultPart = previous;
}

function capsulePath(radius: number, halfStraight: number, segments: number, cy: number) {
    const points: T.Vector2[] = [];
    // Local XY is (-world Z, world Y); extrude through the axle direction.
    for (const end of [1, -1]) {
        const center = end * halfStraight;
        const start = end === 1 ? 0 : Math.PI;
        for (let i = 0; i <= segments; i++) {
            const a = start + (i * Math.PI) / segments;
            points.push(new T.Vector2(-(center + Math.sin(a) * radius), cy + Math.cos(a) * radius));
        }
    }
    return points;
}

// An actual closed belt around an empty interior. End sprockets and road wheels
// sit within the annulus, instead of discs pasted onto a solid rectangular block.
function track(
    s: Sculpt,
    x: number,
    z: number,
    length: number,
    width: number,
    radius: number,
    side: number,
    wheels: number,
) {
    const halfStraight = length / 2 - radius,
        cy = radius;
    const segments = s.detail ? 8 : 4;
    const outside = capsulePath(radius, halfStraight, segments, cy);
    const inside = capsulePath(radius * 0.77, halfStraight, segments, cy);
    const path = new T.Shape(outside);
    path.holes.push(new T.Path(inside.reverse()));
    const geometry = new T.ExtrudeGeometry(path, {
        depth: width,
        bevelEnabled: false,
        curveSegments: 1,
    });
    geometry.rotateY(Math.PI / 2);
    s.add(geometry, p.rubber, x - width / 2, 0, z);
    const endR = radius * 0.76;
    for (const end of [-1, 1]) {
        const zz = z + end * halfStraight;
        const part = end === 1 ? 'wheel_track_front' : 'wheel_track_rear';
        s.tube([x - width * 0.47, cy, zz], [x + width * 0.47, cy, zz], endR, endR, rim, part);
        if (s.detail)
            s.tube(
                [x + side * width * 0.44, cy, zz],
                [x + side * width * 0.51, cy, zz],
                endR * 0.48,
                endR * 0.43,
                darkOlive,
                part,
            );
    }
    const count = s.detail ? wheels : Math.max(2, Math.floor(wheels * 0.6));
    const spacing = (2 * halfStraight) / (count + 1);
    const rr = Math.min(radius * 0.65, spacing * 0.47);
    for (let i = 0; i < count; i++) {
        const zz = z - halfStraight + ((i + 1) * 2 * halfStraight) / (count + 1);
        const yy = radius * 0.2 + rr + 0.008;
        s.tube([x - width * 0.46, yy, zz], [x + width * 0.46, yy, zz], rr, rr, rim);
        if (s.detail)
            s.tube(
                [x + side * width * 0.43, yy, zz],
                [x + side * width * 0.5, yy, zz],
                rr * 0.46,
                rr * 0.41,
                darkOlive,
            );
    }
    if (s.detail) {
        const count = Math.max(5, Math.round(halfStraight * 12));
        for (let i = 0; i < count; i++) {
            const zz = z - halfStraight * 0.83 + ((i + 0.5) * halfStraight * 1.66) / count;
            s.box(width * 0.99, 0.013, 0.025, 0x64695e, x, 2 * radius - 0.003, zz, 0, 0, 0, 'body');
        }
    }
}

type HullStation = [number, number, number, number];
function armoredHull(
    s: Sculpt,
    w: number,
    l: number,
    base: number,
    height: number,
    preset: TankPreset,
    heavy: boolean,
) {
    // Relative length, lower and upper widths, roof height.
    const stations: HullStation[] =
        preset === 'soviet'
            ? [
                  [-0.47, 0.75, 0.8, 0.67],
                  [-0.35, 1, 0.85, 1],
                  [0.12, 1, 0.8, 1],
                  [0.31, 0.95, 0.68, 0.83],
                  [0.48, 0.79, 0.54, 0.38],
              ]
            : preset === 'german' || heavy
              ? [
                    [-0.48, 0.82, 0.83, 0.86],
                    [-0.39, 1, 0.91, 1],
                    [0.25, 1, 0.91, 1],
                    [0.39, 0.93, 0.83, 0.9],
                    [0.48, 0.87, 0.79, 0.58],
                ]
              : preset === 'american'
                ? [
                      [-0.47, 0.74, 0.62, 0.65],
                      [-0.37, 0.95, 0.82, 0.95],
                      [0.14, 1, 0.82, 1],
                      [0.34, 0.89, 0.75, 0.88],
                      [0.48, 0.62, 0.47, 0.48],
                  ]
                : [
                      [-0.48, 0.75, 0.75, 0.65],
                      [-0.34, 1, 0.85, 1],
                      [0.2, 1, 0.84, 1],
                      [0.38, 0.95, 0.72, 0.76],
                      [0.48, 0.77, 0.6, 0.48],
                  ];
    s.loft(
        stations.map(([z, low, top, h]) => {
            const a = (w * low) / 2,
                b = (w * top) / 2,
                y = base + height * h;
            return {
                z: z * l,
                points: [
                    [-a * 0.92, base],
                    [a * 0.92, base],
                    [a, base + height * h * 0.18],
                    [a, base + height * h * 0.48],
                    [b, y],
                    [-b, y],
                    [-a, base + height * h * 0.48],
                    [-a, base + height * h * 0.18],
                ] as XY[],
            };
        }),
        p.olive,
        'body',
        preset !== 'american',
    );
}

export function tank(s: Sculpt, id: Archetype, preset: TankPreset) {
    const heavy = id === 'heavy_armor',
        light = id === 'light_armor',
        td = id === 'tank_destroyer';
    const w = light
        ? 0.76
        : heavy
          ? 1.18
          : preset === 'soviet'
            ? 0.96
            : preset === 'american'
              ? 1.04
              : 1;
    const l = light
        ? 1.43
        : heavy
          ? 1.93
          : preset === 'german'
            ? 1.85
            : preset === 'soviet'
              ? 1.64
              : 1.75;
    const radius = light ? 0.145 : heavy ? 0.192 : 0.17;
    const beltWidth = w * (heavy ? 0.245 : 0.22);
    const beltX = w * 0.42;
    const base = radius * 1.8;
    const upper = heavy ? 0.43 : td ? 0.28 : preset === 'american' ? 0.38 : 0.32;
    const roof = base + upper;
    s.block(w * 0.77, radius * 1.12, l * 0.78, darkOlive, 0, radius * 1.55, 0, 0.035);
    for (const side of [-1, 1]) {
        track(s, side * beltX, 0, l, beltWidth, radius, side, heavy ? 6 : light ? 4 : 5);
        // Fenders are real surfaces attached to the hull; leave the tread ends visible.
        s.block(
            beltWidth * 0.96,
            0.038,
            l * 0.75,
            p.olive,
            side * beltX,
            2 * radius + 0.023,
            0,
            0.013,
        );
    }
    armoredHull(s, w * 0.88, l * 0.95, base, upper, preset, heavy);
    if (td) {
        // Low fixed casemate integrated into the upper hull.
        s.armor(w * 0.8, 0.21, l * 0.61, roof - 0.035, -l * 0.075, p.olive, 0.065);
        s.block(w * 0.18, 0.14, 0.13, darkOlive, 0, roof + 0.095, l * 0.2, 0.02);
        s.tube(
            [0, roof + 0.095, l * 0.18],
            [0, roof + 0.11, l * 0.77],
            0.057,
            0.029,
            p.steel,
            'recoil_front',
        );
        s.anchor([0, roof + 0.11, l * 0.77], [0, 0, 1], 'recoil_front');
        if (s.detail)
            s.block(w * 0.23, 0.025, l * 0.12, darkOlive, 0, roof + 0.176, -l * 0.15, 0.008);
    } else {
        const tw =
            w *
            (heavy
                ? 0.76
                : light
                  ? 0.66
                  : preset === 'soviet'
                    ? 0.64
                    : preset === 'american'
                      ? 0.74
                      : 0.71);
        const tl = l * (preset === 'german' ? 0.46 : preset === 'soviet' ? 0.35 : 0.39);
        const th = heavy ? 0.31 : light ? 0.2 : preset === 'american' ? 0.33 : 0.26;
        const tz = preset === 'soviet' ? l * 0.045 : preset === 'german' ? -l * 0.06 : -l * 0.045;
        s.tube([0, roof - 0.018, tz], [0, roof + 0.045, tz], tw * 0.37, tw * 0.37, darkOlive);
        if (preset === 'soviet' || preset === 'american') {
            s.vertical(
                [
                    [roof + 0.022, 0, tz, tw * 0.42, tl * 0.41],
                    [roof + th * 0.32, 0, tz, tw * 0.5, tl * 0.5],
                    [roof + th * 0.69, 0, tz, tw * (preset === 'soviet' ? 0.39 : 0.47), tl * 0.44],
                    [roof + th, 0, tz - 0.018, tw * (preset === 'soviet' ? 0.29 : 0.36), tl * 0.34],
                ],
                p.olive,
            );
        } else if (preset === 'german' || heavy) {
            s.block(tw, th, tl, p.olive, 0, roof + th * 0.5 + 0.012, tz, heavy ? 0.045 : 0.055);
        } else {
            s.armor(tw, th, tl, roof + 0.012, tz, p.olive, 0.07);
        }
        const midY = roof + th * 0.48;
        s.block(tw * 0.31, th * 0.43, 0.115, darkOlive, 0, midY, tz + tl * 0.4, 0.026);
        s.tube(
            [0, midY, tz + tl * 0.39],
            [0, midY + 0.018, l * (heavy ? 0.85 : light ? 0.69 : 0.79)],
            0.05,
            0.026,
            p.steel,
            'recoil_front',
        );
        s.anchor(
            [0, midY + 0.018, l * (heavy ? 0.85 : light ? 0.69 : 0.79)],
            [0, 0, 1],
            'recoil_front',
        );
        if (s.detail) {
            const hx = -tw * 0.17;
            s.tube(
                [hx, roof + th - 0.023, tz],
                [hx, roof + th + 0.041, tz],
                tw * 0.135,
                tw * 0.12,
                darkOlive,
            );
            s.block(tw * 0.25, 0.03, tl * 0.24, p.steel, -hx, roof + th - 0.01, tz, 0.008);
        }
    }
    if (s.detail) {
        s.block(w * 0.42, 0.027, l * 0.14, darkOlive, 0, roof - 0.014, -l * 0.24, 0.01);
        for (const x of [-w * 0.25, w * 0.25])
            s.oval(0.083, 0.076, 0.07, 0xb5ab87, x, base + upper * 0.36, l * 0.443);
        for (const x of [-w * 0.12, w * 0.12])
            s.box(w * 0.11, 0.016, l * 0.1, p.steel, x, roof + 0.001, -l * 0.24);
    }
}

// Wheel arch as a thin rounded strip, open underneath.
function fender(s: Sculpt, x: number, y: number, z: number, radius: number, width: number) {
    const steps = s.detail ? 10 : 5,
        pts: T.Vector2[] = [];
    const outer = radius + 0.037,
        inner = radius + 0.013;
    for (const [r, reverse] of [
        [outer, false],
        [inner, true],
    ] as const) {
        for (let k = 0; k <= steps; k++) {
            const i = reverse ? steps - k : k,
                a = (Math.PI * i) / steps;
            pts.push(new T.Vector2(-Math.cos(a) * r, y + Math.sin(a) * r));
        }
    }
    const g = new T.ExtrudeGeometry(new T.Shape(pts), { depth: width, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    s.add(g, p.olive, x - width / 2, 0, z);
}

function cab(s: Sculpt, half: boolean) {
    const front = 0.285,
        back = -0.16;
    const profile = (a: number, h: number): XY[] => [
        [-a, 0.33],
        [a, 0.33],
        [a, 0.72],
        [a * 0.84, h],
        [a * 0.63, h + 0.022],
        [-a * 0.63, h + 0.022],
        [-a * 0.84, h],
        [-a, 0.72],
    ];
    s.loft(
        [
            { z: back, points: profile(0.345, 0.79) },
            { z: back + 0.055, points: profile(0.36, 0.805) },
            { z: front - 0.035, points: profile(0.36, 0.805) },
            { z: front, points: profile(0.338, 0.775) },
        ],
        p.olive,
        'body',
        true,
    );
    for (const side of [-1, 1]) {
        s.box(0.265, half ? 0.093 : 0.16, 0.019, p.glass, side * 0.145, 0.701, front - 0.004);
        s.box(0.017, half ? 0.092 : 0.16, 0.275, p.glass, side * 0.356, 0.69, 0.055);
        if (s.detail) {
            s.box(0.022, 0.027, 0.066, p.steel, side * 0.359, 0.535, -0.072);
            s.block(0.11, 0.035, 0.24, darkOlive, side * 0.37, 0.32, 0.03, 0.012);
        }
    }
}

function hood(s: Sculpt, half: boolean) {
    const ring = (w: number, y: number): XY[] => [
        [-w / 2, 0.35],
        [w / 2, 0.35],
        [w / 2, y - 0.08],
        [w * 0.38, y],
        [-w * 0.38, y],
        [-w / 2, y - 0.08],
    ];
    s.loft(
        [
            { z: 0.23, points: ring(0.58, 0.675) },
            { z: 0.35, points: ring(0.59, 0.655) },
            { z: 0.72, points: ring(0.48, half ? 0.585 : 0.6) },
            { z: 0.81, points: ring(0.44, 0.56) },
        ],
        p.olive,
        'body',
        half,
    );
    s.block(0.4, 0.19, 0.034, darkOlive, 0, 0.455, 0.805, 0.012);
    if (s.detail)
        for (let i = 0; i < 5; i++) s.box(0.34, 0.014, 0.012, p.steel, 0, 0.397 + i * 0.032, 0.824);
}

export function truck(s: Sculpt, id: Archetype) {
    const half = id === 'mechanized',
        hq = id === 'hq';
    const radius = 0.19,
        front = 0.54,
        rear = -0.54;
    s.block(0.68, 0.13, 1.68, darkOlive, 0, 0.26, -0.015, 0.03);
    for (const side of [-1, 1]) {
        s.tube([side * 0.22, radius, front], [side * 0.43, radius, front], 0.053, 0.053, p.steel);
        wheel(s, side * 0.408, radius, front, radius, 0.17, side);
        fender(s, side * 0.38, radius, front, radius, 0.25);
        if (half) track(s, side * 0.38, -0.43, 0.96, 0.22, 0.17, side, 4);
        else {
            s.tube([side * 0.22, radius, rear], [side * 0.43, radius, rear], 0.053, 0.053, p.steel);
            wheel(s, side * 0.408, radius, rear, radius, 0.17, side);
            fender(s, side * 0.408, radius, rear, radius, 0.2);
        }
    }
    cab(s, half);
    hood(s, half);
    s.block(0.82, 0.065, 0.1, p.steel, 0, 0.285, 0.827, 0.013);
    for (const side of [-1, 1]) {
        s.oval(0.09, 0.085, 0.075, 0xbdb396, side * 0.274, 0.49, 0.75);
        s.block(0.1, 0.08, 0.09, p.olive, side * 0.26, 0.455, 0.73, 0.012);
    }
    if (half) {
        const a = 0.36;
        s.block(0.72, 0.145, 0.9, p.olive, 0, 0.39, -0.51, 0.025);
        // Tapered open troop compartment with distinct dark interior.
        for (const side of [-1, 1]) {
            const x = side * a;
            const xmin = Math.min(x - side * 0.08, x + side * 0.01),
                xmax = Math.max(x - side * 0.08, x + side * 0.01);
            s.loft(
                [-0.95, -0.85, -0.12].map((z) => ({
                    z,
                    points: [
                        [xmin, 0.425],
                        [xmax, 0.425],
                        [xmax - side * 0.015, 0.7],
                        [xmin + side * 0.015, 0.7],
                    ] as XY[],
                })),
                p.olive,
                'body',
                true,
            );
        }
        s.block(0.58, 0.275, 0.085, p.olive, 0, 0.565, -0.93, 0.018);
        s.box(0.54, 0.025, 0.74, darkOlive, 0, 0.462, -0.51);
        if (s.detail)
            for (const side of [-1, 1])
                s.block(0.1, 0.045, 0.58, p.earth, side * 0.24, 0.52, -0.49, 0.012);
    } else {
        s.block(0.78, 0.135, 0.95, p.olive, 0, 0.4, -0.51, 0.025);
        if (hq) {
            // Fixed radio van body rather than a recolored cargo canopy.
            s.block(0.735, 0.44, 0.91, 0x727968, 0, 0.68, -0.51, 0.045);
            s.block(0.77, 0.065, 0.94, 0x858777, 0, 0.905, -0.51, 0.025);
            for (const side of [-1, 1]) {
                s.box(0.014, 0.12, 0.21, p.glass, side * 0.365, 0.755, -0.3);
                s.box(0.014, 0.12, 0.15, p.glass, side * 0.365, 0.755, -0.72);
            }
            s.box(0.26, 0.14, 0.013, p.white, 0, 0.73, -0.966);
            s.block(0.067, 0.065, 0.07, p.steel, 0.285, 0.92, -0.78, 0.014);
            s.tube([0.285, 0.92, -0.78], [0.285, 1.3, -0.83], 0.015, 0.008, p.dark);
            if (s.detail) {
                s.box(0.014, 0.23, 0.018, darkOlive, 0.367, 0.61, -0.58);
                s.box(0.1, 0.027, 0.018, p.steel, 0, 0.59, -0.964);
            }
        } else {
            const canvas = (w: number, top: number): XY[] => [
                [-w / 2, 0.45],
                [w / 2, 0.45],
                [w / 2, top - 0.16],
                [w * 0.4, top - 0.055],
                [w * 0.23, top],
                [-w * 0.23, top],
                [-w * 0.4, top - 0.055],
                [-w / 2, top - 0.16],
            ];
            const sections = s.detail
                ? [-0.97, -0.91, -0.73, -0.56, -0.39, -0.22, -0.06]
                : [-0.97, -0.86, -0.17, -0.06];
            s.loft(
                sections.map((z, i) => ({
                    z,
                    points: canvas(
                        0.74 - (i === 0 || i === sections.length - 1 ? 0.035 : 0),
                        0.85 - (i === 0 || i === sections.length - 1 ? 0.018 : 0),
                    ),
                })),
                0x99977e,
            );
            s.block(0.7, 0.135, 0.055, p.olive, 0, 0.48, -0.965, 0.015);
            if (s.detail)
                for (const side of [-1, 1])
                    for (const z of [-0.75, -0.4])
                        s.box(0.018, 0.11, 0.022, p.earth, side * 0.369, 0.51, z);
        }
    }
    if (s.detail) s.block(0.72, 0.055, 0.16, p.steel, 0, 0.31, -0.88, 0.015);
    if (!hq) {
        // Small rear footboard supports the initial dismount before stepping down.
        s.block(0.45, 0.045, 0.27, p.steel, 0, 0.39, -1.13, 0.01);
        s.tube([-0.16, 0.29, -0.98], [-0.16, 0.37, -1.22], 0.018, 0.018, p.steel);
        s.tube([0.16, 0.29, -0.98], [0.16, 0.37, -1.22], 0.018, 0.018, p.steel);
        // Fixed pedestal, crew and carried visual prop share the same origin.
        // The crew anchor is registered first, followed by the dismounted squad.
        const crewZ = -0.5;
        if (half) {
            s.tube([0.065, 0.46, crewZ + 0.18], [0.065, 0.88, crewZ + 0.18], 0.044, 0.032, p.steel);
            figure(s, 'infantry', 0, crewZ, 0, 'crew');
        }
        figure(s, 'infantry', 0.83, 0.55, 0, 'dismount');
    }
}

export function gun(s: Sculpt, id: Archetype) {
    const aa = id === 'anti_air',
        at = id === 'anti_tank',
        rocket = id === 'rocket_artillery';
    const radius = aa ? 0.18 : at ? 0.2 : 0.23,
        base = radius + 0.06;
    for (const side of [-1, 1]) {
        wheel(s, side * 0.35, radius, 0, radius, 0.125, side);
        s.tube([side * 0.06, radius, 0], [side * 0.35, radius, 0], 0.048, 0.048, p.steel);
        s.limb(
            [
                [side * 0.1, base, -0.05, 0.06, 0.05],
                [side * 0.21, 0.14, -0.45, 0.049, 0.042],
                [side * 0.33, 0.05, -0.79, 0.038, 0.035],
            ],
            p.olive,
        );
        s.block(0.12, 0.065, 0.15, p.steel, side * 0.33, 0.032, -0.79, 0.016);
    }
    s.block(0.55, 0.15, 0.34, darkOlive, 0, base, 0, 0.035);
    const y = aa ? 0.5 : at ? 0.32 : rocket ? 0.53 : 0.43;
    if (aa) {
        s.tube([0, base - 0.025, 0], [0, y + 0.015, 0], 0.13, 0.1, p.olive);
        s.block(0.34, 0.105, 0.32, p.olive, 0, y, 0, 0.035);
        for (const side of [-1, 1]) {
            s.limb(
                [
                    [side * 0.1, base, 0.04, 0.055, 0.04],
                    [side * 0.24, 0.11, 0.29, 0.045, 0.035],
                    [side * 0.34, 0.04, 0.4, 0.035, 0.03],
                ],
                darkOlive,
            );
            s.tube(
                [side * 0.075, y - 0.01, 0],
                [side * 0.075, y + 0.55, 0.52],
                0.043,
                0.026,
                p.steel,
                'recoil_up',
            );
            s.anchor([side * 0.075, y + 0.55, 0.52], [0, 0.7, 0.7], 'recoil_up');
        }
        if (s.detail) s.block(0.26, 0.11, 0.1, p.olive, 0, y + 0.04, -0.08, 0.025);
    } else if (rocket) {
        s.block(0.29, 0.21, 0.3, p.olive, 0, y - 0.1, 0, 0.035);
        s.box(0.6, 0.1, 0.73, p.olive, 0, y, 0.06, -0.3);
        for (let i = 0; i < (s.detail ? 6 : 4); i++) {
            const x = -0.235 + (i * 0.47) / (s.detail ? 5 : 3);
            s.tube([x, y - 0.065, -0.27], [x, y + 0.17, 0.45], 0.038, 0.037, p.steel);
            if (i === 1 || i === (s.detail ? 4 : 2)) s.anchor([x, y + 0.17, 0.45], [0, 0.32, 1]);
        }
        if (s.detail)
            for (const z of [-0.17, 0.23])
                s.box(0.6, 0.04, 0.052, darkOlive, 0, y + 0.048 + z * 0.31, z);
    } else {
        s.block(0.24, Math.max(0.12, y - base + 0.07), 0.27, p.olive, 0, (y + base) / 2, 0, 0.025);
        s.block(at ? 0.19 : 0.24, 0.13, 0.32, p.steel, 0, y, 0.04, 0.025);
        s.tube(
            [0, y, 0.04],
            [0, y + 0.035, at ? 0.9 : 0.75],
            at ? 0.047 : 0.066,
            0.032,
            p.steel,
            'recoil_front',
        );
        s.anchor([0, y + 0.035, at ? 0.9 : 0.75], [0, 0, 1], 'recoil_front');
        // Shield silhouette with clipped corners and sloped wings.
        const width = at ? 0.48 : 0.56,
            h = at ? 0.26 : 0.33;
        const profile: XY[] = [
            [-width / 2, y - 0.105],
            [width / 2, y - 0.105],
            [width / 2, y + h * 0.52],
            [width * 0.35, y + h * 0.72],
            [-width * 0.35, y + h * 0.72],
            [-width / 2, y + h * 0.52],
        ];
        s.loft(
            [
                { z: 0.125, points: profile },
                { z: 0.163, points: profile },
            ],
            p.olive,
            'body',
            true,
        );
        if (s.detail)
            for (const side of [-1, 1])
                s.tube(
                    [side * 0.19, y - 0.05, 0.135],
                    [side * 0.11, base + 0.015, -0.18],
                    0.018,
                    0.017,
                    darkOlive,
                );
    }
    if (s.detail) {
        s.block(0.27, 0.045, 0.23, darkOlive, 0, base - 0.035, -0.2, 0.01);
        s.block(0.2, 0.1, 0.16, p.earth, 0, base + 0.025, -0.22, 0.021);
    }
}
