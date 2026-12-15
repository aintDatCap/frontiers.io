import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { BRIGADES } from '../src/command/military';
import { generate, geometryStats } from '../src/unit-models/generate';
import {
    archetypeFor,
    catalog,
    modelKey,
    palettes,
    paletteFor,
    presetFor,
    representative,
    tankPresets,
    unitLod,
    type Archetype,
} from '../src/unit-models/registry';
import type { Unit } from '../src/types';
const manifest = JSON.parse(readFileSync('public/models/units/manifest.json', 'utf8'));
test('all brigade families resolve to the right domain, 32 archetypes and 70 unique assets', () => {
    assert.equal(Object.keys(catalog).length, 32);
    assert.equal(manifest.entries.length, 70);
    for (const b of BRIGADES)
        assert.equal(catalog[archetypeFor({ kind: b.kind, brigades: [b.id] })], b.kind, b.id);
    assert.equal(archetypeFor({ kind: 'naval', brigades: ['unknown'] }), 'destroyer');
    assert.equal(archetypeFor({ kind: 'land', brigades: ['infantry', 'armor'] }), 'medium_armor');
    assert.equal(archetypeFor({ kind: 'air', brigades: ['transport'] }), 'transport_plane');
    const hashes = new Set<string>();
    for (const e of manifest.entries) {
        const bytes = readFileSync('public' + e.path);
        assert.equal(bytes.length, e.bytes);
        assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
        const hash = createHash('sha256').update(bytes).digest('hex');
        assert.ok(!hashes.has(hash), e.key);
        hashes.add(hash);
        assert.deepEqual(e.pivot, [0, 0, 0]);
        assert.ok(e.bounds.size.every((x: number) => x > 0 && Number.isFinite(x)));
        assert.ok(e.triangles > 0 && e.materials > 0);
    }
    for (const id of Object.keys(catalog) as Archetype[])
        for (const preset of id === 'medium_armor' ? tankPresets : (['generic'] as const)) {
            const low = manifest.entries.find((e: any) => e.key === modelKey(id, 1, preset));
            const high = manifest.entries.find((e: any) => e.key === modelKey(id, 2, preset));
            assert.ok(high.triangles > low.triangles, id);
            assert.deepEqual(
                geometryStats(generate(id, 1, preset)),
                geometryStats(generate(id, 1, preset)),
            );
            assert.equal(geometryStats(generate(id, 2, preset)).triangles, high.triangles);
        }
});
test('exact strategic threshold, tactical hysteresis, palettes, selected representative', () => {
    assert.equal(unitLod(7.999, 2), 0);
    assert.equal(unitLod(8), 1);
    assert.equal(unitLod(19.9), 1);
    assert.equal(unitLod(20), 2);
    assert.equal(unitLod(19.9, 2), 2);
    assert.equal(unitLod(19.7, 2), 1);
    assert.equal(Object.keys(palettes).length, 8);
    assert.equal(paletteFor('XXX'), 'generic');
    assert.equal(presetFor('GER'), 'german');
    assert.equal(presetFor('SOV'), 'soviet');
    assert.equal(presetFor('USA'), 'american');
    const a = { id: 1, kind: 'land', strength: 100, tag: 'GER' } as Unit,
        b = { id: 2, kind: 'air', strength: 100, tag: 'GER' } as Unit,
        c = { id: 3, kind: 'naval', strength: 0, tag: 'GER' } as Unit;
    assert.equal(representative([b, c, a], -1, 'GER')?.id, 1);
    assert.equal(representative([b, c, a], 2, 'GER')?.id, 2);
    assert.equal(representative([c], 3, 'GER'), undefined);
});
