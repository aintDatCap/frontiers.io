import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { figurePartPose } from '../src/unit-models/figure-animation';
import { cycleSeconds, type Pose } from '../src/unit-models/pose';
import { AnimationTrack, loopSample } from '../src/unit-models/animation-state';
import type { ModelPart } from '../src/unit-models/assets';

type Accessor = {
    bufferView: number;
    byteOffset?: number;
    count: number;
    type: string;
    componentType: number;
};
type View = { byteOffset?: number; byteStride?: number };
type Primitive = { attributes: Record<string, number>; indices: number };
type GLTF = {
    accessors: Accessor[];
    bufferViews: View[];
    nodes: { name: string; mesh: number }[];
    meshes: { primitives: Primitive[] }[];
};
type Mesh = {
    positions: number[][];
    normals: number[][];
    a: number[][];
    b: number[][];
    indices: number[];
};
const prefix = 'fig_regular_0_0_0_25_';

function load(lod: number) {
    const file = readFileSync('public/models/units/infantry-blender-lod' + lod + '.glb');
    const jsonLength = file.readUInt32LE(12);
    const gltf = JSON.parse(file.toString('utf8', 20, 20 + jsonLength)) as GLTF;
    const bin = 28 + jsonLength;
    function accessor(i: number) {
        const a = gltf.accessors[i],
            v = gltf.bufferViews[a.bufferView];
        const arity = { SCALAR: 1, VEC3: 3 }[a.type];
        assert.ok(arity);
        const size = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[a.componentType];
        assert.ok(size);
        const read =
            a.componentType === 5126
                ? file.readFloatLE.bind(file)
                : a.componentType === 5125
                  ? file.readUInt32LE.bind(file)
                  : a.componentType === 5123
                    ? file.readUInt16LE.bind(file)
                    : file.readUInt8.bind(file);
        return Array.from({ length: a.count }, (_, k) =>
            Array.from({ length: arity }, (_, j) =>
                read(
                    bin +
                        (v.byteOffset ?? 0) +
                        (a.byteOffset ?? 0) +
                        k * (v.byteStride ?? arity * size) +
                        j * size,
                ),
            ),
        );
    }
    function mesh(name: string): Mesh {
        const node = gltf.nodes.find((n) => n.name === prefix + name + '_blender');
        assert.ok(node);
        const primitives = gltf.meshes[node.mesh].primitives;
        assert.equal(primitives.length, 1);
        const p = primitives[0];
        return {
            positions: accessor(p.attributes.POSITION),
            normals: accessor(p.attributes.NORMAL),
            a: accessor(p.attributes._BLEND_A),
            b: accessor(p.attributes._BLEND_B),
            indices: accessor(p.indices).map((x) => x[0]),
        };
    }
    return mesh;
}
const key = (v: number[]) => v.map((x) => Math.round(x * 1e6)).join(',');
function boundary(mesh: Mesh) {
    // Weld-equivalent positions, rather than exported vertex indices: glTF may
    // duplicate vertices for flat normals. Opposite oriented edges must cancel.
    const counts = new Map<string, { count: number; direction: number; a: number; b: number }>();
    for (let i = 0; i < mesh.indices.length; i += 3) {
        const tri = mesh.indices.slice(i, i + 3);
        for (let j = 0; j < 3; j++) {
            const a = tri[j],
                b = tri[(j + 1) % 3];
            const ka = key(mesh.positions[a]),
                kb = key(mesh.positions[b]);
            if (ka === kb) continue;
            const edge = [ka, kb].sort().join('|'),
                sign = ka < kb ? 1 : -1;
            const old = counts.get(edge);
            if (old) {
                old.count++;
                old.direction += sign;
            } else counts.set(edge, { count: 1, direction: sign, a, b });
        }
    }
    return new Map([...counts].filter(([, e]) => e.count === 1));
}
function vec(v: number[]) {
    return new Vector3(v[0], v[1], v[2]);
}

test('exported sleeves share their complete open boundaries with the torso, with matching normals, weights and winding', () => {
    for (const lod of [1, 2]) {
        const mesh = load(lod),
            body = mesh('body'),
            bodyEdges = boundary(body);
        let total = 0;
        for (const side of ['L', 'R']) {
            const arm = mesh('upper' + side),
                armEdges = boundary(arm);
            assert.equal(armEdges.size, lod === 1 ? 12 : 16);
            total += armEdges.size;
            for (const [k, e] of armEdges) {
                const b = bodyEdges.get(k);
                assert.ok(b, 'unmatched sleeve edge ' + k);
                assert.equal(b.direction, -e.direction, 'inward or inconsistent sleeve winding');
                for (const ai of [e.a, e.b]) {
                    const bi = [b.a, b.b].find(
                        (i) => key(body.positions[i]) === key(arm.positions[ai]),
                    );
                    assert.notEqual(bi, undefined);
                    assert.ok(vec(body.positions[bi!]).distanceTo(vec(arm.positions[ai])) < 1e-6);
                    assert.ok(vec(body.normals[bi!]).dot(vec(arm.normals[ai])) > 0.999);
                    assert.equal(body.a[bi!][0], 0);
                    assert.equal(body.b[bi!][0], 0);
                    assert.equal(arm.a[ai][0], 0);
                    assert.equal(arm.b[ai][0], 1);
                }
            }
        }
        assert.equal(bodyEdges.size, total, 'unexpected open boundary on torso');
    }
});

test('exported armholes remain coincident in loops and transitions using the runtime joint matrices', () => {
    const part = (name: string) =>
        ({ name: prefix + name + '_blender', matrix: new Matrix4() }) as ModelPart;
    for (const lod of [1, 2]) {
        const mesh = load(lod),
            body = mesh('body'),
            bodyEdges = boundary(body);
        const sleeves = ['L', 'R'].map((side) => ({ side, arm: mesh('upper' + side) }));
        const check = (pose: Pose, t: number, sample = loopSample(t, pose)) => {
            const matrix = (name: string) =>
                figurePartPose(part(name), t, pose, true, 'infantry', sample.combatWeight, sample)!;
            const torso = matrix('body');
            for (const { side, arm } of sleeves) {
                const upper = matrix('upper' + side),
                    lower = matrix('lower' + side);
                for (const [k, e] of boundary(arm)) {
                    const b = bodyEdges.get(k)!;
                    for (const ai of [e.a, e.b]) {
                        const bi = [b.a, b.b].find(
                            (i) => key(body.positions[i]) === key(arm.positions[ai]),
                        )!;
                        const va = vec(arm.positions[ai]);
                        const wa = arm.a[ai][0],
                            wb = arm.b[ai][0];
                        const blended = va
                            .clone()
                            .applyMatrix4(upper)
                            .multiplyScalar(1 - wa - wb)
                            .addScaledVector(va.clone().applyMatrix4(lower), wa)
                            .addScaledVector(va.clone().applyMatrix4(torso), wb);
                        assert.ok(
                            blended.distanceTo(vec(body.positions[bi]).applyMatrix4(torso)) < 1e-6,
                        );
                    }
                }
            }
        };
        for (const pose of ['idle', 'move', 'combat'] as const)
            for (let i = 0; i <= 60; i++) check(pose, (i / 60) * cycleSeconds('infantry', pose));
        const track = new AnimationTrack(0, 0, 0.35);
        for (const [j, pose] of (['idle', 'move', 'combat', 'idle'] as const).entries())
            for (let i = 0; i <= 30; i++) {
                const t = j + i / 30;
                check(pose, t, track.sample(pose, t));
            }
    }
});
