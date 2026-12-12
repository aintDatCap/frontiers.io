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
        s.tube(at(a, 0.46, 0), at(a, 0.23, offset), 0.077, 0.065, uniform, part);
        s.tube(at(a, 0.23, offset), at(a, 0.075, offset - 0.015), 0.064, 0.05, uniform, part);
        s.oval(0.14, 0.11, 0.25, p.rubber, x + a, 0.062, z + offset + 0.04, 0, 0, 0, part);
    };
    leg(-1, -0.07);
    leg(1, 0.08);
    s.tube(at(0, 0.47, 0), at(0, 0.78, 0), 0.132, 0.167, uniform);
    s.oval(0.34, 0.16, 0.22, uniform, x, 0.77, z);
    s.tube(at(0, 0.82, 0), at(0, 0.89, 0), 0.067, 0.065, p.skin);
    s.oval(0.17, 0.21, 0.18, p.skin, x, 0.93, z + 0.02);
    if (s.detail) s.oval(0.055, 0.058, 0.065, p.skin, x, 0.922, z + 0.111);
    s.oval(
        0.225,
        id === 'paratrooper' ? 0.17 : 0.15,
        0.235,
        id === 'militia' ? p.cloth : p.steel,
        x,
        1.015,
        z,
    );
    if (s.detail) s.oval(0.25, 0.035, 0.25, p.steel, x, 0.96, z);
    s.oval(0.26, 0.32, pack, p.earth, x, 0.69, z - 0.15);
    s.tube(at(-0.15, 0.77, 0), at(-0.21, 0.57, 0.1), 0.063, 0.052, uniform);
    s.tube(at(-0.21, 0.57, 0.1), at(-0.07, 0.56, 0.19), 0.052, 0.043, uniform);
    s.tube(at(0.15, 0.77, 0), at(0.19, 0.63, 0.1), 0.065, 0.05, uniform);
    s.tube(at(0.19, 0.63, 0.1), at(0.04, 0.66, 0.2), 0.052, 0.043, uniform);
    s.oval(0.085, 0.075, 0.09, p.skin, x - 0.07, 0.56, z + 0.19);
    s.oval(0.08, 0.075, 0.09, p.skin, x + 0.04, 0.66, z + 0.2);
    // Decorative silhouette only, carried across the chest.
    s.box(0.055, 0.06, 0.33, p.earth, x - 0.052, 0.62, z + 0.21, 0, Math.PI / 2, -0.44);
    s.tube(at(-0.11, 0.58, 0.21), at(0.24, 0.76, 0.24), 0.025, 0.016, p.earth);
    s.tube(at(0.19, 0.74, 0.24), at(0.32, 0.81, 0.26), 0.018, 0.012, p.dark);
    if (id === 'mountain') {
        s.tube(at(-0.2, 0.46, -0.2), at(-0.2, 0.98, -0.2), 0.018, 0.012, p.earth);
        s.oval(0.3, 0.105, 0.17, p.cloth, x, 0.88, z - 0.22);
    }
    if (id === 'militia') {
        s.oval(0.23, 0.075, 0.22, p.cloth, x, 1.04, z);
        s.oval(0.18, 0.06, 0.1, p.cloth, x, 0.99, z + 0.12);
    }
    if (id === 'garrison') s.oval(0.31, 0.09, 0.19, p.cloth, x, 0.86, z - 0.1);
    if (id === 'engineer') s.box(0.11, 0.38, 0.07, p.steel, x + 0.19, 0.68, z - 0.17, 0, 0, 0.2);
    if (id === 'garrison') s.box(0.16, 0.1, 0.1, p.earth, x - 0.14, 0.51, z - 0.06);
    if (id === 'marine') s.oval(0.18, 0.12, 0.17, p.earth, x, 0.49, z - 0.12);
    if (id === 'paratrooper') s.box(0.17, 0.24, 0.055, p.sand, x, 0.69, z + 0.12);
    if (s.detail) {
        s.box(0.27, 0.035, 0.225, p.earth, x, 0.52, z);
        for (const a of [-0.1, 0.1]) s.box(0.075, 0.085, 0.055, p.earth, x + a, 0.59, z + 0.12);
        s.oval(0.11, 0.16, 0.09, p.cloth, x + 0.16, 0.5, z - 0.11);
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
    for (const side of [-1, 1]) {
        const x = side * w * 0.43;
        // Tracks are built as elongated lofts at the sides.
        const rings = [-l / 2, -l * 0.38, l * 0.38, l / 2].map((z, i) => ({
            z,
            points: [
                [-0.12, 0.1],
                [0.12, 0.1],
                [0.12, 0.3],
                [-0.12, 0.3],
            ].map(([a, b]) => [a + x, b + (i === 0 || i === 3 ? 0.04 : 0)] as [number, number]),
        }));
        s.loft(rings, p.rubber);
        const count = s.detail ? 6 : 3;
        for (let i = 0; i < count; i++) {
            const z = -l * 0.35 + (i * l * 0.7) / (count - 1);
            s.tube([x + side * 0.09, 0.18, z], [x + side * 0.125, 0.18, z], 0.114, 0.114, p.steel);
            if (s.detail)
                s.tube(
                    [x + side * 0.125, 0.18, z],
                    [x + side * 0.135, 0.18, z],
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
                    0.34,
                    -l * 0.4 + i * l * 0.1,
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
        s.tube([0, turretY + 0.16, 0.22], [0, turretY + 0.16, l * 0.83], 0.062, 0.026, p.steel);
    } else {
        const tw = w * (preset === 'soviet' ? 0.68 : preset === 'american' ? 0.78 : 0.72),
            tl = l * (preset === 'german' ? 0.48 : 0.4),
            th = id === 'heavy_armor' ? 0.36 : preset === 'american' ? 0.34 : 0.27;
        if (preset === 'soviet' || preset === 'american')
            s.oval(tw, th * 1.35, tl, p.olive, 0, turretY + th * 0.42, -0.07);
        else s.armor(tw, th, tl, turretY, -0.06, p.olive, 0.11);
        s.tube(
            [0, turretY + th * 0.52, tl * 0.35],
            [0, turretY + th * 0.52, l * 0.83],
            0.052,
            0.027,
            p.steel,
        );
        if (s.detail) {
            s.tube([0.13, turretY + th, 0.0], [0.13, turretY + th + 0.06, 0], 0.1, 0.09, p.steel);
            s.box(0.2, 0.04, 0.16, p.olive, -0.13, turretY + th, 0.03);
        }
    }
    if (s.detail) {
        s.box(0.48, 0.04, 0.2, p.dark, 0, turretY + 0.015, -l * 0.34);
        for (const x of [-0.28, 0.28]) s.oval(0.1, 0.09, 0.09, p.sand, x, 0.48, l * 0.45);
    }
}
function truck(s: Sculpt, id: Archetype) {
    const half = id === 'mechanized',
        hq = id === 'hq';
    s.armor(0.73, 0.18, 1.64, 0.2, 0, p.dark);
    for (const side of [-1, 1]) {
        for (const z of [0.54, -0.48]) {
            if (half && z < 0) continue;
            s.tube([side * 0.34, 0.2, z], [side * 0.48, 0.2, z], 0.19, 0.19, p.rubber);
            if (s.detail)
                s.tube([side * 0.48, 0.2, z], [side * 0.5, 0.2, z], 0.095, 0.095, p.steel);
        }
        if (half) {
            s.box(0.21, 0.3, 0.83, p.rubber, side * 0.38, 0.19, -0.37);
            for (let i = 0; i < (s.detail ? 5 : 3); i++) {
                const z = -0.68 + (i * 0.62) / (s.detail ? 4 : 2);
                s.tube([side * 0.42, 0.18, z], [side * 0.51, 0.18, z], 0.11, 0.11, p.steel);
            }
        }
    }
    s.armor(0.69, 0.33, 0.53, 0.35, 0.54, p.olive);
    s.armor(0.72, 0.49, 0.42, 0.35, 0.08, p.olive);
    s.box(0.55, 0.17, 0.025, p.glass, 0, 0.7, 0.285);
    s.box(0.025, 0.16, 0.28, p.glass, 0.365, 0.69, 0.08);
    s.box(0.025, 0.16, 0.28, p.glass, -0.365, 0.69, 0.08);
    if (half) {
        s.armor(0.73, 0.39, 0.86, 0.35, -0.5, p.olive);
        s.box(0.49, 0.04, 0.56, p.dark, 0, 0.75, -0.5);
    } else {
        s.armor(0.79, 0.18, 0.94, 0.33, -0.51, p.olive);
        s.oval(0.79, hq ? 0.53 : 0.43, 0.97, hq ? p.cloth : p.sand, 0, 0.64, -0.51);
    }
    if (hq) {
        s.tube([0.28, 0.75, -0.8], [0.28, 1.28, -0.85], 0.013, 0.008, p.dark);
        s.box(0.25, 0.1, 0.025, p.white, 0, 0.68, -0.96);
    }
    if (s.detail) {
        for (const x of [-0.24, 0.24]) s.oval(0.1, 0.1, 0.08, p.sand, x, 0.52, 0.83);
        s.box(0.48, 0.16, 0.025, p.dark, 0, 0.49, 0.83);
        s.box(0.84, 0.055, 0.1, p.steel, 0, 0.31, 0.89);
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
    s.armor(0.55, 0.2, 0.5, 0.2, 0, p.olive);
    if (rocket) {
        s.box(0.58, 0.13, 0.78, p.olive, 0, 0.56, 0.08, -0.28);
        for (let i = 0; i < (s.detail ? 6 : 4); i++) {
            const x = -0.23 + (i * 0.46) / (s.detail ? 5 : 3);
            s.tube([x, 0.5, -0.27], [x, 0.75, 0.5], 0.036, 0.036, p.steel);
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
        if (aa) s.tube([0.12, y, 0], [0.12, y + 0.7, 0.57], 0.045, 0.025, p.steel);
    }
    if (s.detail) s.box(0.25, 0.14, 0.22, p.earth, 0, 0.14, -0.38);
}
function horse(s: Sculpt) {
    s.oval(0.42, 0.52, 1.03, p.earth, 0, 0.65, 0);
    s.oval(0.25, 0.49, 0.36, p.earth, 0, 0.94, 0.42, -0.4);
    s.oval(0.23, 0.24, 0.4, p.earth, 0, 1.13, 0.58, -0.2);
    for (const x of [-0.15, 0.15])
        for (const z of [-0.34, 0.34]) {
            s.tube([x, 0.54, z], [x, 0.25, z - 0.055], 0.075, 0.045, p.earth);
            s.tube([x, 0.25, z - 0.055], [x, 0.06, z + 0.02], 0.042, 0.035, p.dark);
            s.oval(0.095, 0.1, 0.14, p.rubber, x, 0.055, z + 0.04);
        }
    s.tube([0, 0.78, -0.46], [0, 0.28, -0.67], 0.075, 0.025, p.dark);
    for (const x of [-0.07, 0.07]) s.tube([x, 1.19, 0.56], [x, 1.33, 0.55], 0.04, 0.012, p.earth);
    s.oval(0.34, 0.39, 0.23, p.olive, 0, 1.06, -0.06);
    s.oval(0.19, 0.23, 0.19, p.skin, 0, 1.35, -0.04);
    s.oval(0.25, 0.16, 0.25, p.steel, 0, 1.42, -0.04);
    for (const x of [-0.17, 0.17]) {
        s.tube([0, 0.92, -0.06], [x, 0.78, 0.02], 0.08, 0.065, p.olive);
        s.tube([x, 0.78, 0.02], [x, 0.58, -0.05], 0.065, 0.05, p.dark);
        s.tube([x, 1.16, -0.05], [x * 0.65, 1.0, 0.37], 0.055, 0.035, p.olive);
    }
    if (s.detail) s.box(0.43, 0.08, 0.42, p.sand, 0, 0.87, -0.08);
}
export function land(s: Sculpt, id: Archetype, preset: TankPreset) {
    if (['light_armor', 'medium_armor', 'heavy_armor', 'tank_destroyer'].includes(id))
        tank(s, id, preset);
    else if (['motorized', 'mechanized', 'hq'].includes(id)) truck(s, id);
    else if (['artillery', 'anti_tank', 'anti_air', 'rocket_artillery'].includes(id)) gun(s, id);
    else if (id === 'cavalry') horse(s);
    else {
        const count = id === 'infantry' ? 2 : 1;
        for (let i = 0; i < count; i++) figure(s, id, (i - (count - 1) / 2) * 0.49, i * 0.12, i);
    }
}
