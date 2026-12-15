import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld } from '../src/game.ts';
import { type Province, type Unit, warKey } from '../src/types.ts';
import { setSpyMission } from '../src/politics/strategy.ts';
import {
    ensurePlans,
    createPlan,
    previewPlan,
    preparePlan,
    executePlan,
    pausePlan,
    returnToPlan,
    removePlan,
    hourlyPlans,
    visibleProvinceIds,
} from '../src/command/plans.ts';
import { haltUnits, issueOrders, previewOrders } from '../src/command/military.ts';

function province(id: number, owner: string, neighbors: number[]): Province {
    return {
        id,
        owner,
        controller: owner,
        neighbors,
        name: 'P' + id,
        terrain: 'plains',
        x: id,
        y: 0,
        ic: 10,
        vp: 1,
        infrastructure: 100,
        port: 0,
        airbase: 0,
        fort: 0,
        resources: {},
        supply: 0,
    };
}
function unit(id: number, tag: string, province: number, strength = 100): Unit {
    return {
        id,
        tag,
        province,
        name: 'U' + id,
        kind: 'land',
        brigades: ['infantry'],
        strength,
        organization: 100,
        supply: 100,
        fuel: 100,
        order: [],
        progress: 0,
        parent: null,
        experience: 0,
    };
}
function fixture() {
    const w = newWorld(
        {
            provinces: [
                province(10, 'GER', [20]),
                province(20, 'POL', [10, 30]),
                province(30, 'POL', [20, 40]),
                province(40, 'POL', [30]),
                province(50, 'ITA', [60]),
                province(60, 'POL', [50]),
                province(70, 'POL', []),
                province(80, 'SWE', [90]),
                province(90, 'POL', [80]),
                province(100, 'POL', []),
            ],
            names: { GER: 'Germany', POL: 'Poland', ITA: 'Italy', SWE: 'Sweden' },
            capitals: { GER: 10, POL: 30, ITA: 50, SWE: 80 },
        },
        'GER',
    );
    w.nations.GER.faction = w.nations.ITA.faction = 'axis';
    w.nations.POL.faction = w.nations.SWE.faction = 'neutral';
    w.nations.GER.spies = {};
    w.wars = [warKey('GER', 'POL')];
    w.units = [
        unit(1, 'GER', 10),
        unit(2, 'ITA', 50),
        unit(3, 'POL', 40),
        unit(4, 'POL', 70, 0),
        unit(5, 'SWE', 80),
        unit(6, 'POL', 100),
    ];
    return w;
}

test('plan preview/drawing is pure; preparation, execution and manual halt have one owner', () => {
    const w = fixture();
    const hq = { ...unit(7, 'GER', 10), kind: 'hq' as const };
    w.units.push(hq);
    const u = w.units[0];
    u.parent = hq.id;
    const intent = {
        name: 'North',
        ownerId: hq.id,
        unitIds: [u.id],
        front: [10],
        objectives: [20],
        stance: 'attack' as const,
    };
    const before = JSON.stringify(w);
    assert.equal(previewPlan(w, 'GER', intent).valid, true);
    assert.equal(JSON.stringify(w), before);
    assert.equal(createPlan(w, 'POL', intent), undefined);
    const p = createPlan(w, 'GER', intent)!;
    assert.equal(p.status, 'draft');
    assert.equal(u.command, undefined);
    assert.deepEqual(u.order, []);
    hourlyPlans(w);
    assert.deepEqual(u.order, []);
    assert.equal(executePlan(w, 'GER', p.id), false);
    assert.ok(preparePlan(w, 'GER', p.id));
    assert.equal(p.status, 'ready');
    assert.deepEqual(u.command?.authority, { kind: 'plan', planId: p.id });
    assert.ok(executePlan(w, 'GER', p.id));
    assert.deepEqual(u.order, [20]);
    assert.ok(haltUnits(w, 'GER', [u.id]));
    for (let i = 0; i < 48; i++) {
        w.hour++;
        hourlyPlans(w);
    }
    assert.deepEqual(u.order, []);
    assert.equal(u.command?.authority.kind, 'manual');
    assert.ok(returnToPlan(w, 'GER', p.id, u.id));
    assert.ok(preparePlan(w, 'GER', p.id));
    assert.ok(executePlan(w, 'GER', p.id));
    assert.ok(pausePlan(w, 'GER', p.id));
    assert.deepEqual(u.order, []);
    assert.ok(removePlan(w, 'GER', p.id));
    assert.equal(u.command, undefined);
    assert.equal(ensurePlans(w).plans.length, 0);
});
test('mixed selection is rejected atomically; previews do not mutate', () => {
    const w = fixture();
    const snapshot = JSON.stringify(w);
    const preview = previewOrders(w, 'GER', [1, 2], 20);
    assert.deepEqual(preview.rejected, [2]);
    assert.equal(JSON.stringify(w), snapshot);
    assert.equal(issueOrders(w, 'GER', [1, 2], 20), false);
    assert.equal(JSON.stringify(w), snapshot);
});
test('noncontiguous front and unavailable positioning cannot issue partial plan orders', () => {
    const w = fixture();
    const hq = { ...unit(7, 'GER', 10), kind: 'hq' as const };
    const a = w.units[0],
        b = unit(8, 'GER', 70);
    a.parent = b.parent = hq.id;
    w.units.push(hq, b);
    const intent = {
        name: 'Front',
        ownerId: hq.id,
        unitIds: [a.id, b.id],
        front: [10],
        objectives: [20],
        stance: 'attack' as const,
    };
    const p = createPlan(w, 'GER', intent)!;
    const before = JSON.stringify(w);
    assert.equal(preparePlan(w, 'GER', p.id), false);
    assert.equal(JSON.stringify(w), before);
    assert.equal(
        previewPlan(w, 'GER', { ...intent, unitIds: [a.id], front: [10, 50] }, p.id).valid,
        false,
    );
});

test('fog reveals friendly formations, adjacent provinces and occupied targets of strong spy networks', () => {
    const w = fixture();
    const sorted = () => [...visibleProvinceIds(w, 'GER')].sort((a, b) => a - b);
    assert.deepEqual(sorted(), [10, 20, 50, 60]);
    w.nations.GER.spies.POL = 4;
    assert.deepEqual(sorted(), [10, 20, 50, 60]);
    assert.ok(setSpyMission(w, 'GER', 'POL', 'military'));
    assert.deepEqual(sorted(), [10, 20, 40, 50, 60, 100]);
    assert.ok(setSpyMission(w, 'GER', 'POL', 'none'));
    w.nations.GER.spies.POL = 5;
    w.nations.GER.spies.SWE = 10;
    const snapshot = JSON.stringify(w);
    assert.deepEqual(sorted(), [10, 20, 40, 50, 60, 100]);
    assert.equal(JSON.stringify(w), snapshot);
    assert.equal(visibleProvinceIds(w, 'MISSING').size, 0);
    w.wars = [];
    assert.deepEqual(sorted(), [10, 20, 50, 60]);
});

test('neutral factions do not share sight and occupation follows controller', () => {
    const w = fixture();
    w.nations.GER.faction = w.nations.ITA.faction = 'neutral';
    w.provinces.find((p) => p.id === 30)!.controller = 'GER';
    assert.deepEqual(
        [...visibleProvinceIds(w, 'GER')].sort((a, b) => a - b),
        [10, 20, 30],
    );
});

test('preparation preserves an existing manual halt until explicit return', () => {
    const w = fixture();
    const hq = { ...unit(7, 'GER', 10), kind: 'hq' as const };
    const a = w.units[0],
        b = unit(8, 'GER', 10);
    a.parent = b.parent = hq.id;
    w.units.push(hq, b);
    assert.ok(haltUnits(w, 'GER', [b.id]));
    const p = createPlan(w, 'GER', {
        name: 'Front',
        ownerId: hq.id,
        unitIds: [a.id, b.id],
        front: [10],
        objectives: [20],
        stance: 'attack',
    })!;
    const held = JSON.stringify(b.command);
    assert.ok(preparePlan(w, 'GER', p.id));
    assert.equal(p.status, 'ready');
    assert.equal(previewPlan(w, 'GER', p, p.id).controlled, 1);
    assert.ok(executePlan(w, 'GER', p.id));
    assert.deepEqual(a.order, [20]);
    assert.deepEqual(b.order, []);
    assert.equal(JSON.stringify(b.command), held);
    assert.ok(returnToPlan(w, 'GER', p.id, b.id));
    w.hour = 24;
    hourlyPlans(w);
    assert.deepEqual(b.order, [20]);
});

test('preview and execution reject an unreachable objective without partial orders', () => {
    const w = fixture();
    const hq = { ...unit(7, 'GER', 10), kind: 'hq' as const };
    const u = w.units[0];
    u.parent = hq.id;
    w.units.push(hq);
    const p = createPlan(w, 'GER', {
        name: 'Disconnected objectives',
        ownerId: hq.id,
        unitIds: [u.id],
        front: [10],
        objectives: [20, 70],
        stance: 'attack',
    })!;
    assert.ok(preparePlan(w, 'GER', p.id));
    assert.equal(p.status, 'ready');
    const before = JSON.stringify(w);
    const preview = previewPlan(w, 'GER', p, p.id);
    assert.equal(preview.canExecute, false);
    assert.equal(preview.executionReason, 'No legal route to objective');
    assert.equal(executePlan(w, 'GER', p.id), false);
    assert.equal(JSON.stringify(w), before);
});

test('execution suspends exhausted formations and blocks a newly inaccessible transit route', () => {
    const w = fixture();
    const hq = { ...unit(7, 'GER', 10), kind: 'hq' as const };
    const u = w.units[0];
    u.parent = hq.id;
    w.units.push(hq);
    const p = createPlan(w, 'GER', {
        name: 'Advance',
        ownerId: hq.id,
        unitIds: [u.id],
        front: [10],
        objectives: [30],
        stance: 'attack',
    })!;
    assert.ok(preparePlan(w, 'GER', p.id));
    assert.ok(executePlan(w, 'GER', p.id));
    assert.deepEqual(u.order, [20, 30]);
    u.supply = 34;
    w.hour = 1;
    hourlyPlans(w);
    assert.equal(p.status, 'executing');
    assert.deepEqual(u.order, []);
    u.supply = 100;
    w.hour = 24;
    hourlyPlans(w);
    assert.deepEqual(u.order, [20, 30]);
    w.provinces.find((q) => q.id === 20)!.controller = 'SWE';
    w.hour++;
    hourlyPlans(w);
    assert.equal(p.status, 'blocked');
    assert.deepEqual(u.order, []);
    assert.match(p.reason, /legal route/);
});

test('preparation distributes formations across a contiguous defensive front', () => {
    const w = fixture();
    w.provinces.find((q) => q.id === 20)!.controller = 'GER';
    const hq = { ...unit(7, 'GER', 10), kind: 'hq' as const };
    const units = [w.units[0], unit(8, 'GER', 10), unit(9, 'GER', 10)];
    for (const u of units) u.parent = hq.id;
    w.units.push(hq, ...units.slice(1));
    const p = createPlan(w, 'GER', {
        name: 'Defend',
        ownerId: hq.id,
        unitIds: units.map((u) => u.id),
        front: [10, 20],
        objectives: [],
        stance: 'defend',
    })!;
    assert.ok(preparePlan(w, 'GER', p.id));
    assert.deepEqual(
        units.map((u) => u.order.at(-1) ?? u.province),
        [10, 20, 10],
    );
});
