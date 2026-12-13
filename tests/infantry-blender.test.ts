import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { figureBind, figurePartPose } from '../src/unit-models/figure-animation';
import { cycleSeconds, type Pose } from '../src/unit-models/pose';
import { AnimationTrack, loopSample } from '../src/unit-models/animation-state';
import type { ModelManifest, ModelPart } from '../src/unit-models/assets';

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
            const bind = figureBind('regular', side, 0.025);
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
