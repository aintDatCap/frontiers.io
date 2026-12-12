import { Sculpt, paint as p } from './shapes';
import type { Archetype } from './registry';
type XY = [number, number];
const ellipse = (w: number, h: number, y: number, n: number): XY[] =>
    Array.from({ length: n }, (_, i) => {
        const a = (i * 2 * Math.PI) / n;
        return [(Math.cos(a) * w) / 2, y + (Math.sin(a) * h) / 2];
    });
function fuselage(
    s: Sculpt,
    x: number,
    y: number,
    l: number,
    w: number,
    h: number,
    c: number,
    z = 0,
) {
    s.loft(
        [
            [-0.5, 0.15],
            [-0.39, 0.7],
            [-0.12, 1],
            [0.22, 0.92],
            [0.43, 0.73],
            [0.5, 0.25],
        ].map(([k, r]) => ({
            z: z + k * l,
            points: ellipse(w * r, h * r, y, s.segments).map(([a, b]) => [a + x, b]),
        })),
        c,
    );
}
function wing(
    s: Sculpt,
    span: number,
    root: number,
    tip: number,
    y: number,
    z: number,
    sweep: number,
    dihedral: number,
    c: number,
    gull = false,
) {
    // Airfoil with thickness along each half-span; triangulated closed loft after rotating.
    for (const side of [-1, 1]) {
        const sections = [
            { x: 0, c: root, z },
            { x: span * 0.55, c: root * 0.68, z: z - sweep * 0.45 },
            { x: span, c: tip, z: z - sweep },
        ];
        const vertices: number[] = [],
            idx: number[] = [];
        for (const a of sections) {
            const x = side * a.x;
            const yy = wingHeight(y, a.x, span, dihedral, gull);
            vertices.push(
                x,
                yy,
                a.z + a.c * 0.48,
                x,
                yy + a.c * 0.075,
                a.z + a.c * 0.15,
                x,
                yy,
                a.z - a.c * 0.52,
                x,
                yy - a.c * 0.04,
                a.z + a.c * 0.1,
            );
        }
        for (let j = 0; j < 2; j++)
            for (let i = 0; i < 4; i++) {
                const a = j * 4 + i,
                    b = j * 4 + ((i + 1) % 4);
                idx.push(a, b, b + 4, a, b + 4, a + 4);
            }
        idx.push(0, 2, 1, 0, 3, 2, 8, 9, 10, 8, 10, 11);
        // Ensure outward normals on both mirrored panels.
        if (side === 1)
            for (let i = 0; i < idx.length; i += 3)
                [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
        // Thin wing is deliberately double sided only if topology's winding is flipped; use geometry normals.
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        s.add(g, c);
    }
}
import * as T from 'three';
// The wing and attached engines share the same spanwise height.
function wingHeight(y: number, x: number, span: number, dihedral: number, gull: boolean) {
    return (
        y +
        (gull
            ? x <= span * 0.55
                ? -x * 0.17
                : (x - span * 0.55) * 0.22 - span * 0.0935
            : x * dihedral)
    );
}

function fin(s: Sculpt, x: number, y: number, z: number, chord: number, height: number) {
    const shape = new T.Shape();
    shape.moveTo(-chord * 0.53, -0.035);
    shape.lineTo(chord * 0.52, -0.035);
    shape.lineTo(-chord * 0.02, height * 0.92);
    shape.lineTo(-chord * 0.42, height);
    shape.closePath();
    const g = new T.ExtrudeGeometry(shape, { depth: 0.038, bevelEnabled: false });
    g.rotateY(-Math.PI / 2);
    g.translate(x + 0.019, y, z);
    s.add(g, p.olive);
}

// Opposing shaped blades preserve the bounding-box animation pivot at the shaft.
function propeller(s: Sculpt, x: number, y: number, z: number, radius: number, i: number) {
    const blade = new T.Shape();
    blade.moveTo(0.008, -radius * 0.05);
    blade.lineTo(radius * 0.44, -radius * 0.14);
    blade.lineTo(radius * 0.88, -radius * 0.08);
    blade.lineTo(radius, radius * 0.015);
    blade.lineTo(radius * 0.81, radius * 0.13);
    blade.lineTo(radius * 0.36, radius * 0.11);
    blade.closePath();
    for (let k = 0; k < (s.detail ? 4 : 2); k++) {
        const g = new T.ExtrudeGeometry(blade, { depth: 0.018, bevelEnabled: false });
        g.translate(0, 0, -0.009);
        g.rotateZ(0.32 + k * (s.detail ? Math.PI / 2 : Math.PI));
        s.add(g, p.dark, x, y, z, 0, 0, 0, 'prop_' + i);
    }
}

export function aircraft(s: Sculpt, id: Archetype) {
    const config = {
        fighter: [1.85, 0.96, 0.25, 1, 0.54, 0.12, 0.25],
        cas: [1.9, 1.22, 0.32, 1, 0.59, 0.31, 0.1],
        tactical_bomber: [2.15, 1.42, 0.39, 2, 0.68, 0.22, 0.23],
        strategic_bomber: [2.65, 1.95, 0.47, 4, 0.76, 0.29, 0.29],
        naval_bomber: [2.2, 1.73, 0.36, 2, 0.49, 0.16, 0.09],
        transport_plane: [2.42, 1.55, 0.53, 2, 0.73, 0.35, 0.15],
    } as const;
    const [l, span, w, engines, root, tip, sweep] = config[id as keyof typeof config];
    const y = 0.32;
    const h = w * (id === 'transport_plane' ? 0.98 : 0.86);
    const gull = id === 'cas';
    const dihedral = id === 'naval_bomber' ? 0.085 : 0.045;
    const wy = y - h * 0.15;
    const wz = id === 'fighter' ? 0.12 : id === 'transport_plane' ? 0.19 : 0.08;
    fuselage(s, 0, y, l, w, h, p.olive);
    wing(s, span, root, tip, wy, wz, sweep, dihedral, p.olive, gull);

    const twinTail = id === 'naval_bomber';
    const tailSpan = span * (twinTail ? 0.37 : id === 'fighter' ? 0.28 : 0.32);
    const tailZ = -l * 0.36;
    const tailY = y + h * 0.07;
    wing(s, tailSpan, l * 0.19, l * 0.075, tailY, tailZ, 0.08, 0.025, p.olive);
    if (twinTail) {
        for (const side of [-1, 1])
            fin(
                s,
                side * tailSpan * 0.83,
                tailY + tailSpan * 0.83 * 0.025,
                tailZ - 0.067,
                0.27,
                0.25,
            );
    } else {
        fin(s, 0, y, -l * 0.38, l * 0.28, id === 'transport_plane' ? 0.37 : h * 0.55 + 0.18);
    }

    // Embedded glazing instead of an oversized bubble.
    const canopyZ = l * (engines === 1 ? 0.15 : 0.29);
    const canopyL = l * (id === 'cas' ? 0.28 : engines === 1 ? 0.2 : 0.17);
    const canopyY = y + h * 0.31;
    const canopyH = h * 0.72;
    s.oval(w * 0.77, canopyH, canopyL, p.glass, 0, canopyY, canopyZ);
    if (s.detail) s.box(w * 0.5, 0.022, 0.025, p.olive, 0, canopyY + canopyH * 0.27, canopyZ);
    if (engines === 1) {
        const z = l * 0.55;
        s.tube([0, y, l * 0.46], [0, y, z], w * 0.27, w * 0.21, p.steel);
        s.tube([0, y, z - 0.012], [0, y, z + 0.065], w * 0.21, w * 0.06, p.steel);
        propeller(s, 0, y, z, id === 'cas' ? 0.29 : 0.26, 0);
    } else {
        for (let i = 0; i < engines; i++) {
            const x = (i - (engines - 1) / 2) * (engines === 4 ? span * 0.44 : span * 0.78);
            const ey = wingHeight(wy, Math.abs(x), span, dihedral, gull) - 0.025;
            const ez = wz - (sweep * Math.abs(x)) / span + 0.07;
            const ew = id === 'strategic_bomber' ? 0.25 : 0.23;
            const el = id === 'transport_plane' ? 0.79 : 0.69;
            fuselage(s, x, ey, el, ew, ew, p.olive, ez);
            const z = ez + el * 0.5 + 0.035;
            s.tube([x, ey, z - 0.09], [x, ey, z + 0.012], ew * 0.4, ew * 0.26, p.steel);
            s.tube([x, ey, z], [x, ey, z + 0.055], ew * 0.25, ew * 0.06, p.steel);
            propeller(s, x, ey, z, id === 'strategic_bomber' ? 0.245 : 0.23, i);
        }
    }

    if (id === 'cas') {
        // Fixed wheel spats on the low gull-wing elbows remain readable at LOD1.
        for (const side of [-1, 1]) {
            const x = span * 0.43;
            const sy = wingHeight(wy, x, span, dihedral, gull);
            s.oval(0.15, 0.22, 0.33, p.olive, side * x, sy - 0.075, wz - 0.04);
            if (s.detail) s.oval(0.095, 0.1, 0.12, p.rubber, side * x, sy - 0.16, wz - 0.04);
        }
    }
    if (id === 'tactical_bomber' || id === 'strategic_bomber') {
        s.oval(w * 0.54, h * 0.46, 0.22, p.glass, 0, y + h * 0.4, -l * 0.1);
        if (s.detail) s.oval(w * 0.64, h * 0.53, 0.17, p.glass, 0, y + h * 0.1, l * 0.45);
    }
    if (id === 'naval_bomber') s.oval(w * 0.48, h * 0.43, 0.48, p.steel, 0, y - h * 0.4, l * 0.04);
    if (s.detail && id === 'transport_plane') {
        for (let i = 0; i < 6; i++)
            for (const side of [-1, 1]) {
                const z = -0.46 + i * 0.15;
                s.box(0.025, 0.066, 0.08, p.glass, side * w * 0.43, y + h * 0.08, z);
            }
    }
}
function hull(s: Sculpt, l: number, w: number, h: number, c: number) {
    const sections = [
        [-0.5, 0.32],
        [-0.41, 0.84],
        [-0.17, 1],
        [0.22, 1],
        [0.39, 0.7],
        [0.5, 0.035],
    ];
    s.loft(
        sections.map(([z, r]) => ({
            z: z * l,
            points: [
                [-w * r * 0.34, -h * 0.23],
                [w * r * 0.34, -h * 0.23],
                [w * r * 0.5, h * 0.25],
                [w * r * 0.43, h],
                [-w * r * 0.43, h],
                [-w * r * 0.5, h * 0.25],
            ],
        })),
        c,
    );
    s.loft(
        sections.map(([z, r]) => ({
            z: z * l,
            points: [
                [-w * r * 0.43, h],
                [w * r * 0.43, h],
                [w * r * 0.42, h + 0.025],
                [-w * r * 0.42, h + 0.025],
            ],
        })),
        p.deck,
    );
}
function turret(s: Sculpt, w: number, y: number, z: number, barrels: number, heading = 1) {
    s.armor(w, 0.14, w * 0.82, y, z, p.steel, 0.045);
    for (let i = 0; i < barrels; i++) {
        const x = (i - (barrels - 1) / 2) * w * 0.22;
        s.tube(
            [x, y + 0.1, z + heading * w * 0.26],
            [x, y + 0.115, z + heading * w * 0.95],
            w * 0.055,
            w * 0.027,
            p.dark,
        );
    }
}
export function ship(s: Sculpt, id: Archetype) {
    const config = {
        destroyer: [2.1, 0.38, 0.16, 2, 1],
        light_cruiser: [2.45, 0.49, 0.18, 3, 2],
        heavy_cruiser: [2.65, 0.58, 0.21, 4, 2],
        battleship: [3.05, 0.75, 0.25, 4, 2],
        carrier: [3.15, 0.84, 0.24, 0, 1],
        transport_ship: [2.55, 0.65, 0.24, 0, 1],
        submarine: [2.25, 0.36, 0.13, 0, 0],
    } as const;
    const [l, w, h, guns, stacks] = config[id as keyof typeof config];
    if (id === 'submarine') {
        fuselage(s, 0, 0.035, l, w, 0.25, p.dark);
        s.armor(0.2, 0.24, 0.46, 0.12, -0.03, p.steel, 0.04);
        wing(s, 0.28, 0.34, 0.15, 0.035, -l * 0.39, 0.04, 0, p.dark);
        s.tube([0.04, 0.34, 0.03], [0.04, 0.48, 0.03], 0.019, 0.014, p.dark);
        if (s.detail) {
            s.tube([-0.05, 0.33, -0.1], [-0.05, 0.44, -0.1], 0.017, 0.012, p.steel);
            s.box(0.12, 0.03, 0.62, p.steel, 0, 0.16, 0.39);
        }
        return;
    }
    hull(s, l, w, h, p.steel);
    if (id === 'carrier') {
        s.armor(w * 1.08, 0.055, l * 0.94, h + 0.025, 0, p.deck, 0.08);
        s.box(0.025, 0.008, l * 0.78, p.white, 0, h + 0.086, 0);
        for (const x of [-w * 0.36, w * 0.36])
            s.box(0.014, 0.008, l * 0.82, p.white, x, h + 0.086, 0);
        s.armor(w * 0.26, 0.24, l * 0.23, h + 0.07, -0.12, p.steel, 0.05);
        s.box(w * 0.18, 0.12, 0.28, p.glass, w * 0.25, h + 0.22, -0.03);
        if (s.detail)
            for (let i = 0; i < 3; i++) {
                const z = -l * 0.27 + i * 0.32;
                s.box(0.045, 0.045, 0.24, p.olive, -w * 0.22, h + 0.11, z);
                s.box(0.24, 0.025, 0.08, p.olive, -w * 0.22, h + 0.12, z);
            }
    } else if (id === 'transport_ship') {
        for (const z of [-0.48, 0.38]) {
            s.armor(w * 0.66, 0.075, 0.49, h + 0.025, z, p.earth, 0.035);
            if (s.detail)
                s.tube(
                    [w * 0.29, h + 0.03, z],
                    [w * 0.29, h + 0.4, z - 0.08],
                    0.018,
                    0.012,
                    p.steel,
                );
        }
        s.armor(w * 0.78, 0.31, 0.45, h + 0.025, -0.18, p.white, 0.04);
        s.box(w * 0.62, 0.09, 0.024, p.glass, 0, h + 0.26, 0.035);
    } else {
        const bh = id === 'battleship' ? 0.4 : id === 'heavy_cruiser' ? 0.32 : 0.25;
        s.armor(w * 0.76, bh * 0.65, l * 0.32, h + 0.025, -0.04, p.steel, 0.05);
        s.armor(w * 0.51, bh * 0.75, l * 0.16, h + bh * 0.66, l * 0.12, p.steel, 0.05);
        s.box(w * 0.4, 0.07, 0.022, p.glass, 0, h + bh * 1.23, l * 0.17);
        if (s.detail) {
            s.armor(w * 0.41, 0.08, l * 0.1, h + bh * 1.4, l * 0.1, p.steel, 0.025);
            for (const x of [-w * 0.23, w * 0.23])
                s.box(0.02, 0.07, 0.17, p.glass, x, h + bh * 1.06, l * 0.12);
            s.tube([0, h + bh * 1.48, l * 0.1], [0, h + bh * 1.9, l * 0.1], 0.013, 0.009, p.dark);
        }
        for (let i = 0; i < guns; i++) {
            const z =
                guns === 2
                    ? i === 0
                        ? l * 0.34
                        : -l * 0.36
                    : guns === 3
                      ? i === 0
                          ? l * 0.34
                          : i === 1
                            ? l * 0.21
                            : -l * 0.35
                      : i < 2
                        ? l * (0.36 - i * 0.15)
                        : l * (-0.19 - (i - 2) * 0.16);
            turret(
                s,
                w * (id === 'battleship' ? 0.65 : 0.56),
                h + 0.025 + (i === 1 && guns > 2 ? 0.1 : 0),
                z,
                id === 'battleship' || id === 'heavy_cruiser' ? 3 : 2,
                z > 0 ? 1 : -1,
            );
        }
        if (s.detail)
            for (const x of [-w * 0.36, w * 0.36])
                for (const z of [-0.45, 0.18]) s.oval(0.09, 0.08, 0.13, p.steel, x, h + 0.07, z);
    }
    for (let i = 0; i < stacks; i++) {
        const z = -l * 0.08 - i * l * 0.14,
            x = id === 'carrier' ? w * 0.28 : 0,
            base = h + (id === 'carrier' ? 0.21 : 0.14);
        s.tube([x, base, z], [x, base + 0.24, z - 0.025], w * 0.115, w * 0.095, p.steel);
        s.tube([x, base + 0.22, z - 0.025], [x, base + 0.25, z - 0.025], w * 0.1, w * 0.1, p.dark);
    }
    const mastX = id === 'carrier' ? w * 0.28 : 0;
    s.tube([mastX, h + 0.15, l * 0.1], [mastX, h + 0.65, l * 0.1], 0.018, 0.009, p.steel);
    if (s.detail) {
        s.tube(
            [mastX - w * 0.16, h + 0.51, l * 0.1],
            [mastX + w * 0.16, h + 0.51, l * 0.1],
            0.009,
            0.009,
            p.dark,
        );
        for (const z of [-l * 0.42, l * 0.42])
            s.tube([0, h + 0.025, z], [0, h + 0.15, z], 0.014, 0.009, p.steel);
    }
}
