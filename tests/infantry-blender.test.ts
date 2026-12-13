import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Matrix4, Vector3, BufferGeometry, Float32BufferAttribute } from 'three';
import { blendTargets, hasJointBlend } from '../src/unit-models/infantry-blend';
import { figureBind, figurePartPose } from '../src/unit-models/figure-animation';
import {
    cycleSeconds,
    figureAnkle,
    figureHip,
    figureKnee,
    figureLeg,
    prototypeLegScale,
    type Pose,
} from '../src/unit-models/pose';
import { AnimationTrack, loopSample } from '../src/unit-models/animation-state';
import type { ModelAsset, ModelManifest, ModelPart } from '../src/unit-models/assets';

const manifest = JSON.parse(
    readFileSync('public/models/units/infantry-blender-manifest.json', 'utf8'),
) as ModelManifest;
const main = JSON.parse(readFileSync('public/models/units/manifest.json', 'utf8')) as ModelManifest;
test('Blender infantry assets are isolated, have matching rigid names and valid GLB metadata', () => {
    assert.equal(manifest.entries.length, 2);
    for (const e of manifest.entries) {
        assert.ok(!main.entries.some((m) => m.key === e.key));
        const b = readFileSync('public' + e.path);
        assert.equal(b.toString('ascii', 0, 4), 'glTF');
        assert.equal(b.readUInt32LE(8), b.length);
        assert.equal(e.bytes, b.length);
        const gltf = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
        assert.equal(gltf.nodes.length, 12);
        assert.deepEqual(
            new Set(gltf.nodes.map((n: { name: string }) => n.name)),
            new Set(e.movingParts),
        );
        assert.equal(gltf.materials.length, 1);
        assert.equal(gltf.animations?.length ?? 0, 0);
        let triangles = 0;
        for (const mesh of gltf.meshes)
            for (const p of mesh.primitives) {
                assert.ok('COLOR_0' in p.attributes && 'NORMAL' in p.attributes);
                const bin = 20 + b.readUInt32LE(12) + 8;
                const weights = ['_BLEND_A', '_BLEND_B'].map((name) => {
                    const accessor = gltf.accessors[p.attributes[name]];
                    assert.equal(accessor.type, 'SCALAR');
                    assert.equal(accessor.componentType, 5126);
                    assert.equal(accessor.count, gltf.accessors[p.attributes.POSITION].count);
                    const view = gltf.bufferViews[accessor.bufferView];
                    return Array.from({ length: accessor.count }, (_, i) =>
                        b.readFloatLE(
                            bin +
                                (view.byteOffset ?? 0) +
                                (accessor.byteOffset ?? 0) +
                                i * (view.byteStride ?? 4),
                        ),
                    );
                });
                for (let i = 0; i < weights[0].length; i++) {
                    assert.ok(weights[0][i] >= 0 && weights[1][i] >= 0);
                    assert.ok(weights[0][i] + weights[1][i] <= 1.00001);
                }
                triangles += gltf.accessors[p.indices].count / 3;
            }
        assert.equal(triangles, e.triangles);
        assert.deepEqual(e.pivot, [0, 0, 0]);
        assert.ok(Math.abs(e.bounds.min[1]) < 0.003);
    }
    assert.deepEqual(manifest.entries[0].movingParts, manifest.entries[1].movingParts);
    assert.ok(manifest.entries[0].triangles < manifest.entries[1].triangles);
});
test('prototype rigid articulation maintains grip and finite matrices during loops and transitions', () => {
    const names = manifest.entries[0].movingParts;
    const prefix = 'fig_regular_0_0_0_25_';
    const part = (name: string) => ({ name, matrix: new Matrix4() }) as ModelPart;
    const check = (pose: Pose, t: number, sample = loopSample(t, pose)) => {
        const transforms = new Map(
            names.map((name) => {
                const m = figurePartPose(
                    part(name),
                    t,
                    pose,
                    true,
                    'infantry',
                    sample.combatWeight,
                    sample,
                );
                assert.ok(m && m.elements.every(Number.isFinite), name);
                return [name, m];
            }),
        );
        const gun = transforms.get(prefix + 'prop_blender')!;
        for (const side of [-1, 1]) {
            const hipY = figureAnkle + (figureHip - figureAnkle) * prototypeLegScale;
            const kneeY = figureAnkle + (figureKnee - figureAnkle) * prototypeLegScale;
            const x = side * 0.074;
            const leg = 'leg_' + side + '_' + prefix;
            const thigh = transforms.get(leg + 'thigh_blender')!;
            const shin = transforms.get(leg + 'shin_blender')!;
            const foot = transforms.get(leg + 'foot_blender')!;
            const torso = transforms.get(prefix + 'body_blender')!;
            for (const [height, a, b] of [
                [hipY, thigh, torso],
                [kneeY, thigh, shin],
                [figureAnkle, shin, foot],
            ] as const) {
                const joint = new Vector3(x, height, 0);
                assert.ok(
                    joint.clone().applyMatrix4(a).distanceTo(joint.clone().applyMatrix4(b)) < 0.002,
                    pose + ' joint mismatch at ' + height,
                );
            }
            const bind = figureBind('regular', side, 0.025, true);
            const grip = new Vector3(...bind.hand).applyMatrix4(gun);
            const wrist = new Vector3(...bind.hand).applyMatrix4(
                transforms.get(prefix + (side < 0 ? 'lowerL' : 'lowerR') + '_blender')!,
            );
            assert.ok(
                grip.distanceTo(wrist) < 0.002,
                pose + ' grip error ' + grip.distanceTo(wrist),
            );
        }
    };
    for (const pose of ['idle', 'move', 'combat'] as const) {
        for (let i = 0; i <= 120; i++) check(pose, (i / 120) * cycleSeconds('infantry', pose));
    }
    const track = new AnimationTrack(0, 0, 0.35);
    for (const [j, pose] of (['idle', 'move', 'combat', 'idle'] as const).entries())
        for (let i = 0; i <= 60; i++) {
            const t = j + i / 60;
            check(pose, t, track.sample(pose, t));
        }
});

test('continuous prototype surfaces resolve the expected neighbouring joint matrices', () => {
    const parts = manifest.entries[0].movingParts.map((name) => ({
        name,
        geometry: new BufferGeometry()
            .setAttribute('_blend_a', new Float32BufferAttribute([0.5], 1))
            .setAttribute('_blend_b', new Float32BufferAttribute([0], 1)),
    }));
    const asset = { parts } as ModelAsset;
    assert.ok(hasJointBlend(asset));
    for (const [i, p] of parts.entries()) {
        const [a, b] = blendTargets(asset, i);
        if (p.name.includes('upper')) {
            assert.equal(parts[a].name, p.name.replace('upper', 'lower'));
            assert.ok(parts[b].name.endsWith('body_blender'));
        } else if (p.name.endsWith('thigh_blender')) {
            assert.equal(parts[a].name, p.name.replace('thigh', 'shin'));
            assert.ok(parts[b].name.endsWith('body_blender'));
        } else if (p.name.endsWith('shin_blender')) {
            assert.equal(parts[a].name, p.name.replace('shin', 'foot'));
            assert.equal(b, i);
        } else assert.deepEqual([a, b], [i, i]);
    }
});

test('shortened prototype gait preserves link lengths and planted ankle heights', () => {
    const length = (figureHip - figureKnee) * prototypeLegScale;
    for (const pose of ['idle', 'move', 'combat'] as const) {
        for (let i = 0; i <= 120; i++)
            for (const side of [-1, 1]) {
                const leg = figureLeg(i / 120, side, pose, prototypeLegScale);
                const d = (a: typeof leg.hip, b: typeof leg.hip) =>
                    Math.hypot(a.y - b.y, a.z - b.z);
                assert.ok(Math.abs(d(leg.hip, leg.knee) - length) < 1e-6);
                assert.ok(Math.abs(d(leg.knee, leg.ankle) - length) < 1e-6);
                if (leg.planted) assert.equal(leg.ankle.y, figureAnkle);
            }
    }
});
