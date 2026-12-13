import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AnimationTrack, loopSample } from '../src/unit-models/animation-state';
import { combatCues, cycleSeconds, partPose } from '../src/unit-models/pose';
import type { ModelAsset, ModelManifest, ModelPart } from '../src/unit-models/assets';
import { modelKey } from '../src/unit-models/registry';

const loadManifest = (name: string): ModelManifest =>
    JSON.parse(readFileSync('public/models/units/' + name + '.json', 'utf8'));
const prototype = loadManifest('light-tank-blender-manifest');
const production = loadManifest('manifest');

async function asset(lod: 1 | 2): Promise<ModelAsset> {
    const entry = prototype.entries.find((e) => e.lod === lod)!;
    const bytes = readFileSync('public' + entry.path);
    assert.equal(bytes.length, entry.bytes);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const { scene } = await new GLTFLoader().parseAsync(buffer, '');
    scene.updateMatrixWorld(true);
    const parts: ModelPart[] = [];
    scene.traverse((o) => {
        if (!(o instanceof Mesh) || Array.isArray(o.material)) return;
        o.geometry.computeBoundingBox();
        parts.push({
            name: o.name,
            geometry: o.geometry,
            material: o.material,
            matrix: o.matrixWorld.clone(),
            center: o.geometry.boundingBox!.getCenter(new Vector3()),
        });
    });
    const bounds = new Box3().setFromObject(scene);
    for (const [actual, expected] of [
        [bounds.min.toArray(), entry.bounds.min],
        [bounds.max.toArray(), entry.bounds.max],
    ])
        assert.ok(actual.every((v, i) => Math.abs(v - expected[i]) < 1e-6));
    return { entry, scene, parts, extent: Math.max(...bounds.getSize(new Vector3()).toArray()) };
}

test('light tank GLBs validate and remain outside the campaign manifest', async () => {
    assert.equal(prototype.entries.length, 2);
    assert.deepEqual(prototype.entries[0].movingParts, prototype.entries[1].movingParts);
    assert.deepEqual(prototype.entries[0].bounds, prototype.entries[1].bounds);
    assert.ok(prototype.entries[0].triangles < prototype.entries[1].triangles);
    for (const lod of [1, 2] as const) {
        const a = await asset(lod);
        assert.equal(a.entry.id, 'light_armor');
        assert.equal(a.entry.meshes, 17);
        assert.equal(a.entry.materials, 1);
        assert.equal(a.parts.length, 17);
        assert.equal(new Set(a.parts.map((p) => p.name)).size, 17);
        assert.ok(!production.entries.some((e) => e.key === a.entry.key));
        assert.ok(production.entries.some((e) => e.key === modelKey('light_armor', lod)));
        assert.deepEqual(a.entry.pivot, [0, 0, 0]);
        assert.equal(a.entry.bounds.min[1], 0);
        let triangles = 0;
        for (const p of a.parts) {
            assert.ok(p.matrix.equals(p.matrix.clone().identity()));
            const pos = p.geometry.getAttribute('position');
            const normal = p.geometry.getAttribute('normal');
            const color = p.geometry.getAttribute('color');
            const uv = p.geometry.getAttribute('uv');
            const index = p.geometry.index!;
            assert.ok([pos, normal, color, uv].every((v) => v.count === pos.count));
            assert.ok([pos, normal, color, uv].every((v) => v.array.every(Number.isFinite)));
            assert.ok(index.array.every((i) => i >= 0 && i < pos.count));
            for (let i = 0; i < normal.count; i++)
                assert.ok(
                    Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-4,
                );
            triangles += index.count / 3;
        }
        assert.equal(triangles, a.entry.triangles);
        const anchor = a.entry.combatAnchors[0];
        const gun = a.parts.find((p) => p.name === anchor.part)!;
        assert.ok(Math.abs(gun.geometry.boundingBox!.max.z - anchor.position[2]) < 1e-6);
    }
});

test('light tank wheel centers remain fixed, recoil follows muzzle and loops close', async () => {
    for (const lod of [1, 2] as const) {
        const a = await asset(lod);
        for (const side of ['l', 'r']) {
            const wheels = a.parts.filter((p) => p.name.startsWith('wheel_' + side + '_'));
            assert.equal(wheels.length, 6);
            const radius = (p: ModelPart) => {
                const pos = p.geometry.getAttribute('position');
                return Math.max(
                    ...Array.from({ length: pos.count }, (_, i) =>
                        Math.hypot(pos.getY(i) - p.center.y, pos.getZ(i) - p.center.z),
                    ),
                );
            };
            for (let i = 0; i < wheels.length; i++) {
                for (let j = i + 1; j < wheels.length; j++) {
                    const x = wheels[i],
                        y = wheels[j];
                    assert.ok(
                        x.center.distanceTo(y.center) > radius(x) + radius(y),
                        x.name + ' intersects ' + y.name,
                    );
                }
            }
        }
        const check = (
            pose: 'idle' | 'move' | 'combat',
            t: number,
            sample = loopSample(t, pose),
        ) => {
            for (const p of a.parts) {
                const m = partPose(p, t, pose, true, a.entry.id, sample);
                assert.ok(m.elements.every(Number.isFinite));
                if (p.name.startsWith('wheel_')) {
                    const center = p.center.clone().applyMatrix4(p.matrix);
                    assert.ok(center.distanceTo(p.center.clone().applyMatrix4(m)) < 1e-6);
                }
                if (p.name.startsWith('track_') || p.name === 'hull' || p.name === 'turret')
                    assert.ok(m.equals(p.matrix));
            }
        };
        for (const pose of ['idle', 'move', 'combat'] as const) {
            const cycle = cycleSeconds(a.entry.id, pose);
            for (let i = 0; i <= 120; i++) check(pose, (i * cycle) / 120);
            for (const p of a.parts) {
                const start = partPose(p, 0, pose, true, a.entry.id);
                const end = partPose(p, cycle, pose, true, a.entry.id);
                assert.ok(start.elements.every((v, i) => Math.abs(v - end.elements[i]) < 1e-6));
            }
        }
        const t = cycleSeconds(a.entry.id, 'combat') * 0.18;
        const anchor = a.entry.combatAnchors[0];
        const gun = a.parts.find((p) => p.name === anchor.part)!;
        const point = new Vector3(...anchor.position);
        const recoil = point.clone().applyMatrix4(partPose(gun, t, 'combat', true, a.entry.id));
        assert.ok(Math.abs(point.z - recoil.z - 0.04) < 1e-6);
        const flash = combatCues(a, t).find((c) => c.kind === 'flash')!;
        assert.ok(flash && flash.position.z > recoil.z);
        assert.ok(Math.abs(flash.position.y - recoil.y) < 1e-6);
        assert.equal(combatCues(a, 0).length, 0);
        assert.equal(combatCues(a, t, loopSample(t, 'idle')).length, 0);
        const track = new AnimationTrack(0, 0);
        for (const [j, pose] of (['idle', 'move', 'combat', 'idle'] as const).entries())
            for (let i = 0; i <= 60; i++) {
                const time = j + i / 60;
                check(pose, time, track.sample(pose, time));
            }
    }
});
