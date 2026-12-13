import { test } from 'node:test';
import assert from 'node:assert/strict';
import { politicalWeight, smoothstep } from '../src/terrain-material';
import { MAX_MAP_ZOOM } from '../src/map-borders';

test('political view preserves dominant national colors at all zoom levels', () => {
    assert.equal(politicalWeight('political', 0.6), 0.9);
    assert.equal(politicalWeight('political', 4), 0.75);
    assert.equal(politicalWeight('political', 12), 0.65);
    assert.equal(politicalWeight('political', MAX_MAP_ZOOM), 0.65);
    let previous = 1;
    for (let z = 0.5; z <= MAX_MAP_ZOOM; z += 0.05) {
        const weight = politicalWeight('political', z);
        assert.ok(weight >= 0.6 && weight <= previous + 1e-10);
        assert.ok(previous === 1 || previous - weight < 0.01);
        previous = weight;
    }
    for (const z of [0.6, 4, 12, 48]) {
        assert.equal(politicalWeight('terrain', z), 0);
        for (const mode of [
            'supply',
            'industry',
            'diplomacy',
            'infrastructure',
            'victory',
            'weather',
        ] as const)
            assert.equal(politicalWeight(mode, z), 1);
    }
    assert.equal(smoothstep(2, 18, 2), 0);
    assert.equal(smoothstep(2, 18, 18), 1);
});
