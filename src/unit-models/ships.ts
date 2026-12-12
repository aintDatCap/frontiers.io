import { Sculpt, paint as p } from './shapes';
import type { Archetype } from './registry';
type XY = [number, number];
type Station = [number, number, number];

const hullGray = 0x5c676b;
const superGray = 0x788083;
const steelDeck = 0x686f70;
const timber = 0x8b806a;
const boot = 0x41494b;

// Waterline is Y=0. Stations describe relative length, beam and sheer.
// The deck skin overlaps the hull cap slightly, never floats above it.
function surfaceHull(
    s: Sculpt,
    l: number,
    w: number,
    h: number,
    broad: boolean,
    cargo: boolean,
    deckColor: number,
) {
    const stations: Station[] = [
        [-0.5, broad ? 0.53 : 0.28, 0.012],
        [-0.43, 0.79, 0.006],
        [-0.27, 0.98, 0],
        [0.12, 1, 0],
        [0.28, 0.86, 0],
        [0.41, 0.53, 0.028],
        [0.48, 0.2, 0.05],
        [0.5, 0.028, 0.07],
    ];
    const list = s.detail ? stations : stations.filter((_, i) => i !== 2 && i !== 6);
    s.loft(
        list.map(([z, r]) => {
            const a = (w * r) / 2;
            return {
                z: z * l,
                points: [
                    [-a * 0.46, -h * 0.35],
                    [a * 0.46, -h * 0.35],
                    [a * 0.83, -h * 0.23],
                    [a * 0.94, 0.003],
                    [-a * 0.94, 0.003],
                    [-a * 0.83, -h * 0.23],
                ] as XY[],
            };
        }),
        boot,
    );
    s.loft(
        list.map(([z, r, sheer]) => {
            const a = (w * r) / 2,
                top = h + sheer;
            return {
                z: z * l,
                points: [
                    [-a * 0.94, -0.002],
                    [a * 0.94, -0.002],
                    [a, top * 0.48],
                    [a * 0.92, top],
                    [-a * 0.92, top],
                    [-a, top * 0.48],
                ] as XY[],
            };
        }),
        cargo ? 0x50565a : hullGray,
    );
    s.loft(
        list.map(([z, r, sheer]) => {
            const a = ((w * r) / 2) * 0.916,
                y = h + sheer;
            return {
                z: z * l,
                points: [
                    [-a, y - 0.009],
                    [a, y - 0.009],
                    [a * 0.998, y + 0.013],
                    [-a * 0.998, y + 0.013],
                ] as XY[],
            };
        }),
        deckColor,
        'body',
        true,
    );
}

// Deckhouse with chamfered corners, dark glazing embedded at the face.
function bridge(
    s: Sculpt,
    x: number,
    base: number,
    z: number,
    w: number,
    l: number,
    height: number,
    color = superGray,
) {
    s.block(w, height, l, color, x, base + height / 2, z, 0.045);
    const glazingY = base + height * 0.77;
    const glazingH = Math.min(0.055, height * 0.29);
    s.box(w * 0.76, glazingH, 0.013, p.glass, x, glazingY, z + l / 2 - 0.006);
    for (const side of [-1, 1]) {
        s.box(0.014, glazingH, l * 0.62, p.glass, x + side * (w / 2 - 0.006), glazingY, z);
        if (s.detail) {
            for (const offset of [-0.16, 0.16]) {
                s.box(0.018, glazingH + 0.006, 0.014, color, x + w * offset, glazingY, z + l / 2);
                s.box(
                    0.015,
                    glazingH + 0.006,
                    0.018,
                    color,
                    x + (side * w) / 2,
                    glazingY,
                    z + l * offset,
                );
            }
        }
    }
    s.block(w * 1.035, 0.034, l * 1.035, color, x, base + height, z, 0.012);
}

function funnel(
    s: Sculpt,
    x: number,
    base: number,
    z: number,
    radius: number,
    height: number,
    rake = 0.025,
) {
    s.tube([x, base - 0.015, z], [x, base + height, z - rake], radius, radius * 0.83, superGray);
    s.tube(
        [x, base + height - 0.035, z - rake * 0.9],
        [x, base + height + 0.003, z - rake],
        radius * 0.85,
        radius * 0.84,
        p.dark,
    );
}

function mast(s: Sculpt, x: number, base: number, z: number, height: number, spread: number) {
    s.tube([x, base - 0.025, z], [x, base + height, z], 0.017, 0.009, superGray);
    if (s.detail) {
        s.tube(
            [x - spread, base + height * 0.68, z],
            [x + spread, base + height * 0.68, z],
            0.008,
            0.008,
            p.dark,
        );
        s.tube(
            [x, base + height * 0.33, z],
            [x + spread * 0.8, base + height * 0.68, z],
            0.007,
            0.007,
            superGray,
        );
    }
}

function turret(
    s: Sculpt,
    w: number,
    deck: number,
    z: number,
    raised: number,
    barrels: number,
    heading: number,
) {
    const y = deck + raised,
        length = w * 0.83,
        height = w * 0.39;
    // The full pedestal remains under the housing even in the operative asset.
    s.tube([0, deck - 0.014, z], [0, y + 0.055, z], w * 0.36, w * 0.36, hullGray);
    s.block(w, height, length, superGray, 0, y + height * 0.46 + 0.025, z, 0.045);
    for (let i = 0; i < barrels; i++) {
        const x = (i - (barrels - 1) / 2) * w * 0.23;
        s.tube(
            [x, y + height * 0.52, z + heading * length * 0.35],
            [x, y + height * 0.57, z + heading * w * 0.96],
            w * 0.055,
            w * 0.033,
            p.dark,
            heading > 0 ? 'recoil_front' : 'body',
        );
        if (heading > 0 && i === Math.floor(barrels / 2))
            s.anchor([x, y + height * 0.57, z + w * 0.96], [0, 0, 1], 'recoil_front');
    }
    if (s.detail)
        s.block(
            w * 0.4,
            0.024,
            length * 0.36,
            hullGray,
            0,
            y + height + 0.025,
            z - heading * length * 0.12,
            0.008,
        );
}

function boat(s: Sculpt, x: number, y: number, z: number, length: number, width: number) {
    s.loft(
        [-0.5, -0.32, 0.3, 0.5].map((k) => {
            const a = width * (Math.abs(k) > 0.4 ? 0.2 : 0.5);
            return {
                z: z + k * length,
                points: [
                    [x - a * 0.65, y],
                    [x + a * 0.65, y],
                    [x + a, y + 0.05],
                    [x - a, y + 0.05],
                ] as XY[],
            };
        }),
        timber,
        'body',
        true,
    );
    s.box(width * 0.64, 0.016, length * 0.57, p.white, x, y + 0.048, z);
}

function deckAircraft(s: Sculpt, x: number, y: number, z: number, part = 'body') {
    s.loft(
        [-0.11, -0.065, 0.065, 0.115].map((k) => {
            const r = Math.abs(k) > 0.1 ? 0.008 : 0.027;
            return {
                z: z + k,
                points: [
                    [x - r, y],
                    [x + r, y],
                    [x + r, y + 0.035],
                    [x - r, y + 0.035],
                ] as XY[],
            };
        }),
        0x758275,
        part,
    );
    s.loft(
        [-0.035, 0.025, 0.06].map((k) => {
            const r = k === 0.025 ? 0.105 : 0.075;
            return {
                z: z + k,
                points: [
                    [x - r, y + 0.015],
                    [x + r, y + 0.015],
                    [x + r, y + 0.026],
                    [x - r, y + 0.026],
                ] as XY[],
            };
        }),
        0x758275,
        part,
        true,
    );
    s.box(0.088, 0.018, 0.037, 0x758275, x, y + 0.02, z - 0.08, 0, 0, 0, part);
}

function carrier(s: Sculpt, l: number, w: number, h: number) {
    surfaceHull(s, l, w, h, true, false, steelDeck);
    // Hangar volume supports the entire flight deck, which overhangs its hull modestly.
    const top = h + 0.15;
    s.block(w * 0.91, 0.16, l * 0.84, hullGray, 0, top - 0.085, 0, 0.035);
    const stations = [
        [-0.475, 0.78],
        [-0.42, 0.97],
        [0.34, 1],
        [0.46, 0.85],
        [0.485, 0.66],
    ];
    s.loft(
        stations.map(([z, r]) => {
            const a = w * r * 0.53;
            return {
                z: l * z,
                points: [
                    [-a, top - 0.018],
                    [a, top - 0.018],
                    [a, top + 0.025],
                    [-a, top + 0.025],
                ] as XY[],
            };
        }),
        timber,
        'body',
        true,
    );
    for (const x of [-w * 0.39, w * 0.39])
        s.box(0.012, 0.005, l * 0.81, p.white, x, top + 0.026, 0);
    for (const z of [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9])
        s.box(0.019, 0.006, 0.19, p.white, -w * 0.08, top + 0.026, z);
    const ix = w * 0.36,
        iz = 0.025,
        iw = w * 0.24;
    s.block(iw, 0.2, l * 0.25, superGray, ix, top + 0.12, iz, 0.03);
    bridge(s, ix, top + 0.205, iz + 0.14, iw * 1.02, 0.31, 0.115);
    funnel(s, ix, top + 0.2, iz - 0.22, iw * 0.37, 0.21, 0.012);
    mast(s, ix, top + 0.31, iz + 0.14, 0.25, iw * 0.45);
    // Separate launch aircraft authored at origin to preserve export bounds.
    for (const role of ['launch', 'ready']) {
        const part = 'naval_carrier_' + role;
        deckAircraft(s, 0, 0, 0, part);
        s.block(0.029, 0.024, 0.047, p.glass, 0, 0.038, 0.018, 0.008, part);
        s.box(0.009, 0.045, 0.041, 0x758275, 0, 0.04, -0.082, 0, 0, 0, part);
        s.box(0.082, 0.008, 0.008, p.dark, 0, 0.017, 0.116, 0, 0, 0, part + '_propeller');
        s.box(0.025, 0.007, 0.025, 0xcac9b2, -0.075, 0.03, 0.025, 0, 0, 0, part);
        s.box(0.025, 0.007, 0.025, 0xcac9b2, 0.075, 0.03, 0.025, 0, 0, 0, part);
    }
    if (s.detail) {
        for (const z of [-0.9, -0.57, -0.24]) deckAircraft(s, -w * 0.35, top + 0.021, z);
        for (const z of [-0.51, 0.53]) {
            s.box(w * 0.45, 0.005, 0.26, 0x7d7462, -w * 0.08, top + 0.026, z);
        }
    }
}

function merchant(s: Sculpt, l: number, w: number, h: number) {
    surfaceHull(s, l, w, h, true, true, steelDeck);
    for (const [z, length] of [
        [-l * 0.34, 0.36],
        [l * 0.07, 0.39],
        [l * 0.28, 0.37],
    ]) {
        s.block(w * 0.66, 0.078, length, timber, 0, h + 0.045, z, 0.02);
        if (s.detail)
            for (const offset of [-0.1, 0, 0.1])
                s.box(w * 0.6, 0.009, 0.015, 0x6f695b, 0, h + 0.085, z + offset);
    }
    const z = -l * 0.14,
        c = 0xb0b1a3;
    s.block(w * 0.8, 0.18, 0.39, c, 0, h + 0.09, z, 0.035);
    bridge(s, 0, h + 0.17, z + 0.04, w * 0.74, 0.27, 0.13, c);
    funnel(s, 0, h + 0.17, z - 0.12, w * 0.115, 0.29);
    for (const z of [-l * 0.4, l * 0.17]) {
        mast(s, 0, h + 0.015, z, 0.42, w * 0.22);
        s.tube([0, h + 0.17, z], [w * 0.24, h + 0.32, z + 0.25], 0.014, 0.011, superGray);
    }
    if (s.detail)
        for (const side of [-1, 1]) boat(s, side * w * 0.37, h + 0.035, z - 0.02, 0.25, 0.08);
}

function submarine(s: Sculpt, l: number, w: number) {
    const stations: [number, number][] = [
        [-0.5, 0.09],
        [-0.42, 0.55],
        [-0.26, 0.88],
        [0.1, 1],
        [0.31, 0.84],
        [0.44, 0.46],
        [0.5, 0.06],
    ];
    s.loft(
        stations.map(([z, r]) => {
            const a = (w * r) / 2,
                bottom = -0.11 * r,
                top = 0.125 * r;
            return {
                z: z * l,
                points: [
                    [-a * 0.45, bottom],
                    [a * 0.45, bottom],
                    [a * 0.93, -0.047 * r],
                    [a, 0.025 * r],
                    [a * 0.7, top],
                    [-a * 0.7, top],
                    [-a, 0.025 * r],
                    [-a * 0.93, -0.047 * r],
                ] as XY[],
            };
        }),
        0x4c575c,
    );
    s.block(w * 0.56, 0.034, l * 0.63, 0x646e6f, 0, 0.112, 0.015, 0.018);
    // Rounded sail with continuous pedestal into deck, small cap and attached scopes.
    s.block(w * 0.55, 0.235, l * 0.225, superGray, 0, 0.222, -0.035, 0.07);
    s.block(w * 0.61, 0.036, l * 0.2, hullGray, 0, 0.339, -0.035, 0.016);
    s.tube([0.038, 0.335, 0.04], [0.038, 0.48, 0.04], 0.018, 0.012, p.dark);
    s.block(0.056, 0.026, 0.047, p.dark, 0.038, 0.48, 0.055, 0.009);
    if (s.detail) {
        s.tube([-0.045, 0.335, -0.13], [-0.045, 0.425, -0.13], 0.014, 0.01, p.dark);
        s.box(w * 0.35, 0.013, 0.09, p.dark, 0, 0.131, 0.34);
    }
    s.loft(
        [-0.46, -0.34].map((z) => {
            const a = w * (z < -0.4 ? 0.34 : 0.72);
            return {
                z: z * l,
                points: [
                    [-a, 0.012],
                    [a, 0.012],
                    [a, 0.035],
                    [-a, 0.035],
                ] as XY[],
            };
        }),
        hullGray,
    );
    // Tail plane uses ordered rings for both sides; a small vertical fin meets the hull.
    s.block(0.045, 0.18, 0.15, hullGray, 0, -0.015, -l * 0.43, 0.015);
    // Symbolic low-poly torpedo and individually animated bubbles. Bind meshes
    // stay at origin; visible travel and wake are entirely pose transforms.
    const torpedo = 'naval_sub_torpedo';
    s.tube([0, 0, -0.11], [0, 0, 0.09], 0.022, 0.035, superGray, torpedo);
    s.tube([0, 0, 0.09], [0, 0, 0.15], 0.035, 0.006, 0xa2a89c, torpedo);
    s.box(0.108, 0.012, 0.055, hullGray, 0, 0, -0.09, 0, 0, 0, torpedo);
    s.box(0.012, 0.085, 0.055, hullGray, 0, 0, -0.09, 0, 0, 0, torpedo);
    for (let i = 0; i < 4; i++) {
        const diameter = 0.052 + (i % 2) * 0.014;
        s.oval(diameter, diameter, diameter, 0xb5d2d3, 0, 0, 0, 0, 0, 0, `naval_sub_bubble_${i}`);
    }
}

export function ship(s: Sculpt, id: Archetype) {
    if (id === 'submarine') {
        submarine(s, 2.25, 0.35);
        return;
    }
    if (id === 'carrier') {
        carrier(s, 3.15, 0.82, 0.25);
        return;
    }
    if (id === 'transport_ship') {
        merchant(s, 2.55, 0.65, 0.23);
        return;
    }
    const config = {
        destroyer: [2.28, 0.37, 0.15, 0.2, 0.22, 2, 1],
        light_cruiser: [2.52, 0.5, 0.18, 0.22, 0.3, 3, 2],
        heavy_cruiser: [2.72, 0.59, 0.21, 0.24, 0.34, 4, 2],
        battleship: [3.05, 0.78, 0.255, 0.28, 0.48, 4, 2],
    } as const;
    const [l, w, h, baseH, bridgeH, guns, stacks] = config[id as keyof typeof config];
    const big = id === 'battleship',
        destroyer = id === 'destroyer';
    surfaceHull(s, l, w, h, false, false, big ? timber : steelDeck);
    const deck = h + 0.01;
    const houseW = w * (destroyer ? 0.79 : 0.75),
        houseL = l * (destroyer ? 0.49 : 0.37);
    const houseZ = -l * 0.015;
    s.block(houseW, baseH, houseL, superGray, 0, deck + baseH / 2 - 0.005, houseZ, 0.035);
    const bz = l * 0.105,
        by = deck + baseH - 0.02;
    // Wider base gradually transitions to the narrower upper tower.
    s.block(w * 0.56, bridgeH * 0.55, l * 0.15, superGray, 0, by + bridgeH * 0.25, bz, 0.035);
    bridge(s, 0, by + bridgeH * 0.48, bz, w * 0.6, l * 0.135, bridgeH * 0.39);
    if (big)
        s.block(w * 0.31, 0.1, l * 0.083, superGray, 0, by + bridgeH * 0.87 + 0.041, bz, 0.025);
    mast(s, 0, by + bridgeH * 0.9 + (big ? 0.08 : 0), bz, big ? 0.25 : 0.28, w * 0.24);
    for (let i = 0; i < stacks; i++) {
        const z = -l * (0.055 + i * 0.105);
        // Every stack starts inside the deckhouse, including its rear end.
        const rad = w * (destroyer ? 0.16 : big ? 0.13 : 0.135);
        funnel(s, 0, deck + baseH - 0.027, z, rad, (destroyer ? 0.29 : 0.25) + (big ? 0.05 : 0));
    }
    const positions =
        guns === 2 ? [0.33, -0.35] : guns === 3 ? [0.36, 0.205, -0.36] : [0.35, 0.2, -0.22, -0.36];
    for (const [i, z] of positions.entries()) {
        const raised = guns > 2 && (i === 1 || (guns === 4 && i === 2)) ? 0.105 : 0.0;
        const tw = w * (big ? 0.63 : destroyer ? 0.57 : 0.59);
        const sheer = z > 0.28 ? 0.017 : 0.0;
        turret(s, tw, deck + sheer, z * l, raised, big ? 3 : 2, z > 0 ? 1 : -1);
    }
    if (s.detail) {
        for (const side of [-1, 1]) {
            boat(s, side * w * 0.37, deck + 0.008, -l * 0.075, l * 0.105, w * 0.14);
            if (!destroyer) boat(s, side * w * 0.36, deck + 0.006, -l * 0.145, l * 0.08, w * 0.125);
            if (big)
                for (const z of [-0.14, 0.07]) {
                    s.block(
                        w * 0.16,
                        0.095,
                        w * 0.19,
                        superGray,
                        side * w * 0.33,
                        deck + 0.055,
                        z * l,
                        0.02,
                    );
                }
        }
        for (const z of [-l * 0.44, l * 0.43])
            s.tube([0, deck + 0.015, z], [0, deck + 0.08, z], 0.017, 0.013, hullGray);
    }
}
