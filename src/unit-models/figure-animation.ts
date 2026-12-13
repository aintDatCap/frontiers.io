import { Matrix4, Quaternion, Vector3 } from 'three';
import { loopSample, smoothWeight, type AnimationSample } from './animation-state';
import type { ModelPart } from './assets';
import {
    combatPulse,
    cycleSeconds,
    figureAnkle,
    figureHip,
    figureKnee,
    figureLeg,
    figureRoot,
    prototypeLegScale,
    prototypeHipOffset,
    shotCycle,
    type LegSample,
    type Pose,
} from './pose';

export type FigureRole = 'regular' | 'dismount' | 'crew';
type V = [number, number, number];
type Joint = LegSample['hip'];

const v = (p: V) => new Vector3(...p);
const translate = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// Integer milliscale coordinates survive glTF node-name sanitization. The
// geometry is baked in model space; the name identifies its local origin.
export function figurePrefix(role: FigureRole, x: number, z: number, n: number, lean: number) {
    return [
        'fig',
        role,
        Math.round(x * 1000),
        Math.round(z * 1000),
        n,
        Math.round(lean * 1000),
    ].join('_');
}

export function figureBind(role: FigureRole, side: number, lean: number, prototype = false) {
    const shoulder: V = [side * 0.125, 0.75, lean];
    const elbow: V = side < 0 ? [-0.12, 0.6, 0.19] : [0.19, 0.61, 0.07];
    const hand: V =
        role === 'crew'
            ? [0.065, 0.78, side < 0 ? 0.26 : 0.12]
            : [0.065, side < 0 ? 0.675 : 0.72, side < 0 ? 0.3 : 0.12];
    if (prototype) {
        shoulder[2] = 0.004;
        for (const point of [shoulder, elbow, hand]) point[1] -= prototypeHipOffset;
    }
    return { shoulder, elbow, hand };
}

// Rigid, length-preserving upper/lower arm transforms. A small end overlap in
// the sculpt keeps elbows joined even when the segments bend independently.
function link(bindA: Vector3, bindB: Vector3, a: Vector3, b: Vector3) {
    const rotation = new Quaternion().setFromUnitVectors(
        bindB.clone().sub(bindA).normalize(),
        b.clone().sub(a).normalize(),
    );
    return translate(a.x, a.y, a.z)
        .multiply(new Matrix4().makeRotationFromQuaternion(rotation))
        .multiply(translate(-bindA.x, -bindA.y, -bindA.z));
}

// Solve the elbow from the shoulder and the transformed grip, using the bind
// elbow as the bend-plane preference. Both segment lengths remain unchanged.
function solveElbow(shoulder: Vector3, bindElbow: Vector3, bindHand: Vector3, hand: Vector3) {
    const upper = shoulder.distanceTo(bindElbow);
    const lower = bindElbow.distanceTo(bindHand);
    const axis = hand.clone().sub(shoulder);
    const distance = axis.length();
    axis.normalize();
    const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
    const bend = bindElbow.clone().sub(shoulder);
    bend.addScaledVector(axis, -bend.dot(axis)).normalize();
    return shoulder
        .clone()
        .addScaledVector(axis, along)
        .addScaledVector(bend, Math.sqrt(Math.max(0, upper * upper - along * along)));
}

function propPose(
    role: FigureRole,
    id: string,
    sample: AnimationSample,
    n: number,
    prototype: boolean,
) {
    const grip = figureBind(role, 1, 0, prototype).hand;
    const weight = sample.combatWeight;
    const kick =
        combatPulse(
            shotCycle(sample.combatPhase, id) +
                (role === 'dismount' && id === 'mechanized' ? 0.42 : n * 0.42),
        ) * weight;
    if (role === 'crew') return translate(0, 0, -0.012 * kick);
    const sway =
        0.055 *
        Math.sin((sample.motionPhase / cycleSeconds(id, 'move')) * Math.PI * 2) *
        sample.moveWeight;
    const yaw = lerp(
        (prototype ? -1.02 : -1.22) + n * 0.14 + sway,
        prototype ? -0.22 : -0.37,
        weight,
    );
    const pitch = lerp((prototype ? 0.13 : -0.15) + sway, -0.24, weight);
    return translate(
        lerp(prototype ? 0.09 : 0.13, prototype ? 0.09 : 0.07, weight),
        lerp(prototype ? 0.68 : 0.66, prototype ? 0.8 : 0.79, weight) +
            0.006 * kick -
            (prototype ? prototypeHipOffset : 0),
        lerp(prototype ? 0.22 : 0.19, prototype ? 0.225 : 0.26, weight) - 0.012 * kick,
    )
        .multiply(new Matrix4().makeRotationY(yaw))
        .multiply(new Matrix4().makeRotationX(pitch + 0.035 * kick))
        .multiply(translate(-grip[0], -grip[1], -grip[2]));
}
function blendedLeg(
    id: string,
    sample: AnimationSample,
    side: number,
    kneel: boolean,
    legScale = 1,
) {
    const m = sample.moveWeight,
        c = sample.combatWeight;
    const move = figureLeg(sample.motionPhase / cycleSeconds(id, 'move'), side, 'move', legScale);
    const combat = figureLeg(
        sample.combatPhase / cycleSeconds(id, 'combat'),
        side,
        'combat',
        legScale,
    );
    if (m === 1) return move;
    const hip = {
        y:
            (figureAnkle + (figureHip - figureAnkle) * legScale) * (1 - m - c) +
            move.hip.y * m +
            (kneel ? 0.31 : combat.hip.y) * c,
        z: 0,
    };
    const ankle = {
        y: figureAnkle + (move.ankle.y - figureAnkle) * m,
        z: move.ankle.z * m + (kneel ? (side < 0 ? -0.22 : 0.26) : combat.ankle.z) * c,
    };
    const dy = ankle.y - hip.y,
        dz = ankle.z - hip.z,
        d = Math.hypot(dy, dz);
    const bend = Math.sqrt(Math.max(0, ((figureHip - figureKnee) * legScale) ** 2 - (d * d) / 4));
    return {
        hip,
        ankle,
        knee: { y: (hip.y + ankle.y) / 2 + (dz / d) * bend, z: ankle.z / 2 - (dy / d) * bend },
        planted: !m || move.planted,
        pitch: move.pitch * m,
    };
}

function legMatrix(sample: LegSample, kind: string, legScale = 1) {
    const bindY = (y: number) => figureAnkle + (y - figureAnkle) * legScale;
    const segment = (from: Joint, to: Joint, bind: number) =>
        translate(0, from.y, from.z)
            .multiply(new Matrix4().makeRotationX(Math.atan2(from.z - to.z, from.y - to.y)))
            .multiply(translate(0, -bind, 0));
    if (kind === 'thigh') return segment(sample.hip, sample.knee, bindY(figureHip));
    if (kind === 'shin') return segment(sample.knee, sample.ankle, bindY(figureKnee));
    return translate(0, sample.ankle.y, sample.ankle.z)
        .multiply(new Matrix4().makeRotationX(sample.pitch))
        .multiply(translate(0, -figureAnkle, 0));
}

const partPattern =
    /^(?:leg_(-?1)_)?fig_(regular|dismount|crew)_(-?\d+)_(-?\d+)_(\d+)_(-?\d+)_(body|prop|upperL|upperR|lowerL|lowerR|thigh|shin|foot)(_blender)?$/;

// Return the COMPLETE part matrix, not a delta. Unrecognized / legacy parts
// deliberately fall through to the original pose implementation.
export function figurePartPose(
    part: ModelPart,
    phase: number,
    pose: Pose,
    enabled: boolean,
    id: string,
    combatWeight: number,
    sample = loopSample(phase, pose),
): Matrix4 | undefined {
    const match = partPattern.exec(part.name);
    if (!match) return undefined;
    const [, sideLabel, role, xLabel, zLabel, nLabel, leanLabel, kind, prototype] = match;
    if (role !== 'regular' && role !== 'dismount' && role !== 'crew') return undefined;
    const x = Number(xLabel) / 1000;
    const z = Number(zLabel) / 1000;
    const lean = Number(leanLabel) / 1000;
    const kneel = Number(nLabel) % 2 === 1;
    const raw = enabled ? sample : loopSample(0, 'idle');
    const deployment =
        role === 'dismount' && enabled ? clamp(combatWeight) : role === 'dismount' ? 0 : 1;
    if (role === 'dismount' && deployment === 0) return part.matrix.clone();
    // Leave the rear of the troop compartment, step down, turn around the
    // side and walk into position. Reversing this path also handles exit.
    const step = smoothWeight(deployment / 0.27);
    const around = smoothWeight((deployment - 0.27) / 0.31);
    const advance = smoothWeight((deployment - 0.58) / 0.42);
    const aim = smoothWeight((deployment - 0.72) / 0.28);
    const state = role === 'dismount' ? { ...raw, moveWeight: 1 - aim, combatWeight: aim } : raw;
    const weight = state.combatWeight;
    const m = state.moveWeight;
    const n = Number(nLabel);
    const scale = 1;
    const origin = translate(
        role === 'dismount' ? x * around : x,
        role === 'dismount' ? 0.42 * (1 - step) : role === 'crew' ? 0.13 : 0,
        role === 'dismount' ? lerp(-1.26, -1.42, step) + advance * (z + 1.42) : z,
    )
        .multiply(
            new Matrix4().makeRotationY(
                role === 'dismount' ? Math.PI * (1 - around / 2 - advance / 2) : 0,
            ),
        )
        .multiply(new Matrix4().makeScale(scale, scale, scale));
    const legScale = prototype ? prototypeLegScale : 1;
    const bindHip = figureAnkle + (figureHip - figureAnkle) * legScale;
    const local = new Matrix4();
    if (sideLabel) {
        local.copy(
            legMatrix(blendedLeg(id, state, Number(sideLabel), kneel, legScale), kind, legScale),
        );
    } else {
        const move = figureRoot(state.motionPhase / cycleSeconds(id, 'move'), 'move', legScale);
        const combat = figureRoot(
            state.combatPhase / cycleSeconds(id, 'combat'),
            'combat',
            legScale,
        );
        const root =
            role === 'crew'
                ? { y: figureHip, lean: 0 }
                : {
                      y:
                          bindHip * (1 - m - weight) +
                          move.y * m +
                          (kneel ? 0.31 : combat.y) * weight,
                      lean:
                          move.lean * m +
                          combat.lean * weight +
                          0.012 *
                              Math.sin(
                                  (raw.motionPhase / cycleSeconds(id, 'idle')) * Math.PI * 2 +
                                      n * 1.1,
                              ) *
                              (1 - m - weight),
                  };
        const torso = translate(0, root.y, 0)
            .multiply(new Matrix4().makeRotationX(root.lean * (prototype ? 0.42 : 1)))
            .multiply(translate(0, -bindHip, 0));
        local.copy(torso);
        if (kind !== 'body') {
            const prop = propPose(role, id, state, n, !!prototype);
            if (kind === 'prop') local.multiply(prop);
            else {
                const bind = figureBind(role, kind.endsWith('L') ? -1 : 1, lean, !!prototype);
                const shoulder = v(bind.shoulder);
                const bindElbow = v(bind.elbow);
                const bindHand = v(bind.hand);
                const hand = bindHand.clone().applyMatrix4(prop);
                const elbow = solveElbow(shoulder, bindElbow, bindHand, hand);
                local.multiply(
                    kind.startsWith('upper')
                        ? link(shoulder, bindElbow, shoulder, elbow)
                        : link(bindElbow, bindHand, elbow, hand),
                );
            }
        }
    }
    return origin
        .multiply(local)
        .multiply(translate(-x, 0, -z))
        .multiply(part.matrix);
}
