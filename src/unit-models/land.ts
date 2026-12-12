import { Sculpt, paint as p } from './shapes';
import type { Archetype, TankPreset } from './registry';
type V = [number, number, number];
function figure(s: Sculpt, id: Archetype, x: number, z: number, n: number) {
    const at = (a: number, b: number, c: number): V => [x + a, b, z + c];
    const uniform =
        id === 'marine'
            ? 0x58695a
            : id === 'mountain'
              ? p.cloth
              : id === 'militia'
                ? p.earth
                : p.olive;
    const pack = id === 'mountain' ? 0.32 : id === 'paratrooper' ? 0.29 : 0.2;
    const leg = (side: number, offset: number) => {
        const a = side * 0.09,
            part = 'leg_' + n + '_' + side;
        s.tube(at(a, 0.51, 0), at(a, 0.21, offset), 0.079, 0.059, uniform, part);
        s.tube(at(a, 0.25, offset), at(a, 0.075, offset - 0.015), 0.061, 0.05, uniform, part);
        s.box(0.13, 0.055, 0.22, p.rubber, x + a, 0.0275, z + offset + 0.035, 0, 0, 0, part);
        s.oval(0.14, 0.13, 0.23, p.rubber, x + a, 0.075, z + offset + 0.035, 0, 0, 0, part);
    };
    leg(-1, -0.07);
    leg(1, 0.08);
    // A single tapered jacket volume joins the hips, shoulders and neck,
    // with an oval-like cross-section instead of stacked cylinder caps.
    const jacket: [number, number][] = [
        [-0.13, 0.46],
        [0.13, 0.46],
        [0.155, 0.51],
        [0.14, 0.6],
        [0.19, 0.75],
        [0.15, 0.8],
        [0.065, 0.825],
        [-0.065, 0.825],
        [-0.15, 0.8],
        [-0.19, 0.75],
        [-0.14, 0.6],
        [-0.155, 0.51],
    ];
    s.loft(
        [-0.115, 0, 0.115].map((depth) => ({
            z: z + depth,
            points: jacket.map(([a, b]): [number, number] => [
                x + a * (depth === 0 ? 1 : 0.74),
                0.645 + (b - 0.645) * (depth === 0 ? 1 : 0.9),
            ]),
        })),
        uniform,
    );
    s.tube(at(0, 0.79, 0), at(0, 0.9, 0), 0.067, 0.065, p.skin);
    s.oval(0.17, 0.21, 0.18, p.skin, x, 0.93, z + 0.02);
    if (s.detail) s.oval(0.042, 0.048, 0.048, p.skin, x, 0.922, z + 0.095);
    if (id === 'militia') {
        s.oval(0.22, 0.095, 0.22, p.cloth, x, 1.015, z + 0.01);
        s.box(0.16, 0.025, 0.1, p.cloth, x, 0.985, z + 0.115);
    } else {
        const helmet = id === 'paratrooper' ? p.cloth : p.steel;
        s.oval(0.23, 0.16, 0.24, helmet, x, 1.005, z + 0.01);
        s.tube(at(0, 0.961, 0.01), at(0, 0.987, 0.01), 0.121, 0.117, helmet);
    }
    s.oval(0.27, 0.32, pack, p.earth, x, 0.69, z - 0.12);
    if (s.detail)
        for (const side of [-1, 1])
            s.box(0.035, 0.19, 0.035, p.earth, x + side * 0.095, 0.71, z + 0.095, -0.12);
    s.tube(at(-0.13, 0.765, 0), at(-0.2, 0.55, 0.1), 0.063, 0.052, uniform);
    s.tube(at(-0.21, 0.59, 0.1), at(-0.07, 0.56, 0.19), 0.052, 0.043, uniform);
    s.tube(at(0.13, 0.765, 0), at(0.19, 0.6, 0.1), 0.065, 0.05, uniform);
    s.tube(at(0.2, 0.62, 0.1), at(0.04, 0.66, 0.2), 0.052, 0.043, uniform);
    s.oval(0.085, 0.075, 0.09, p.skin, x - 0.07, 0.56, z + 0.19);
    s.oval(0.08, 0.075, 0.09, p.skin, x + 0.04, 0.66, z + 0.2);
    // Decorative silhouette only, carried across the chest.
    s.tube(at(-0.21, 0.51, 0.18), at(0.19, 0.745, 0.23), 0.037, 0.022, p.earth);
    s.tube(at(0.13, 0.71, 0.225), at(0.29, 0.805, 0.25), 0.019, 0.013, p.dark);
    if (id === 'mountain') {
        s.tube(at(-0.13, 0.46, -0.2), at(-0.13, 0.98, -0.2), 0.018, 0.012, p.earth);
        s.oval(0.3, 0.105, 0.17, p.cloth, x, 0.88, z - 0.22);
    }
    if (id === 'garrison') s.oval(0.31, 0.09, 0.19, p.cloth, x, 0.86, z - 0.1);
    if (id === 'engineer') {
        s.tube(at(0.13, 0.49, -0.15), at(0.13, 0.84, -0.15), 0.024, 0.019, p.earth);
        s.box(0.11, 0.14, 0.055, p.steel, x + 0.13, 0.52, z - 0.16);
    }
    if (id === 'garrison') s.box(0.16, 0.1, 0.1, p.earth, x - 0.14, 0.51, z - 0.06);
    if (id === 'marine') s.oval(0.18, 0.12, 0.17, p.earth, x, 0.52, z - 0.1);
    if (id === 'paratrooper') s.box(0.17, 0.24, 0.055, p.sand, x, 0.69, z + 0.105);
    if (s.detail) {
        s.box(0.27, 0.035, 0.225, p.earth, x, 0.52, z);
        for (const a of [-0.1, 0.1]) s.box(0.075, 0.085, 0.055, p.earth, x + a, 0.59, z + 0.095);
        s.oval(0.11, 0.16, 0.09, p.cloth, x + 0.12, 0.52, z - 0.09);
    }
}
function tank(s: Sculpt, id: Archetype, preset: TankPreset) {
    const w =
        id === 'light_armor'
            ? 0.75
            : id === 'heavy_armor'
              ? 1.18
              : preset === 'soviet'
                ? 0.93
                : preset === 'american'
                  ? 1.03
                  : 1;
    const l =
        id === 'light_armor'
            ? 1.45
            : id === 'heavy_armor'
              ? 1.93
              : preset === 'german'
                ? 1.85
                : preset === 'soviet'
                  ? 1.65
                  : 1.75;
    const h = id === 'heavy_armor' ? 0.55 : id === 'tank_destroyer' ? 0.31 : 0.4;
    // Lower hull overlaps both running gear assemblies; the sloped armor starts above it.
    s.box(w * 0.88, 0.14, l * 0.81, p.olive, 0, 0.265, 0);
    for (const side of [-1, 1]) {
        const x = side * w * 0.43;
        // Tracks are built as elongated lofts at the sides.
        const rings = [-l / 2, -l * 0.38, l * 0.38, l / 2].map((z, i) => ({
            z,
            points: [
                [-0.12, i === 0 || i === 3 ? 0.12 : 0.015],
                [0.12, i === 0 || i === 3 ? 0.12 : 0.015],
                [0.12, i === 0 || i === 3 ? 0.25 : 0.32],
                [-0.12, i === 0 || i === 3 ? 0.25 : 0.32],
            ].map(([a, b]): [number, number] => [a + x, b]),
        }));
        s.loft(rings, p.rubber, 'body', true);
        const count = s.detail ? 6 : 3;
        for (let i = 0; i < count; i++) {
            const z = -l * 0.33 + (i * l * 0.66) / (count - 1);
            s.tube(
                [x + side * 0.09, 0.165, z],
                [x + side * 0.125, 0.165, z],
                0.115,
                0.115,
                p.steel,
            );
            if (s.detail)
                s.tube(
                    [x + side * 0.12, 0.165, z],
                    [x + side * 0.135, 0.165, z],
                    0.047,
                    0.047,
                    p.olive,
                );
        }
        if (s.detail)
            for (let i = 0; i < 9; i++)
                s.box(
                    0.24,
                    0.018,
                    0.022,
                    p.steel,
                    x,
                    0.319,
                    -l * 0.35 + i * l * 0.0875,
                    0,
                    0,
                    0,
                    'track_' + side,
                );
    }
    s.armor(w * 0.85, h, l * 0.94, 0.27, 0, p.olive);
    const turretY = 0.27 + h;
    if (id === 'tank_destroyer') {
        s.armor(w * 0.86, 0.19, l * 0.68, turretY, -0.1, p.olive, 0.085);
        s.box(0.18, 0.14, 0.14, p.olive, 0, turretY + 0.105, l * 0.23);
        s.tube([0, turretY + 0.11, l * 0.22], [0, turretY + 0.11, l * 0.83], 0.062, 0.026, p.steel);
    } else {
        const tw = w * (preset === 'soviet' ? 0.68 : preset === 'american' ? 0.78 : 0.72),
            tl = l * (preset === 'german' ? 0.48 : 0.4),
            th = id === 'heavy_armor' ? 0.36 : preset === 'american' ? 0.34 : 0.27;
        const rounded = preset === 'soviet' || preset === 'american';
        const tz = -0.06;
        s.tube([0, turretY - 0.018, tz], [0, turretY + 0.035, tz], tw * 0.36, tw * 0.36, p.dark);
        if (rounded) s.oval(tw, th * 1.35, tl, p.olive, 0, turretY + th * 0.42, tz);
        else s.armor(tw, th, tl, turretY, tz, p.olive, 0.11);
        s.box(tw * 0.29, th * 0.4, 0.14, p.olive, 0, turretY + th * 0.45, tz + tl * 0.38);
        s.tube(
            [0, turretY + th * 0.45, tz + tl * 0.34],
            [0, turretY + th * 0.45, l * 0.83],
            0.052,
            0.027,
            p.steel,
        );
        if (s.detail) {
            const roof = turretY + th * (rounded ? 0.97 : 1);
            const hatchX = tw * 0.18;
            s.tube(
                [hatchX, roof - 0.045, tz],
                [hatchX, roof + 0.055, tz],
                tw * 0.14,
                tw * 0.13,
                p.steel,
            );
            s.box(tw * 0.27, 0.06, tl * 0.23, p.olive, -hatchX, roof - 0.015, tz);
        }
    }
    if (s.detail) {
        s.box(w * 0.45, 0.035, l * 0.1, p.dark, 0, turretY - 0.008, -l * 0.27);
        for (const side of [-1, 1])
            s.oval(0.09, 0.085, 0.085, p.sand, side * w * 0.22, 0.27 + h * 0.38, l * 0.465);
    }
}
function truck(s: Sculpt, id: Archetype) {
    const half = id === 'mechanized',
        hq = id === 'hq';
    s.box(0.73, 0.15, 1.64, p.dark, 0, 0.275, 0);
    for (const side of [-1, 1]) {
        for (const z of [0.54, -0.48]) {
            if (half && z < 0) continue;
            s.tube([side * 0.27, 0.2, z], [side * 0.39, 0.2, z], 0.065, 0.065, p.steel);
            s.tube([side * 0.34, 0.2, z], [side * 0.48, 0.2, z], 0.19, 0.19, p.rubber);
            if (s.detail)
                s.tube([side * 0.48, 0.2, z], [side * 0.5, 0.2, z], 0.095, 0.095, p.steel);
        }
        if (half) {
            const x = side * 0.38;
            s.loft(
                [-0.81, -0.7, -0.04, 0.06].map((z, i) => ({
                    z,
                    points: [
                        [x - 0.115, i === 0 || i === 3 ? 0.12 : 0.025],
                        [x + 0.115, i === 0 || i === 3 ? 0.12 : 0.025],
                        [x + 0.115, 0.33],
                        [x - 0.115, 0.33],
                    ] satisfies [number, number][],
                })),
                p.rubber,
                'body',
                true,
            );
            for (let i = 0; i < (s.detail ? 5 : 3); i++) {
                const z = -0.68 + (i * 0.62) / (s.detail ? 4 : 2);
                s.tube([side * 0.42, 0.18, z], [side * 0.51, 0.18, z], 0.11, 0.11, p.steel);
            }
        }
    }
    // Flat cab faces keep the glass inset against solid panels, rather than
    // suspended outside the tapered end rings of an armor loft.
    s.box(0.69, 0.32, 0.53, p.olive, 0, 0.49, 0.54);
    s.box(0.72, 0.49, 0.42, p.olive, 0, 0.575, 0.08);
    s.box(0.76, 0.055, 0.45, p.olive, 0, 0.825, 0.08);
    for (const side of [-1, 1]) {
        s.box(0.26, 0.17, 0.022, p.glass, side * 0.145, 0.7, 0.29);
        s.box(0.022, 0.16, 0.28, p.glass, side * 0.36, 0.7, 0.08);
        if (s.detail) s.box(0.19, 0.055, 0.42, p.olive, side * 0.405, 0.395, 0.54);
    }
    if (half) {
        s.box(0.73, 0.14, 0.86, p.olive, 0, 0.4, -0.5);
        for (const side of [-1, 1]) s.box(0.1, 0.29, 0.86, p.olive, side * 0.315, 0.59, -0.5);
        s.box(0.55, 0.29, 0.09, p.olive, 0, 0.59, -0.885);
        s.box(0.53, 0.035, 0.69, p.dark, 0, 0.475, -0.49);
    } else {
        s.box(0.79, 0.18, 0.94, p.olive, 0, 0.42, -0.51);
        const top = hq ? 0.9 : 0.82;
        const canvas: [number, number][] = [
            [-0.385, 0.48],
            [0.385, 0.48],
            [0.385, top - 0.14],
            [0.25, top],
            [-0.25, top],
            [-0.385, top - 0.14],
        ];
        s.loft(
            [-0.98, -0.04].map((z) => ({ z, points: canvas })),
            hq ? p.cloth : p.sand,
            'body',
            true,
        );
    }
    if (hq) {
        s.box(0.075, 0.08, 0.075, p.steel, 0.34, 0.75, -0.8);
        s.tube([0.34, 0.75, -0.8], [0.34, 1.28, -0.85], 0.013, 0.008, p.dark);
        s.box(0.25, 0.1, 0.025, p.white, 0, 0.68, -0.98);
    }
    if (s.detail) {
        for (const x of [-0.24, 0.24]) s.oval(0.1, 0.1, 0.08, p.sand, x, 0.52, 0.803);
        s.box(0.48, 0.16, 0.025, p.dark, 0, 0.49, 0.806);
        s.box(0.84, 0.055, 0.1, p.steel, 0, 0.32, 0.84);
    }
}
function gun(s: Sculpt, id: Archetype) {
    const aa = id === 'anti_air',
        at = id === 'anti_tank',
        rocket = id === 'rocket_artillery',
        y = aa ? 0.55 : at ? 0.29 : 0.42;
    for (const side of [-1, 1]) {
        s.tube([side * 0.28, 0.23, 0], [side * 0.43, 0.23, 0], 0.23, 0.23, p.rubber);
        s.tube([side * 0.43, 0.23, 0], [side * 0.46, 0.23, 0], 0.16, 0.16, p.steel);
        s.tube([side * 0.13, 0.23, -0.06], [side * 0.34, 0.1, -0.83], 0.055, 0.035, p.olive);
    }
    s.box(0.65, 0.11, 0.15, p.steel, 0, 0.23, 0);
    s.armor(0.55, 0.2, 0.5, 0.2, 0, p.olive);
    // The cradle is structural in both LODs, not an optional detail.
    const cradleY = rocket ? 0.56 : y;
    s.box(
        0.28,
        Math.max(0.1, cradleY - 0.28),
        0.24,
        p.olive,
        0,
        cradleY - Math.max(0.1, cradleY - 0.28) / 2,
        0,
    );
    for (const side of [-1, 1]) s.box(0.12, 0.09, 0.19, p.steel, side * 0.34, 0.045, -0.83);
    if (rocket) {
        s.box(0.58, 0.13, 0.82, p.olive, 0, 0.56, 0.08, -0.31);
        for (let i = 0; i < (s.detail ? 6 : 4); i++) {
            const x = -0.23 + (i * 0.46) / (s.detail ? 5 : 3);
            s.tube([x, 0.515, -0.31], [x, 0.77, 0.48], 0.036, 0.036, p.steel);
        }
    } else {
        s.tube(
            [0, y, 0],
            [0, y + (aa ? 0.7 : 0.07), aa ? 0.57 : at ? 0.94 : 0.8],
            at ? 0.052 : 0.07,
            0.035,
            p.steel,
        );
        s.box(aa ? 0.38 : 0.51, aa ? 0.22 : 0.35, 0.055, p.olive, 0, y + 0.04, 0.1, -0.15);
        if (aa) s.tube([0.09, y, 0], [0.09, y + 0.7, 0.57], 0.045, 0.025, p.steel);
    }
    if (s.detail) s.box(0.37, 0.14, 0.22, p.earth, 0, 0.19, -0.38);
}
function horse(s: Sculpt) {
    s.oval(0.45, 0.49, 1.03, p.earth, 0, 0.65, 0);
    s.oval(0.29, 0.59, 0.39, p.earth, 0, 0.89, 0.36, 0.42);
    s.oval(0.23, 0.27, 0.42, p.earth, 0, 1.1, 0.56, 0.25);
    s.oval(0.2, 0.16, 0.2, p.earth, 0, 1.055, 0.72);
    if (s.detail) s.oval(0.075, 0.36, 0.18, p.dark, 0, 0.96, 0.25, 0.42);
    for (const x of [-0.15, 0.15])
        for (const z of [-0.34, 0.34]) {
            const knee = z < 0 ? z - 0.065 : z + 0.025;
            s.tube([x * 0.65, 0.67, z * 0.83], [x, 0.25, knee], 0.095, 0.045, p.earth);
            s.tube([x, 0.28, knee], [x, 0.055, z + 0.02], 0.045, 0.035, p.earth);
            s.box(0.095, 0.07, 0.14, p.rubber, x, 0.035, z + 0.04);
        }
    s.tube([0, 0.7, -0.41], [0, 0.44, -0.6], 0.065, 0.04, p.dark);
    s.tube([0, 0.46, -0.59], [0, 0.28, -0.67], 0.04, 0.023, p.dark);
    for (const x of [-0.065, 0.065]) s.tube([x, 1.17, 0.5], [x, 1.3, 0.52], 0.035, 0.012, p.earth);
    s.box(0.38, 0.09, 0.4, p.sand, 0, 0.85, -0.08);
    s.oval(0.29, 0.13, 0.34, p.earth, 0, 0.9, -0.08);
    s.oval(0.34, 0.39, 0.23, p.olive, 0, 1.06, -0.06);
    s.tube([0, 1.2, -0.05], [0, 1.31, -0.04], 0.06, 0.055, p.skin);
    s.oval(0.19, 0.23, 0.19, p.skin, 0, 1.33, -0.04);
    s.oval(0.25, 0.16, 0.25, p.steel, 0, 1.42, -0.04);
    for (const x of [-0.17, 0.17]) {
        s.tube([x * 0.35, 0.94, -0.06], [x * 1.25, 0.76, 0.04], 0.08, 0.065, p.olive);
        s.tube([x * 1.25, 0.79, 0.04], [x * 1.45, 0.55, -0.03], 0.064, 0.048, p.dark);
        s.box(0.1, 0.07, 0.15, p.rubber, x * 1.45, 0.55, 0.01);
        s.tube([x * 0.75, 1.17, -0.05], [x, 1.0, 0.13], 0.055, 0.045, p.olive);
        s.tube([x, 1.02, 0.11], [x * 0.65, 1.04, 0.32], 0.045, 0.035, p.olive);
        if (s.detail) {
            s.oval(0.07, 0.07, 0.08, p.skin, x * 0.65, 1.04, 0.32);
            s.tube([x * 0.65, 1.04, 0.32], [x * 0.55, 1.06, 0.68], 0.012, 0.012, p.dark);
        }
    }
}
export function land(s: Sculpt, id: Archetype, preset: TankPreset) {
    if (['light_armor', 'medium_armor', 'heavy_armor', 'tank_destroyer'].includes(id))
        tank(s, id, preset);
    else if (['motorized', 'mechanized', 'hq'].includes(id)) truck(s, id);
    else if (['artillery', 'anti_tank', 'anti_air', 'rocket_artillery'].includes(id)) gun(s, id);
    else if (id === 'cavalry') horse(s);
    else {
        const count = id === 'infantry' ? 2 : 1;
        for (let i = 0; i < count; i++) figure(s, id, (i - (count - 1) / 2) * 0.58, i * 0.18, i);
    }
}
