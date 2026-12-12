import type { Pose } from './pose';

// Time is the map's accumulated presentation clock, not simulation hours,
// wall-clock time, asset load time or the active LOD.
export interface AnimationSample {
    motionPhase: number;
    wheelPhase: number;
    combatPhase: number;
    moveWeight: number;
    combatWeight: number;
}

export const transitionSeconds = 0.72;
export const transitionDuration = (id: string) =>
    id === 'motorized' || id === 'mechanized' ? 2.1 : transitionSeconds;
export const smoothWeight = (n: number) => {
    const t = Math.max(0, Math.min(1, n));
    return t * t * (3 - 2 * t);
};

function phaseOffset(id: number) {
    // Stable across render passes, loads and LODs, independent of global RNG.
    return (Math.imul(id, 2654435761) >>> 0) / 4294967296;
}

export class AnimationTrack {
    private target: Pose = 'idle';
    private start: number;
    private fromMove = 0;
    private fromCombat = 0;
    private combatStart: number;
    private lastTime: number;
    private wheelTime = 0;
    private navalTime = 0;
    private readonly offset: number;

    constructor(
        unitId: number,
        time: number,
        private readonly duration = transitionSeconds,
        private readonly navalCycle = 0,
        initial?: { pose: Pose; phase: number },
    ) {
        this.start = this.combatStart = this.lastTime = time;
        this.offset = phaseOffset(unitId);
        if (initial) {
            this.target = initial.pose;
            this.fromMove = Number(initial.pose === 'move');
            this.fromCombat = Number(initial.pose === 'combat');
            this.combatStart = time - initial.phase;
            this.wheelTime = initial.pose === 'move' ? initial.phase : 0;
            this.navalTime = initial.phase;
        }
    }

    private weights(time: number) {
        const t = smoothWeight((time - this.start) / this.duration);
        return {
            moveWeight: this.fromMove * (1 - t) + Number(this.target === 'move') * t,
            combatWeight: this.fromCombat * (1 - t) + Number(this.target === 'combat') * t,
        };
    }

    sample(target: Pose, time: number, deadline = Infinity): AnimationSample {
        const weights = this.weights(time);
        const dt = Math.max(0, time - this.lastTime);
        const prior = this.weights(this.lastTime);
        this.wheelTime += (dt * (prior.moveWeight + weights.moveWeight)) / 2;
        if (this.navalCycle && (this.target === 'combat' || weights.combatWeight > 0)) {
            const cycle = this.navalCycle;
            const atSeam =
                Math.abs(this.navalTime / cycle - Math.round(this.navalTime / cycle)) < 1e-8;
            if (!atSeam || deadline - this.lastTime >= cycle) {
                const next = (Math.floor(this.navalTime / cycle + 1e-8) + 1) * cycle;
                this.navalTime = Math.min(next, this.navalTime + dt);
            }
        }
        this.lastTime = time;
        if (target !== this.target) {
            // Snapshot the *current* interpolated weights, so interruptions
            // reverse smoothly instead of restarting at a canned pose.
            this.fromMove = weights.moveWeight;
            this.fromCombat = weights.combatWeight;
            this.start = time;
            if (target === 'combat' && weights.combatWeight === 0) {
                this.combatStart = time;
                this.navalTime = this.offset * 0.42;
            }
            this.target = target;
        }
        return {
            ...weights,
            motionPhase: time + this.offset * 1.15,
            wheelPhase: this.wheelTime,
            // A small deterministic spread preserves the preparation stage
            // of long sequences while avoiding synchronous volleys.
            combatPhase: this.navalCycle
                ? this.navalTime
                : Math.max(0, time - this.combatStart) + this.offset * 0.42,
        };
    }
}

export function loopSample(phase: number, pose: Pose): AnimationSample {
    return {
        motionPhase: phase,
        wheelPhase: pose === 'move' ? phase : 0,
        combatPhase: phase,
        moveWeight: Number(pose === 'move'),
        combatWeight: Number(pose === 'combat'),
    };
}
