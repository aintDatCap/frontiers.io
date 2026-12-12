import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { UnitModelLayer, type Miniature, type ModelView } from '../src/unit-model-layer';
import { generate, geometryStats } from '../src/unit-models/generate';
import { visibleFormation, limits } from '../src/unit-models/registry';
import type { ModelAsset, ModelEntry } from '../src/unit-models/assets';
import { partPose, bodyPose, cycleSeconds } from '../src/unit-models/pose';
function asset(): ModelAsset {
    const scene = generate('infantry', 1),
        stats = geometryStats(scene);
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
    return {
        entry: {
            key: 'infantry-lod1',
            id: 'infantry',
            category: 'land',
            lod: 1,
            preset: 'generic',
            ...stats,
            combatAnchors: scene.userData.combatAnchors,
        } as ModelEntry,
        scene,
        parts,
        extent: Math.max(...stats.bounds.size),
    };
}
test('visible formation filter excludes dead and concealed hostile units', () => {
    assert.equal(
        visibleFormation({ strength: 100, tag: 'FRA', province: 5 }, 'GER', new Set([1])),
        false,
    );
    assert.equal(
        visibleFormation({ strength: 100, tag: 'GER', province: 5 }, 'GER', new Set([1])),
        true,
    );
    assert.equal(visibleFormation({ strength: 0, tag: 'GER', province: 5 }, 'GER'), false);
});
test('layer caps, selected priority, strategic zero, asset fallback and disposal', () => {
    const a = asset(),
        scene = new T.Scene();
    let disposed = false,
        loads = 0;
    const cache = {
        get requests() {
            return loads;
        },
        size: 1,
        errors: 0,
        get: (k: string) => (k === a.entry.key ? a : undefined),
        load: async () => {
            loads++;
            return undefined;
        },
        isRequested: () => false,
        dispose: () => {
            disposed = true;
        },
    };
    const layer = new UnitModelLayer(
        scene,
        () => {},
        () => 0,
        cache,
    );
    const candidates: Miniature[] = Array.from({ length: 100 }, (_, i) => ({
        unitId: i,
        provinceId: i,
        id: 'infantry',
        kind: 'land',
        x: 10 + (i % 10) * 2,
        y: 10 + Math.floor(i / 10) * 2,
        heading: 0,
        palette: 'generic',
        preset: 'generic',
        selected: i === 99,
        organization: 100,
        reserve: false,
        pose: 'idle',
    }));
    const v: ModelView = {
        width: 1000,
        height: 1000,
        zoom: 7.99,
        ox: 0,
        oy: 0,
        tilt: 0,
        enabled: true,
        effects: true,
        phase: 0,
    };
    assert.equal(layer.update(candidates, v), false);
    assert.equal(loads, 0);
    layer.update(candidates, { ...v, zoom: 8 });
    let d = layer.diagnostics();
    assert.equal(d.stacks, 100);
    assert.equal(d.submitted, 64);
    assert.equal(d.overflow, 36);
    assert.ok(d.triangles <= limits.triangles);
    assert.ok(d.drawCalls <= limits.batches);
    assert.equal(layer.hit(d.selectedHit!.x, d.selectedHit!.y)?.unitId, 99);
    layer.update(candidates, { ...v, zoom: 20 });
    d = layer.diagnostics();
    assert.equal(d.lod, 2);
    assert.equal(d.selectedModel, 'infantry-lod1');
    assert.ok(loads > 0);
    layer.update(candidates, v);
    assert.equal(layer.diagnostics().instances, 0);
    assert.equal(layer.root.visible, false);
    layer.dispose();
    assert.equal(disposed, true);
    assert.equal(scene.children.length, 0);
    assert.equal(layer.update(candidates, { ...v, zoom: 20 }), false);
});
test('movement pose changes moving parts but reduced motion is identity', () => {
    const a = asset(),
        part = a.parts.find((p) => p.name.startsWith('leg_'))!;
    assert.notDeepEqual(partPose(part, 0.25, 'move', true).elements, part.matrix.elements);
    assert.deepEqual(partPose(part, 0.25, 'move', false).elements, part.matrix.elements);
    assert.deepEqual(partPose(part, 0.25, 'idle', true).elements, part.matrix.elements);
    for (const domain of ['air', 'naval'])
        assert.notDeepEqual(
            bodyPose(domain, 0.25, 'move', true).elements,
            new T.Matrix4().elements,
        );
});

test('combat cues are bounded, state gated, and vanish when animation stops', () => {
    const a = asset(),
        scene = new T.Scene();
    const cache = {
        requests: 0,
        size: 1,
        errors: 0,
        get: (key: string) => (key === a.entry.key ? a : undefined),
        load: async () => undefined,
        isRequested: () => true,
        dispose: () => {},
    };
    const layer = new UnitModelLayer(
        scene,
        () => {},
        () => 0,
        cache,
    );
    const unit: Miniature = {
        unitId: 0,
        provinceId: 1,
        id: 'infantry',
        kind: 'land',
        x: 10,
        y: 10,
        heading: 0,
        palette: 'generic',
        preset: 'generic',
        selected: true,
        organization: 100,
        reserve: false,
        pose: 'combat',
    };
    const view: ModelView = {
        width: 800,
        height: 800,
        zoom: 8,
        ox: 0,
        oy: 0,
        tilt: 0,
        enabled: true,
        effects: true,
        phase: cycleSeconds('infantry', 'combat') * 0.18,
    };
    layer.update([unit], view);
    // The entrance is not a shot; wait for the real combat loop.
    assert.equal(layer.diagnostics().combatCues, 0);
    layer.update([unit], { ...view, phase: view.phase + cycleSeconds('infantry', 'combat') });
    assert.ok(layer.diagnostics().combatCues > 0);
    assert.ok(layer.diagnostics().drawCalls <= limits.batches);
    assert.ok(layer.diagnostics().triangles <= limits.triangles);
    layer.update([unit], { ...view, phase: view.phase + 1.35, animating: false });
    assert.equal(layer.diagnostics().combatCues, 0);
    layer.update([unit], { ...view, phase: view.phase + 1.35, effects: false });
    assert.equal(layer.diagnostics().combatCues, 0);
    layer.update([{ ...unit, pose: 'move' }], { ...view, phase: view.phase + 1.35 });
    assert.equal(layer.diagnostics().combatCues, 0);
    layer.dispose();
});
