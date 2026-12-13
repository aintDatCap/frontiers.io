import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
    AnimationTrack,
    loopSample,
    type AnimationSample,
} from '../src/unit-models/animation-state';
import { cavalryBind, cavalryLeg } from '../src/unit-models/cavalry-blender-pose';
import { blendTargets, hasJointBlend } from '../src/unit-models/infantry-blend';
import { combatCues, cycleSeconds, partPose, type Pose } from '../src/unit-models/pose';
import type { ModelAsset, ModelManifest, ModelPart } from '../src/unit-models/assets';
import { modelKey } from '../src/unit-models/registry';

const loadManifest = (name: string): ModelManifest =>
    JSON.parse(readFileSync('public/models/units/' + name + '.json', 'utf8'));
const prototype = loadManifest('cavalry-blender-manifest');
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

test('cavalry GLBs are separate, grounded, bounded and carry valid skin weights', async () => {
    assert.equal(prototype.entries.length, 2);
    assert.deepEqual(prototype.entries[0].movingParts, prototype.entries[1].movingParts);
    assert.ok(prototype.entries[0].triangles < prototype.entries[1].triangles);
    for (const lod of [1, 2] as const) {
        const a = await asset(lod);
        assert.equal(a.entry.id, 'cavalry');
        assert.equal(a.entry.materials, 1);
        assert.equal(a.parts.length, a.entry.meshes);
        assert.equal(new Set(a.parts.map((p) => p.name)).size, a.parts.length);
        assert.ok(!production.entries.some((e) => e.key === a.entry.key));
        assert.ok(production.entries.some((e) => e.key === modelKey('cavalry', lod)));
        assert.deepEqual(a.entry.pivot, [0, 0, 0]);
        assert.equal(a.entry.bounds.min[1], 0);
        assert.ok(hasJointBlend(a));
        assert.ok(
            a.entry.bounds.size.every(
                (v, i) => Math.abs(v - prototype.entries[0].bounds.size[i]) < 0.03,
            ),
        );
        let triangles = 0;
        for (const [i, p] of a.parts.entries()) {
            assert.ok(p.matrix.equals(p.matrix.clone().identity()));
            const pos = p.geometry.getAttribute('position'),
                normal = p.geometry.getAttribute('normal'),
                color = p.geometry.getAttribute('color'),
                wA = p.geometry.getAttribute('_blend_a'),
                wB = p.geometry.getAttribute('_blend_b'),
                index = p.geometry.index!;
            assert.ok(
                [pos, normal, color, wA, wB].every(
                    (v) => v.count === pos.count && v.array.every(Number.isFinite),
                ),
            );
            assert.ok(index.array.every((v) => v >= 0 && v < pos.count));
            for (let j = 0; j < pos.count; j++) {
                assert.ok(
                    Math.abs(Math.hypot(normal.getX(j), normal.getY(j), normal.getZ(j)) - 1) < 1e-4,
                );
                assert.ok(wA.getX(j) >= 0 && wB.getX(j) >= 0 && wA.getX(j) + wB.getX(j) <= 1.00001);
            }
            assert.ok(blendTargets(a, i).every((j) => j >= 0 && j < a.parts.length));
            triangles += index.count / 3;
        }
        assert.equal(triangles, a.entry.triangles);
    }
});

const dist = (a: { y: number; z: number }, b: { y: number; z: number }) =>
    Math.hypot(a.y - b.y, a.z - b.z);
const pointKey = (v: Vector3) => [v.x, v.y, v.z].map((x) => Math.round(x * 1e6)).join(':');

test('actual exported skin seams, sole contact, diagonal gait and loop continuity', async () => {
    for (const lod of [1, 2] as const) {
        const a = await asset(lod);
        const vertices = a.parts.map((p, i) => {
            const pos = p.geometry.getAttribute('position'),
                wa = p.geometry.getAttribute('_blend_a'),
                wb = p.geometry.getAttribute('_blend_b');
            return Array.from({ length: pos.count }, (_, j) => ({
                point: new Vector3(pos.getX(j), pos.getY(j), pos.getZ(j)),
                wa: wa.getX(j),
                wb: wb.getX(j),
                targets: blendTargets(a, i),
            }));
        });
        const pairs: { a: number; b: number; va: number; vb: number }[] = [];
        for (const front of ['front', 'rear'])
            for (const side of ['l', 'r']) {
                const prefix = 'cavb_' + front + '_' + side + '_';
                for (const [partA, partB] of [
                    ['upper', 'lower'],
                    ['lower', 'foot'],
                ]) {
                    const ia = a.parts.findIndex((p) => p.name === prefix + partA),
                        ib = a.parts.findIndex((p) => p.name === prefix + partB);
                    const map = new Map(vertices[ib].map((v, j) => [pointKey(v.point), j]));
                    let matches = 0;
                    for (const [j, v] of vertices[ia].entries()) {
                        const k = map.get(pointKey(v.point));
                        if (k !== undefined) {
                            pairs.push({ a: ia, b: ib, va: j, vb: k });
                            matches++;
                        }
                    }
                    assert.ok(matches >= 6, prefix + ' seam ' + partA);
                }
            }
        const check = (pose: Pose, t: number, state: AnimationSample) => {
            const matrices = a.parts.map((p) => partPose(p, t, pose, true, a.entry.id, state));
            assert.ok(matrices.every((m) => m.elements.every(Number.isFinite)));
            const deform = (i: number, j: number) => {
                const v = vertices[i][j];
                return v.point
                    .clone()
                    .applyMatrix4(matrices[i])
                    .multiplyScalar(1 - v.wa - v.wb)
                    .addScaledVector(v.point.clone().applyMatrix4(matrices[v.targets[0]]), v.wa)
                    .addScaledVector(v.point.clone().applyMatrix4(matrices[v.targets[1]]), v.wb);
            };
            for (const p of pairs)
                assert.ok(
                    deform(p.a, p.va).distanceTo(deform(p.b, p.vb)) < 1e-5,
                    'split skin seam',
                );
            for (const front of [true, false])
                for (const left of [true, false]) {
                    const bind = cavalryBind(front),
                        leg = cavalryLeg(front, left, state);
                    assert.ok(Math.abs(dist(bind.hip, bind.knee) - dist(leg.hip, leg.knee)) < 1e-6);
                    assert.ok(
                        Math.abs(dist(bind.knee, bind.ankle) - dist(leg.knee, leg.ankle)) < 1e-6,
                    );
                    const i = a.parts.findIndex(
                        (p) =>
                            p.name ===
                            'cavb_' +
                                (front ? 'front' : 'rear') +
                                '_' +
                                (left ? 'l' : 'r') +
                                '_foot',
                    );
                    const min = Math.min(...vertices[i].map((_, j) => deform(i, j).y));
                    assert.ok(min >= -1e-6, 'hoof penetrates ground');
                    if (leg.planted) assert.ok(Math.abs(min) < 1e-6, 'planted hoof floats');
                }
            // The authored rein endpoints have full rider influence and must
            // remain within the actual left hand through tilt and transitions.
            const reins = a.parts.findIndex((p) => p.name === 'cavb_reins');
            const rider = a.parts.findIndex((p) => p.name === 'cavb_rider');
            const grip = new Vector3(-0.1, 1.095, 0.25).applyMatrix4(matrices[rider]);
            const endpoints = vertices[reins].flatMap((v, j) => (v.wa > 0.999 ? [j] : []));
            assert.ok(endpoints.length >= 8);
            for (const j of endpoints)
                assert.ok(deform(reins, j).distanceTo(grip) < 0.017, 'rein lost rider grip');
            // Full blade and grip share the same rigid transform, independent
            // of shoulder skin blending; the blade stays on the right side.
            const arm = a.parts.findIndex((p) => p.name === 'cavb_arm');
            const blade = vertices[arm].flatMap((v, j) =>
                v.point.z > 0.26 && v.point.y < 1.0 ? [j] : [],
            );
            assert.ok(blade.length > 4);
            for (const j of blade) {
                assert.equal(vertices[arm][j].wa, 0);
                assert.ok(deform(arm, j).x > 0.225, 'blade left lateral envelope');
            }
            assert.equal(combatCues(a, t, state).length, 0);
            return matrices;
        };
        for (const pose of ['idle', 'move', 'combat'] as const) {
            const cycle = cycleSeconds('cavalry', pose);
            for (let i = 0; i <= 120; i++) {
                const t = (i * cycle) / 120;
                check(pose, t, loopSample(t, pose));
            }
            const start = check(pose, 0, loopSample(0, pose));
            const end = check(pose, cycle, loopSample(cycle, pose));
            for (let i = 0; i < start.length; i++)
                assert.ok(
                    start[i].elements.every((v, j) => Math.abs(v - end[i].elements[j]) < 1e-6),
                    a.parts[i].name + ' loop',
                );
        }
        for (let i = 0; i < 60; i++) {
            const t = (i * 0.82) / 60;
            const s = loopSample(t, 'move');
            assert.equal(cavalryLeg(true, true, s).planted, cavalryLeg(false, false, s).planted);
            assert.equal(cavalryLeg(true, false, s).planted, cavalryLeg(false, true, s).planted);
        }
        const track = new AnimationTrack(0, 0);
        for (const [j, pose] of (
            ['idle', 'move', 'combat', 'move', 'idle', 'combat', 'idle'] as const
        ).entries())
            for (let i = 0; i < 60; i++) {
                const t = j * 0.43 + (i * 0.43) / 60;
                check(pose, t, track.sample(pose, t));
            }
        for (const p of a.parts)
            assert.ok(partPose(p, 0, 'move', false, a.entry.id).equals(p.matrix));
    }
});
