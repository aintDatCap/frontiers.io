import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { politicalWeight, smoothstep } from '../src/terrain-material';
import { MAX_MAP_ZOOM } from '../src/map-borders';

test('political view transitions continuously from national colors to physical terrain', () => {
  assert.ok(politicalWeight('political', 0.6) > 0.95);
  assert.equal(politicalWeight('political', MAX_MAP_ZOOM), 0);
  let previous = 1;
  for (let z = 0.5; z <= MAX_MAP_ZOOM; z += 0.05) {
    const weight = politicalWeight('political', z);
    assert.ok(weight >= 0 && weight <= previous + 1e-10);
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
      assert.equal(politicalWeight(mode, z), 0.88);
  }
  assert.equal(smoothstep(2, 18, 2), 0);
  assert.equal(smoothstep(2, 18, 18), 1);
});

test('the offline geographic texture is bundled as a valid WebP asset', () => {
  const data = readFileSync(new URL('../public/terrain.webp', import.meta.url));
  assert.equal(data.toString('ascii', 0, 4), 'RIFF');
  assert.equal(data.toString('ascii', 8, 12), 'WEBP');
  assert.ok(data.length > 100_000 && data.length < 10_000_000);
});
