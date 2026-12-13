import { Matrix4 } from 'three';
import type { ModelPart } from './assets';
import type { AnimationSample } from './animation-state';

type Joint = { y: number; z: number };
const tau = Math.PI * 2;
const wrap = (n: number) => n - Math.floor(n);
const strideSeconds = 0.82;
const combatSeconds = 1.5;

export function cavalryBind(front: boolean) {
    return {
        hip: { y: 0.76, z: front ? 0.3 : -0.34 },
        knee: { y: front ? 0.415 : 0.4, z: front ? 0.33 : -0.43 },
        ankle: { y: 0.075, z: front ? 0.29 : -0.35 },
    };
}

const distance = (a: Joint, b: Joint) => Math.hypot(a.y - b.y, a.z - b.z);
const translate = (y: number, z = 0) => new Matrix4().makeTranslation(0, y, z);

// Diagonal paired, grounded stylized trot. Solve after interpolating foot
// targets rather than interpolating separate bone matrices at transitions.
export function cavalryRoot(state: AnimationSample) {
    const cycle = state.wheelPhase / strideSeconds;
    return (
        (-0.036 + 0.012 * Math.cos(cycle * tau * 2)) * state.moveWeight - 0.025 * state.combatWeight
    );
}

export function cavalryLeg(front: boolean, left: boolean, state: AnimationSample) {
    const bind = cavalryBind(front);
    const cycle = state.wheelPhase / strideSeconds;
    const p = wrap(cycle + (front === left ? 0 : 0.5));
    const stance = 0.62;
    const planted = p < stance;
    const t = planted ? p / stance : (p - stance) / (1 - stance);
    const stride = 0.115;
    // Cubic swing with velocity matched to stance at both ends.
    const slope = (-2 * stride * (1 - stance)) / stance;
    const offset = planted
        ? stride * (1 - 2 * t)
        : stride * (-1 + 6 * t * t - 4 * t * t * t) + slope * t * (1 - t) * (1 - 2 * t);
    const lift = planted ? 0 : 0.095 * Math.sin(Math.PI * t) ** 2;
    const hip = { y: bind.hip.y + cavalryRoot(state), z: bind.hip.z };
    const ankle = {
        y: bind.ankle.y + lift * state.moveWeight,
        z: bind.ankle.z + offset * state.moveWeight + (front ? 0.045 : -0.045) * state.combatWeight,
    };
    const a = distance(bind.hip, bind.knee);
    const b = distance(bind.knee, bind.ankle);
    const dy = ankle.y - hip.y;
    const dz = ankle.z - hip.z;
    const d = Math.hypot(dy, dz);
    const along = (a * a - b * b + d * d) / (2 * d);
    const bend = Math.sqrt(Math.max(0, a * a - along * along)) * (front ? 1 : -1);
    const knee = {
        y: hip.y + (dy * along) / d + (dz * bend) / d,
        z: hip.z + (dz * along) / d - (dy * bend) / d,
    };
    return {
        hip,
        knee,
        ankle,
        planted: planted || state.moveWeight === 0,
        pitch: planted ? 0 : 0.18 * Math.sin(Math.PI * t) ** 2 * state.moveWeight,
    };
}

function segment(from: Joint, to: Joint, originalFrom: Joint, originalTo: Joint) {
    const angle =
        Math.atan2(from.z - to.z, from.y - to.y) -
        Math.atan2(originalFrom.z - originalTo.z, originalFrom.y - originalTo.y);
    return translate(from.y, from.z)
        .multiply(new Matrix4().makeRotationX(angle))
        .multiply(translate(-originalFrom.y, -originalFrom.z));
}

function rotateAround(x: number, y: number, z: number, rotation: Matrix4) {
    return new Matrix4()
        .makeTranslation(x, y, z)
        .multiply(rotation)
        .multiply(new Matrix4().makeTranslation(-x, -y, -z));
}

export function cavalryBlenderPartPose(part: ModelPart, state: AnimationSample, enabled: boolean) {
    if (!part.name.startsWith('cavb_')) return undefined;
    if (!enabled) return part.matrix.clone();
    const root = translate(cavalryRoot(state));
    if (part.name === 'cavb_body' || part.name === 'cavb_reins') return root.multiply(part.matrix);
    // Rider follows the saddle with a small independent forward inclination.
    const stride = state.wheelPhase / strideSeconds;
    const inclination =
        (0.045 + 0.035 * Math.sin(stride * tau * 2)) * state.moveWeight + 0.1 * state.combatWeight;
    const rider = root
        .clone()
        .multiply(rotateAround(0, 0.955, -0.045, new Matrix4().makeRotationX(inclination)));
    if (part.name === 'cavb_rider') return rider.multiply(part.matrix);
    if (part.name === 'cavb_arm') {
        // Distinct mounted combat gesture, no imaginary muzzle flashes.
        const combat = state.combatPhase / combatSeconds;
        const angle = (-0.86 - 0.38 * Math.sin(tau * combat) ** 2) * state.combatWeight;
        return rider
            .multiply(rotateAround(0.108, 1.224, -0.007, new Matrix4().makeRotationX(angle)))
            .multiply(part.matrix);
    }
    if (part.name === 'cavb_tail') {
        const idleWeight = 1 - state.moveWeight - state.combatWeight;
        const angle =
            0.13 *
            (0.25 * idleWeight * Math.sin((tau * state.motionPhase) / strideSeconds) +
                state.moveWeight * Math.sin(tau * stride) +
                0.4 * state.combatWeight * Math.sin((tau * state.combatPhase) / combatSeconds));
        return root
            .multiply(rotateAround(0, 0.803, -0.48, new Matrix4().makeRotationY(angle)))
            .multiply(part.matrix);
    }
    const match = /^cavb_(front|rear)_([lr])_(upper|lower|foot)$/.exec(part.name);
    if (!match) return part.matrix.clone();
    const front = match[1] === 'front';
    const bind = cavalryBind(front);
    const leg = cavalryLeg(front, match[2] === 'l', state);
    const matrix =
        match[3] === 'upper'
            ? segment(leg.hip, leg.knee, bind.hip, bind.knee)
            : match[3] === 'lower'
              ? segment(leg.knee, leg.ankle, bind.knee, bind.ankle)
              : translate(leg.ankle.y, leg.ankle.z)
                    .multiply(new Matrix4().makeRotationX(leg.pitch))
                    .multiply(translate(-bind.ankle.y, -bind.ankle.z));
    return matrix.multiply(part.matrix);
}
