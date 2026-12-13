import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld } from '../src/game.ts';
import type { Province } from '../src/types.ts';
import {
    createCustomSetup,
    applyCustomSetup,
    validateCustomSetup,
    CUSTOM_BUDGETS,
    CUSTOM_DEPLOYMENT_OPTIONS,
} from '../src/custom.ts';

function province(id: number, tag: string, terrain: Province['terrain'] = 'plains'): Province {
    return {
        id,
        name: 'P' + id,
        owner: tag,
        controller: tag,
        terrain,
        x: id,
        y: 0,
        neighbors: [],
        ic: 100,
        vp: 5,
        infrastructure: 100,
        port: id === 0 ? 5 : 0,
        airbase: id === 0 ? 5 : 0,
        fort: 0,
        resources: {},
        supply: 0,
    };
}
function world() {
    const w = newWorld(
        {
            provinces: [
                province(0, 'GER'),
                province(1, 'GER'),
                province(2, 'POL'),
                province(3, '', 'sea'),
            ],
            names: { GER: 'Germany', POL: 'Poland' },
            capitals: { GER: 0, POL: 2 },
        },
        'GER',
    );
    // Isolate from changes in historical fallback.
    w.nations.GER.neutrality = 65;
    w.nations.GER.tech = { industry: 1, infantry: 1 };
    w.nations.GER.relations.POL = 0;
    w.nations.POL.relations.GER = 0;
    for (const key of Object.keys(
        w.nations.GER.resources,
    ) as (keyof typeof w.nations.GER.resources)[])
        w.nations.GER.resources[key] = key === 'manpower' ? 100000 : 10000;
    return w;
}
test('custom setup is deterministic, budgeted, and charges actual stock', () => {
    const a = world(),
        b = world(),
        s = createCustomSetup('GER');
    s.neutralitySteps = 2;
    s.relations = ['POL'];
    s.technology = ['logistics', 'supply'];
    s.deployments = [
        { item: 'infantry', province: 1, count: 2 },
        { item: 'fighter', province: 0, count: 1 },
    ];
    const before = structuredClone(a),
        preview = validateCustomSetup(a, s);
    assert.ok(preview.ok, preview.errors.join('; '));
    assert.deepEqual(a, b);
    assert.equal(preview.spent.diplomacy, 14);
    assert.equal(
        preview.remaining.deployment,
        CUSTOM_BUDGETS.deployment - preview.spent.deployment,
    );
    assert.deepEqual(applyCustomSetup(a, s), preview);
    assert.ok(applyCustomSetup(b, s).ok);
    assert.deepEqual(a, b);
    assert.equal(a.nations.GER.neutrality, 55);
    assert.equal(a.nations.GER.tech.logistics, 1);
    assert.equal(a.nations.GER.tech.supply, 1);
    assert.equal(a.nations.POL.relations.GER, 20);
    assert.equal(a.units.length, before.units.length + 3);
    assert.equal(a.nextUnitId, before.nextUnitId + 3);
    assert.deepEqual(
        a.units.slice(-3).map((u) => u.province),
        [1, 1, 0],
    );
    assert.equal(
        a.nations.GER.resources.manpower,
        before.nations.GER.resources.manpower - preview.resources.manpower!,
    );
    assert.equal(
        a.nations.GER.resources.supplies,
        before.nations.GER.resources.supplies - preview.resources.supplies!,
    );
    const applied = structuredClone(a);
    assert.equal(applyCustomSetup(a, s).ok, false);
    assert.deepEqual(a, applied);
});
test('all invalid choices are atomic', () => {
    const cases = [
        { neutralitySteps: -1 },
        { neutralitySteps: 4, relations: ['POL'] },
        { relations: ['POL', 'POL'] },
        { relations: ['GER'] },
        { technology: ['missing'] },
        { technology: ['logistics'] },
        { technology: ['armor', 'armor'] },
        { technology: ['armor', 'air', 'naval', 'supply', 'education', 'infantry'] },
        { deployments: [{ item: 'infantry', province: 2, count: 1 }] },
        { deployments: [{ item: 'infantry', province: 3, count: 1 }] },
        { deployments: [{ item: 'fighter', province: 1, count: 1 }] },
        { deployments: [{ item: 'destroyer', province: 1, count: 1 }] },
        { deployments: [{ item: 'infantry', province: 0, count: 0 }] },
        { deployments: [{ item: 'infantry', province: 0, count: 30 }] },
        { deployments: [{ item: 'ic', province: 0, count: 1 }] },
        { tag: 'POL' },
    ];
    for (const patch of cases) {
        const w = world(),
            before = structuredClone(w),
            s = { ...createCustomSetup('GER'), ...patch };
        assert.equal(applyCustomSetup(w, s).ok, false, JSON.stringify(patch));
        assert.deepEqual(w, before);
    }
});
test('controlled ownership and cumulative resource costs are enforced', () => {
    const w = world(),
        s = createCustomSetup('GER');
    s.deployments = [{ item: 'infantry', province: 1, count: 1 }];
    w.provinces[1].controller = 'POL';
    assert.equal(validateCustomSetup(w, s).ok, false);
    w.provinces[1].controller = 'GER';
    const cost = CUSTOM_DEPLOYMENT_OPTIONS.find((b) => b.id === 'infantry')!.resources.manpower;
    w.nations.GER.resources.manpower = cost;
    s.deployments.push({ ...s.deployments[0] });
    const before = structuredClone(w);
    assert.equal(applyCustomSetup(w, s).ok, false);
    assert.deepEqual(w, before);
});
