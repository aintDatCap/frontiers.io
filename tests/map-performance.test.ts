import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapLod, provinceOpacity, terrainResolution } from '../src/map-lod';
import { simplifyBorder } from '../src/map-borders';
import { cameraTilt } from '../src/terrain-scene';

test('province boundaries are hidden until 8x and fade smoothly until 14x', () => {
    for (const z of [0.6, 1, 3.8, 4, 6, 7.999, 8]) assert.equal(provinceOpacity(z), 0);
    assert.equal(provinceOpacity(11), 0.5);
    assert.equal(provinceOpacity(14), 1);
    assert.equal(provinceOpacity(48), 1);
    let previous = 0;
    for (let z = 8; z <= 14; z += 0.01) {
        const value = provinceOpacity(z);
        assert.ok(value >= previous && value <= 1);
        previous = value;
    }
});

test('three geometry levels and movement-only resolution keep tactical quality at rest', () => {
    assert.equal(mapLod(3.999), 'strategic');
    assert.equal(mapLod(4), 'operational');
    assert.equal(mapLod(11.999), 'operational');
    assert.equal(mapLod(12), 'tactical');
    assert.equal(cameraTilt(4), 0);
    assert.ok(cameraTilt(8) > 0 && cameraTilt(8) < Math.PI / 6);
    assert.equal(cameraTilt(12), Math.PI / 6);
    for (const [z, movingDpr] of [
        [2, 0.75],
        [8, 0.85],
        [48, 1],
    ]) {
        assert.equal(terrainResolution(z, true, 2), movingDpr);
        assert.equal(terrainResolution(z, false, 2), 2);
        assert.equal(terrainResolution(z, false, 1), 1);
    }
});

test('strategic line simplification preserves common junctions and bounds detail', () => {
    const path = [0, 0, 1, 0.1, 2, -0.1, 3, 0.1, 4, 0, 5, 0];
    const simplified = simplifyBorder(path, 0.65);
    assert.deepEqual(simplified, [0, 0, 5, 0]);
    const bent = [0, 0, 1, 0.05, 2, 2, 3, 0.05, 4, 0];
    const curve = simplifyBorder(bent, 0.8);
    assert.deepEqual(curve, [0, 0, 2, 2, 4, 0]);
});
