import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { readFileSync } from 'node:fs';
import { generate } from '../src/unit-models/generate';
import type { ModelAsset, ModelManifest } from '../src/unit-models/assets';
import {
    bodyPose,
    partPose,
    cycleSeconds,
    figureLeg,
    figureHip,
    figureKnee,
    figureAnkle,
    combatCues,
    partOpacity,
    cueMatrix,
} from '../src/unit-models/pose';
import { AnimationTrack, loopSample, transitionDuration } from '../src/unit-models/animation-state';
import { figureBind } from '../src/unit-models/figure-animation';

const manifest: ModelManifest = JSON.parse(
    readFileSync('public/models/units/manifest.json', 'utf8'),
);
const close = (a: number, b: number, epsilon = 1e-6) =>
    assert.ok(Math.abs(a - b) < epsilon, String(a) + ' != ' + b);
const distance = (a: { y: number; z: number }, b: { y: number; z: number }) =>
    Math.hypot(a.y - b.y, a.z - b.z);
const compare = (a: T.Matrix4, b: T.Matrix4) =>
    a.elements.forEach((v, i) => close(v, b.elements[i]));
function asset(entry: ModelManifest['entries'][number]): ModelAsset {
    const scene = generate(entry.id, entry.lod, entry.preset);
    scene.updateMatrixWorld(true);
    const parts = scene.children
        .filter((o): o is T.Mesh => o instanceof T.Mesh)
        .map((o) => {
            o.geometry.computeBoundingBox();
            return {
                name: o.name,
                geometry: o.geometry,
                material: o.material as T.Material,
                matrix: o.matrixWorld.clone(),
                center: o.geometry.boundingBox!.getCenter(new T.Vector3()),
            };
        });
    return { entry, scene, parts, extent: Math.max(...entry.bounds.size) };
}

test('figure stride preserves limb length, planted soles and opposite gait phases', () => {
    for (let i = 0; i <= 200; i++) {
        const phase = i / 200;
        for (const pose of ['move', 'combat'] as const) {
            const left = figureLeg(phase, -1, pose),
                right = figureLeg(phase, 1, pose);
            assert.ok(left.planted || right.planted);
            for (const leg of [left, right]) {
                close(distance(leg.hip, leg.knee), figureHip - figureKnee);
                close(distance(leg.knee, leg.ankle), figureKnee - figureAnkle);
                assert.ok(leg.ankle.y >= figureAnkle);
                if (leg.planted) {
                    close(leg.ankle.y, figureAnkle);
                    close(leg.pitch, 0);
                }
                if (pose === 'combat') assert.ok(leg.planted);
            }
            if (pose === 'move') close(left.ankle.z, figureLeg(phase + 0.5, 1, pose).ankle.z);
        }
    }
});

test('all 70 assets have finite, periodic movement and combat transforms, exact part anchors and bounded cues', () => {
    for (const entry of manifest.entries) {
        const model = asset(entry);
        for (const anchor of entry.combatAnchors) {
            assert.ok(
                model.parts.some((p) => p.name === anchor.part),
                entry.key + ': ' + anchor.part,
            );
            assert.ok([...anchor.position, ...anchor.direction].every(Number.isFinite));
            assert.ok(new T.Vector3(...anchor.direction).length() > 0);
        }
        for (const pose of ['move', 'combat'] as const) {
            const duration = cycleSeconds(entry.id, pose);
            compare(
                bodyPose(entry.category, 0, pose, true, entry.id),
                bodyPose(entry.category, duration, pose, true, entry.id),
            );
            for (const part of model.parts) {
                compare(
                    partPose(part, 0, pose, true, entry.id),
                    partPose(part, duration, pose, true, entry.id),
                );
                for (let i = 0; i <= 24; i++) {
                    const phase = (duration * i) / 24;
                    const matrix = partPose(part, phase, pose, true, entry.id);
                    assert.ok(matrix.elements.every(Number.isFinite), entry.key + ': ' + part.name);
                    compare(
                        partPose(part, phase, pose, false, entry.id),
                        partPose(part, 0, 'idle', true, entry.id),
                    );
                }
            }
        }
        let flash = false,
            smoke = false;
        for (let i = 0; i <= 32; i++) {
            const cues = combatCues(model, (cycleSeconds(entry.id, 'combat') * i) / 32);
            assert.ok(cues.length <= 4);
            for (const cue of cues) {
                flash ||= cue.kind === 'flash';
                smoke ||= cue.kind === 'smoke';
                assert.ok(cueMatrix(cue).elements.every(Number.isFinite), entry.key);
            }
        }
        assert.equal(flash, entry.combatAnchors.length > 0, entry.key);
        assert.equal(smoke, !['carrier', 'submarine'].includes(entry.id), entry.key);
        const cues0 = combatCues(model, 0),
            cues1 = combatCues(model, cycleSeconds(entry.id, 'combat'));
        assert.equal(cues0.length, cues1.length, entry.key);
        for (const p of model.parts) p.geometry.dispose();
    }
});

test('infantry geometry follows the IK joints and its boot never penetrates the floor', () => {
    for (const entry of manifest.entries.filter((e) => e.id === 'infantry')) {
        const model = asset(entry);
        for (let i = 0; i <= 100; i++) {
            const phase = (cycleSeconds(entry.id, 'move') * i) / 100;
            for (const part of model.parts.filter((p) => p.name.endsWith('_foot'))) {
                const m = partPose(part, phase, 'move', true, entry.id);
                const positions = part.geometry.getAttribute('position');
                let min = Infinity;
                for (let j = 0; j < positions.count; j++)
                    min = Math.min(
                        min,
                        new T.Vector3().fromBufferAttribute(positions, j).applyMatrix4(m).y,
                    );
                assert.ok(min >= -1e-5, entry.key + ': ' + min);
                const side = Number(part.name.split('_')[1]);
                if (figureLeg(i / 100, side, 'move').planted) close(min, 0);
            }
        }
    }
});

test('interruptible tracks preserve weights and phase on LOD switches and pause', () => {
    const track = new AnimationTrack(17, 0);
    track.sample('move', 0);
    const before = track.sample('move', 0.4);
    const interrupted = track.sample('combat', 0.4);
    assert.deepEqual(interrupted.moveWeight, before.moveWeight);
    assert.deepEqual(interrupted.combatWeight, before.combatWeight);
    const entering = track.sample('combat', 0.8);
    assert.ok(entering.combatWeight > 0 && entering.combatWeight < 1);
    assert.deepEqual(track.sample('combat', 0.8), entering);
    assert.deepEqual(track.sample('idle', 0.8), entering);
    const exited = track.sample('idle', 1.6);
    assert.equal(exited.combatWeight, 0);
    assert.equal(exited.moveWeight, 0);
    assert.equal(track.sample('idle', 2.4).wheelPhase, exited.wheelPhase);
    const carrier = new AnimationTrack(0, 0, transitionDuration('carrier'), 6);
    carrier.sample('combat', 0, 6.72);
    for (let t = 0.1; t < 6.7; t += 0.1) carrier.sample('combat', t, 6.72);
    close(carrier.sample('combat', 6.72, 6.72).combatPhase, 6);
    close(carrier.sample('combat', 7, 6.72).combatPhase, 6);
    assert.ok(carrier.sample('combat', 7.1, 14).combatPhase > 6);
});

test('all figure grips remain attached during loops and interrupted transitions', () => {
    for (const entry of manifest.entries.filter((e) =>
        e.movingParts.some((n) => n.includes('fig_')),
    )) {
        const model = asset(entry);
        const track = new AnimationTrack(13, 0, transitionDuration(entry.id));
        for (let frame = 0; frame <= 160; frame++) {
            const time = frame * 0.04;
            const pose =
                frame < 25
                    ? 'idle'
                    : frame < 55
                      ? 'move'
                      : frame < 110
                        ? 'combat'
                        : frame < 125
                          ? 'move'
                          : 'idle';
            const sample = track.sample(pose, time);
            for (const prop of model.parts.filter(
                (p) => p.name.endsWith('_prop') && p.name.startsWith('fig_'),
            )) {
                if (partOpacity(prop, sample, true) === 0) continue;
                const [, role, x, z, , lean] = prop.name.split('_');
                assert.ok(role === 'regular' || role === 'crew' || role === 'dismount');
                const origin = new T.Vector3(Number(x) / 1000, 0, Number(z) / 1000);
                for (const side of [-1, 1]) {
                    const hand = new T.Vector3(
                        ...figureBind(role, side, Number(lean) / 1000).hand,
                    ).add(origin);
                    const arm = model.parts.find(
                        (p) =>
                            p.name === prop.name.replace('_prop', side < 0 ? '_lowerL' : '_lowerR'),
                    )!;
                    const grip = hand
                        .clone()
                        .applyMatrix4(partPose(prop, time, pose, true, entry.id, sample));
                    const wrist = hand
                        .clone()
                        .applyMatrix4(partPose(arm, time, pose, true, entry.id, sample));
                    close(grip.distanceTo(wrist), 0, 1e-5);
                }
            }
        }
        for (const p of model.parts) p.geometry.dispose();
    }
});

test('wheel centers stay fixed while stopping and naval feedback is state gated', () => {
    for (const entry of manifest.entries.filter((e) =>
        ['motorized', 'mechanized', 'carrier', 'submarine'].includes(e.id),
    )) {
        const model = asset(entry),
            track = new AnimationTrack(0, 0, transitionDuration(entry.id));
        for (let i = 0; i < 100; i++) {
            const t = i * 0.05,
                pose = i < 25 ? 'move' : i < 80 ? 'combat' : 'idle',
                sample = track.sample(pose, t);
            for (const p of model.parts.filter((p) => p.name.startsWith('wheel_'))) {
                const a = p.center.clone().applyMatrix4(p.matrix),
                    b = p.center.clone().applyMatrix4(partPose(p, t, pose, true, entry.id, sample));
                close(a.distanceTo(b), 0);
            }
            for (const p of model.parts.filter(
                (p) => p.name.startsWith('naval_') && !p.name.includes('_ready'),
            )) {
                const alpha = partOpacity(p, sample, true);
                assert.ok(alpha >= 0 && alpha <= 1);
                assert.equal(partOpacity(p, sample, false), 0);
                if (sample.combatWeight === 0) assert.equal(alpha, 0);
            }
        }
        for (const p of model.parts) p.geometry.dispose();
    }
});
