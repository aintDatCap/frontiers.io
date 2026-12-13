import { cavalryBlenderPartPose } from './cavalry-blender-pose';
import { Matrix4, Vector3, Quaternion } from 'three';
import { figurePartPose } from './figure-animation';
import { navalPartPose, navalOpacity } from './naval-animation';
import { loopSample, smoothWeight, type AnimationSample } from './animation-state';
import type { ModelPart, ModelAsset } from './assets';

export type Pose = 'idle' | 'move' | 'combat';
const TAU = Math.PI * 2;
const wrap = (v: number) => v - Math.floor(v);
// Match the backward stance velocity at both swing boundaries.
const swing = (t: number, stride: number) =>
    stride * (-1 + 2 * t * t * (3 - 2 * t)) -
    ((2 * stride * 0.4) / 0.6) * t * (1 - t) * (1 - 2 * t);
export const figureHip = 0.55;
export const figureKnee = 0.32;
export const figureAnkle = 0.09;
const length = figureHip - figureKnee;
// Only the experimental Blender figure opts into this shorter bind anatomy.
export const prototypeLegScale = 0.96;
export const prototypeHipOffset = (figureHip - figureAnkle) * (1 - prototypeLegScale);

export function isFigure(id: string) {
    return [
        'infantry',
        'militia',
        'garrison',
        'mountain',
        'paratrooper',
        'marine',
        'engineer',
    ].includes(id);
}
export function cycleSeconds(id: string, pose: Pose) {
    if (pose === 'combat' && id === 'carrier') return 6;
    if (pose === 'combat' && id === 'submarine') return 5;
    if (pose === 'combat') return isFigure(id) ? 1.35 : id === 'cavalry' ? 1.5 : 1.7;
    return id === 'cavalry' ? 0.82 : isFigure(id) ? 1.04 : 1.15;
}

// Smooth pulse with a recovery interval; exactly zero at the cycle seam.
export function combatPulse(cycle: number) {
    const p = wrap(cycle);
    return p < 0.12 ? Math.sin((Math.PI * p) / 0.12) ** 2 : 0;
}
export function shotCycle(phase: number, id: string) {
    return phase / cycleSeconds(id, 'combat') - 0.12;
}
type Joint = { y: number; z: number };
export type LegSample = { hip: Joint; knee: Joint; ankle: Joint; planted: boolean; pitch: number };
function footMotion(cycle: number, side: number) {
    const p = wrap(cycle + (side < 0 ? 0.5 : 0));
    const planted = p < 0.6;
    const t = planted ? p / 0.6 : (p - 0.6) / 0.4;
    const stride = 0.145;
    const z = planted ? stride * (1 - 2 * t) : swing(t, stride);
    const lift = planted ? 0 : 0.085 * Math.sin(Math.PI * t) ** 2;
    return { z, lift, planted, t };
}
export function figureRoot(cycle: number, pose: Pose, legScale = 1) {
    const height = (y: number) => figureAnkle + (y - figureAnkle) * legScale;
    if (pose === 'idle') return { y: height(figureHip), lean: 0 };
    if (pose === 'combat')
        return { y: height(0.495), lean: 0.13 - 0.045 * combatPulse(cycle - 0.12) };
    // Extend the stance leg almost fully without exceeding the two-link reach.
    const reach = 2 * length * legScale - 0.004;
    const maxY = Math.min(
        ...[-1, 1].map((side) => {
            const foot = footMotion(cycle, side);
            return figureAnkle + foot.lift + Math.sqrt(reach * reach - foot.z * foot.z);
        }),
    );
    return { y: Math.min(maxY, height(0.535 - 0.009 * Math.cos(cycle * TAU * 2))), lean: 0.045 };
}
export function figureLeg(cycle: number, side: number, pose: Pose, legScale = 1): LegSample {
    const root = figureRoot(cycle, pose, legScale);
    const foot = footMotion(cycle, side);
    const planted = pose !== 'move' || foot.planted;
    const t = foot.t;
    const z = pose === 'idle' ? 0 : pose === 'combat' ? side * 0.12 : foot.z;
    const lift = pose === 'move' ? foot.lift : 0;
    const hip = { y: root.y, z: 0 };
    const ankle = { y: figureAnkle + lift, z };
    const dy = ankle.y - hip.y,
        dz = ankle.z - hip.z;
    const d = Math.hypot(dy, dz);
    const bend = Math.sqrt(Math.max(0, (length * legScale) ** 2 - (d * d) / 4));
    const knee = {
        y: (hip.y + ankle.y) / 2 + (dz / d) * bend,
        z: (hip.z + ankle.z) / 2 - (dy / d) * bend,
    };
    return {
        hip,
        knee,
        ankle,
        planted,
        pitch:
            pose === 'move' && !planted ? 0.24 * Math.sin(t * TAU) * Math.sin(Math.PI * t) ** 2 : 0,
    };
}
function horseHeight(cycle: number, pose: Pose) {
    return pose === 'move'
        ? 0.665 - 0.008 * Math.cos(cycle * TAU * 2)
        : pose === 'combat'
          ? 0.66
          : 0.7;
}
function horseLeg(cycle: number, side: number, front: boolean, pose: Pose): LegSample {
    const z0 = front ? 0.31 : -0.31;
    const p = wrap(cycle + (side < 0 ? 0.5 : 0) + (front ? 0.25 : 0));
    const planted = pose !== 'move' || p < 0.6;
    const t = planted ? p / 0.6 : (p - 0.6) / 0.4;
    const stride = 0.14;
    const z =
        pose === 'combat'
            ? front
                ? 0.1
                : -0.07
            : planted
              ? stride * (1 - 2 * t)
              : swing(t, stride);
    const lift = pose === 'move' && !planted ? 0.105 * Math.sin(Math.PI * t) ** 2 : 0;
    const hip = { y: horseHeight(cycle, pose), z: z0 };
    const ankle = { y: 0.07 + lift, z: z0 + z };
    const dy = ankle.y - hip.y,
        dz = ankle.z - hip.z,
        d = Math.hypot(dy, dz);
    const bend = Math.sqrt(Math.max(0, 0.315 ** 2 - (d * d) / 4)) * (front ? -1 : 1);
    const knee = {
        y: (hip.y + ankle.y) / 2 + (dz / d) * bend,
        z: (hip.z + ankle.z) / 2 - (dy / d) * bend,
    };
    return {
        hip,
        knee,
        ankle,
        planted,
        pitch:
            pose === 'move' && !planted ? 0.25 * Math.sin(t * TAU) * Math.sin(Math.PI * t) ** 2 : 0,
    };
}

function translate(y: number, z: number) {
    return new Matrix4().makeTranslation(0, y, z);
}
function segment(from: Joint, to: Joint, bind: number, bindZ = 0) {
    const angle = Math.atan2(from.z - to.z, from.y - to.y);
    return translate(from.y, from.z)
        .multiply(new Matrix4().makeRotationX(angle))
        .multiply(translate(-bind, -bindZ));
}
function loopPartPose(
    part: ModelPart,
    phase: number,
    pose: Pose,
    enabled: boolean,
    id = 'infantry',
) {
    const result = part.matrix.clone();
    if (!enabled || pose === 'idle') return result;
    const cycle = phase / cycleSeconds(id, pose);
    if (part.name === 'horse_body')
        return translate(horseHeight(cycle, pose) - 0.7, 0).multiply(result);
    const horse = /^horse_(front|rear)_(-?1)_(thigh|shin|foot)$/.exec(part.name);
    if (horse) {
        const front = horse[1] === 'front',
            z = front ? 0.31 : -0.31;
        const sample = horseLeg(cycle, Number(horse[2]), front, pose);
        return (
            horse[3] === 'thigh'
                ? segment(sample.hip, sample.knee, 0.7, z)
                : horse[3] === 'shin'
                  ? segment(sample.knee, sample.ankle, 0.385, z)
                  : translate(sample.ankle.y, sample.ankle.z)
                        .multiply(new Matrix4().makeRotationX(sample.pitch))
                        .multiply(translate(-0.07, -z))
        ).multiply(result);
    }
    if (part.name.startsWith('recoil_') && pose === 'combat') {
        const kick = combatPulse(shotCycle(phase, id));
        const up = part.name === 'recoil_up';
        return translate(up ? -0.025 * kick : 0, -0.04 * kick).multiply(result);
    }
    const center = part.center.clone().applyMatrix4(part.matrix);
    const rot = new Matrix4();
    if (part.name.startsWith('prop_')) rot.makeRotationZ(cycle * TAU * 6);
    else if (part.name.startsWith('wheel_') && pose === 'move') rot.makeRotationX(cycle * TAU);
    else return result;
    return new Matrix4()
        .makeTranslation(center.x, center.y, center.z)
        .multiply(rot)
        .multiply(new Matrix4().makeTranslation(-center.x, -center.y, -center.z))
        .multiply(result);
}
function loopBodyPose(kind: string, phase: number, pose: Pose, enabled: boolean, id = '') {
    const result = new Matrix4();
    if (!enabled || pose === 'idle' || isFigure(id)) return result;
    const cycle = phase / cycleSeconds(id, pose);
    const wave = Math.sin(cycle * TAU);
    if (pose === 'combat') {
        const kick = combatPulse(shotCycle(phase, id));
        if (kind === 'air')
            return result
                .makeRotationZ(0.16 * wave)
                .multiply(new Matrix4().makeRotationX(-0.035 * kick));
        if (kind === 'naval')
            return result.makeRotationZ(
                0.025 * wave + (id === 'carrier' || id === 'submarine' ? 0 : 0.025 * kick),
            );
        if (kind === 'hq' || id === 'motorized' || id === 'mechanized' || id === 'cavalry')
            return result;
        return result;
    }
    if (kind === 'air') return result.makeRotationZ(wave * 0.065);
    if (kind === 'naval') return result.makeRotationZ(wave * 0.018);
    if (kind === 'land' || kind === 'hq') return result;
    return result;
}

// Interpolate rigid transforms without shearing or changing their scale.
function blend(a: Matrix4, b: Matrix4, t: number) {
    if (t <= 0) return a;
    if (t >= 1) return b;
    const pa = new Vector3(),
        pb = new Vector3(),
        qa = new Quaternion(),
        qb = new Quaternion(),
        sa = new Vector3(),
        sb = new Vector3();
    a.decompose(pa, qa, sa);
    b.decompose(pb, qb, sb);
    return a.compose(pa.lerp(pb, t), qa.slerp(qb, t), sa.lerp(sb, t));
}
function blendPoses(
    idle: Matrix4,
    move: () => Matrix4,
    combat: () => Matrix4,
    sample: AnimationSample,
) {
    const c = sample.combatWeight,
        m = sample.moveWeight;
    const base = m > 0 && c < 1 ? blend(idle, move(), m / (1 - c)) : idle;
    return c > 0 ? blend(base, combat(), c) : base;
}
export function partPose(
    part: ModelPart,
    phase: number,
    pose: Pose,
    enabled: boolean,
    id = 'infantry',
    sample = loopSample(phase, pose),
) {
    const state = enabled ? sample : loopSample(0, 'idle');
    const special =
        cavalryBlenderPartPose(part, state, enabled) ??
        figurePartPose(part, phase, pose, enabled, id, state.combatWeight, state) ??
        navalPartPose(
            part,
            state.combatPhase,
            state.combatWeight > 0 ? 'combat' : 'idle',
            enabled,
            id,
            state.combatWeight,
        );
    if (special) return special;
    // Rotate around the actual axle; interpolating translated wheel matrices
    // would move the axle itself when a vehicle stops.
    if (part.name.startsWith('wheel_'))
        return loopPartPose(part, state.wheelPhase, 'move', true, id);
    return blendPoses(
        part.matrix.clone(),
        () => loopPartPose(part, state.motionPhase, 'move', true, id),
        () => loopPartPose(part, state.combatPhase, 'combat', true, id),
        state,
    );
}
export function bodyPose(
    kind: string,
    phase: number,
    pose: Pose,
    enabled: boolean,
    id = '',
    sample = loopSample(phase, pose),
) {
    if (!enabled) return new Matrix4();
    return blendPoses(
        new Matrix4(),
        () => loopBodyPose(kind, sample.motionPhase, 'move', true, id),
        () => loopBodyPose(kind, sample.combatPhase, 'combat', true, id),
        sample,
    );
}
export function hasPartOpacity(name: string) {
    return name.startsWith('naval_') || name.includes('fig_dismount_');
}
export function partOpacity(part: ModelPart, sample: AnimationSample, enabled: boolean) {
    const weight = enabled ? sample.combatWeight : 0;
    if (part.name.includes('fig_dismount_')) return smoothWeight(weight / 0.1);
    return navalOpacity(part.name, sample.combatPhase, weight);
}
export type CombatCue = {
    kind: 'flash' | 'smoke';
    position: Vector3;
    direction: Vector3;
    size: Vector3;
    color: number;
};
// The exported generator records visual anchors on moving parts. Transform
// those anchors with the same pose as the mesh, never estimate a muzzle from bounds.
export function combatCues(
    asset: ModelAsset,
    phase: number,
    sample = loopSample(phase, 'combat'),
): CombatCue[] {
    const { id, bounds, combatAnchors } = asset.entry;
    if (asset.entry.key.startsWith('cavalry-blender-')) return [];
    if (sample.combatWeight < 0.85 || id === 'carrier' || id === 'submarine') return [];
    const p = wrap(shotCycle(sample.combatPhase, id));
    const smokeT = (p - 0.05) / 0.42;
    const smoke = smokeT > 0 && smokeT < 1 ? Math.sin(Math.PI * smokeT) ** 0.65 : 0;
    const extent = Math.max(...bounds.size);
    const result: CombatCue[] = [];
    const size = extent * (isFigure(id) ? 0.052 : asset.entry.category === 'air' ? 0.047 : 0.065);
    const anchors = combatAnchors ?? [];
    for (const [i, anchor] of anchors.slice(0, 2).entries()) {
        const p = wrap(
            shotCycle(sample.combatPhase, id) +
                (isFigure(id) || id === 'motorized' || id === 'mechanized' ? i * 0.42 : 0),
        );
        const pulse = combatPulse(p);
        const smokeT = (p - 0.05) / 0.42;
        const smoke = smokeT > 0 && smokeT < 1 ? Math.sin(Math.PI * smokeT) ** 0.65 : 0;
        const part = asset.parts.find((part) => part.name === anchor.part);
        if (!part || (part.name.includes('fig_dismount_') && sample.combatWeight < 0.98)) continue;
        const matrix = partPose(part, phase, 'combat', true, id, sample);
        const point = new Vector3(...anchor.position).applyMatrix4(matrix);
        const direction = new Vector3(...anchor.direction).transformDirection(matrix);
        if (pulse > 0.025) {
            const r = size * (0.6 + 0.7 * pulse);
            result.push({
                kind: 'flash',
                position: point.clone().addScaledVector(direction, r * 0.65),
                direction: direction.clone(),
                size: new Vector3(r * 0.62, r * 0.62, r * 1.65),
                color: 0xffc15b,
            });
        }
        if (smoke > 0.02) {
            const r = size * (0.75 + smokeT * 1.2) * smoke;
            const pos = point.clone().addScaledVector(direction, size * (0.5 + 2.2 * smokeT));
            pos.y += size * smokeT * 1.4;
            result.push({
                kind: 'smoke',
                position: pos,
                direction: new Vector3(0, 0, 1),
                size: new Vector3(r, r * 0.75, r),
                color: 0xb8b1a3,
            });
        }
    }
    // Unarmed/support silhouettes react to nearby combat, rather than producing
    // a fictitious shot. The transient puff is symbolic, not a casualty indicator.
    if (!anchors.length && smoke > 0.02 && id !== 'motorized' && id !== 'mechanized') {
        const r = size * 1.7 * smoke;
        result.push({
            kind: 'smoke',
            position: new Vector3(
                bounds.max[0] * 0.75,
                Math.max(0.06, bounds.min[1]) + size * (0.5 + smokeT),
                bounds.max[2] * 0.25,
            ),
            direction: new Vector3(0, 0, 1),
            size: new Vector3(r, r * 0.8, r),
            color: 0x9a8d7a,
        });
    }
    return result;
}
export function cueMatrix(cue: CombatCue) {
    return new Matrix4().compose(
        cue.position,
        new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), cue.direction),
        cue.size,
    );
}
