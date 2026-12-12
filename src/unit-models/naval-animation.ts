import { Matrix4 } from 'three';
import type { ModelPart } from './assets';
import type { Pose } from './pose';

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
    const t = clamp(x);
    return t * t * (3 - 2 * t);
};
const wrap = (x: number) => x - Math.floor(x);
const envelope = (t: number, appear: number, disappear: number, end: number) =>
    smooth(t / appear) * (1 - smooth((t - disappear) / (end - disappear)));

// The transient meshes are authored around model origin. All travel is runtime
// translation, so the exported asset bounds remain those of the ship.
function place(part: ModelPart, x: number, y: number, z: number, scale: number, pitch = 0) {
    return new Matrix4()
        .makeTranslation(x, y, z)
        .multiply(new Matrix4().makeRotationX(pitch))
        .multiply(new Matrix4().makeScale(scale, scale, scale))
        .multiply(part.matrix);
}

export function navalPartPose(
    part: ModelPart,
    phase: number,
    pose: Pose,
    enabled: boolean,
    id: string,
    combatWeight: number,
): Matrix4 | undefined {
    const weight = enabled && pose === 'combat' ? clamp(combatWeight) : 0;
    if (id === 'carrier' && part.name.startsWith('naval_carrier_')) {
        const ready = part.name.includes('_ready');
        const t = ready || weight === 0 ? 0 : wrap(phase / 6);
        const run = clamp((t - 0.13) / 0.51);
        const airborne = clamp((t - 0.64) / 0.28);
        const reset = t >= 0.92;
        const z = reset ? -1.15 : -1.15 + 2.58 * run * run + 1.0 * airborne;
        const climb = reset ? 0 : 0.9 * airborne * airborne;
        const pitch = reset ? 0 : -0.24 * smooth((t - 0.64) / 0.09);
        const matrix = place(
            part,
            0.02,
            0.427 + climb,
            z,
            reset ? 1.52 : 1.52 + 0.38 * smooth(airborne),
            pitch,
        );
        if (part.name.endsWith('_propeller'))
            matrix
                .multiply(new Matrix4().makeTranslation(0, 0.017, 0.116))
                .multiply(new Matrix4().makeRotationZ(t * Math.PI * 2 * 72))
                .multiply(new Matrix4().makeTranslation(0, -0.017, -0.116));
        return matrix;
    }
    if (id !== 'submarine') return undefined;
    const t = wrap(phase / 5);
    if (part.name === 'naval_sub_torpedo') {
        const scale = weight * envelope(t, 0.12, 0.62, 0.82);
        if (!scale) return place(part, 0, 0, 0, 0.00001);
        // A symbolic surface-visible projectile, not a physical water simulation.
        return place(part, 0, 0.065, 1.13 + 1.9 * t, Math.max(0.00001, 1.25 * scale));
    }
    const bubble = /^naval_sub_bubble_([0-3])$/.exec(part.name);
    if (!bubble) return undefined;
    const index = Number(bubble[1]);
    const age = t - 0.075 * (index + 1);
    const scale = weight * envelope(age, 0.07, 0.48, 0.65);
    if (!scale) return place(part, 0, 0, 0, 0.00001);
    const side = index % 2 === 0 ? -1 : 1;
    return place(
        part,
        side * (0.04 + 0.06 * age),
        0.035 + 0.13 * age,
        1.17 + 1.45 * age,
        scale * (0.75 + 0.5 * age),
    );
}

// Dithered alpha is consumed by both map and studio; no shared material
// opacity is mutated per instance. The two deck aircraft swap only at alpha 0.
export function navalOpacity(name: string, phase: number, weight: number) {
    if (name.startsWith('naval_carrier_ready')) return 1 - weight;
    if (name.startsWith('naval_carrier_launch')) {
        const t = wrap(phase / 6);
        return weight * (t >= 0.92 ? smooth((t - 0.92) / 0.08) : 1 - smooth((t - 0.77) / 0.15));
    }
    if (name === 'naval_sub_torpedo') return weight * envelope(wrap(phase / 5), 0.12, 0.62, 0.82);
    const bubble = /^naval_sub_bubble_([0-3])$/.exec(name);
    if (bubble)
        return (
            weight * envelope(wrap(phase / 5) - 0.075 * (Number(bubble[1]) + 1), 0.07, 0.48, 0.65)
        );
    return 1;
}
