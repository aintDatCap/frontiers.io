import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, save, load } from '../src/game';
import {
    availableEstablishments,
    freeEstablishmentsAt,
    previewLineAssignments,
    reconcileEstablishments,
} from '../src/industry-establishments';
import { beginIndustryDay } from '../src/industrial-core';
import { queueIndustryProject } from '../src/industrial-projects';
import type { MapProvince } from '../src/types';

const province = (id: number, tag: string, neighbors: number[]): MapProvince => ({
    id,
    name: 'P' + id,
    owner: tag,
    controller: tag,
    neighbors,
    terrain: 'plains',
    x: id,
    y: 0,
    ic: 100,
    vp: 10,
    infrastructure: 100,
    port: 0,
    airbase: 0,
    fort: 0,
    resources: {},
    supply: 0,
});
function fixture(id = 10) {
    const w = newWorld(
        {
            provinces: [province(id, 'GER', [20]), province(20, 'POL', [id])],
            capitals: { GER: id, POL: 20 },
            names: { GER: 'Germany', POL: 'Poland' },
        },
        'GER',
    );
    const n = w.nations.GER,
        s = n.industry!,
        p = w.provinces[0];
    const lines = s.lines.filter((l) => s.models[l.model].sector === 'armament');
    for (const l of lines) l.assignments = {};
    assert.ok(lines.length >= 2);
    return { w, n, s, p, lines };
}

test('availability and preview preserve the existing v6 raw-key compatibility boundary', () => {
    // Characterization of pre-existing v6 aliases, not an endorsement of accepting them.
    // A format/validation fix must be made separately from a behavior-preserving refactor.
    for (const [id, alias] of [
        [10, '010'],
        [10, '1e1'],
        [0, ''],
        [0, ' '],
    ] as const) {
        const { w, n, p, lines } = fixture(id);
        const line = lines[0],
            installed = p.industry!.installed.armament;
        line.assignments = Object.fromEntries([[alias, 1]]);
        assert.deepEqual(load(save(w)), w);
        const before = save(w);
        assert.equal(freeEstablishmentsAt(n, p, 'armament'), installed);
        assert.equal(availableEstablishments(w, n, 'armament'), installed);
        assert.deepEqual(previewLineAssignments(w, n, 'armament', 1, line), { [id]: 1 });
        assert.equal(save(w), before);
        reconcileEstablishments(w);
        assert.deepEqual(line.assignments, { [id]: 1, [alias]: 1 });
        assert.equal(availableEstablishments(w, n, 'armament'), installed - 1);
        assert.equal(availableEstablishments(w, n, 'armament', line.id), installed);
        reconcileEstablishments(w);
        assert.deepEqual(line.assignments, { [id]: 1, [alias]: 1 });
        p.controller = 'POL';
        beginIndustryDay(w);
        assert.deepEqual(line.assignments, { [alias]: 1 });
    }
});

test('reconciliation reserves conversions before lines in ascending line ID order', () => {
    const { w, n, s, p, lines } = fixture();
    const [first, second] = [...lines].sort((a, b) => a.id - b.id);
    const capacity = p.industry!.installed.armament;
    assert.ok(
        queueIndustryProject(w, n.tag, {
            kind: 'retool',
            province: p.id,
            from: 'armament',
            sector: 'vehicle',
            amount: 2,
        }),
    );
    first.assignments = { [p.id]: capacity - 3 };
    second.assignments = { [p.id]: 4 };
    s.lines.reverse();
    reconcileEstablishments(w);
    assert.deepEqual(first.assignments, { [p.id]: capacity - 3 });
    assert.deepEqual(second.assignments, { [p.id]: 1 });
    assert.equal(freeEstablishmentsAt(n, p, 'armament'), 0);
    assert.equal(availableEstablishments(w, n, 'armament', second.id), 1);
    const before = save(w);
    assert.equal(previewLineAssignments(w, n, 'armament', 2, second), null);
    assert.equal(save(w), before);
});

test('strict save validation retains line-before-conversion failure precedence', () => {
    const { w, n, p, lines } = fixture();
    const capacity = p.industry!.installed.armament;
    assert.ok(
        queueIndustryProject(w, n.tag, {
            kind: 'retool',
            province: p.id,
            from: 'armament',
            sector: 'vehicle',
            amount: 1,
        }),
    );
    lines[0].assignments = { [p.id]: capacity + 1 };
    assert.throws(() => load(save(w)), {
        message: 'Invalid save: overcommitted industrial establishments',
    });
    lines[0].assignments = { [p.id]: capacity };
    assert.throws(() => load(save(w)), { message: 'Invalid save: invalid conversion commitment' });
    lines[0].assignments = { [p.id]: capacity - 1 };
    assert.deepEqual(load(save(w)), w);
});
