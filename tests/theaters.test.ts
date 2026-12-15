import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newWorld } from '../src/game';
import { belongsToGroup } from '../src/command/theaters';
import { createPlan, preparePlan, executePlan, hourlyPlans } from '../src/command/plans';
import { assignHQ } from '../src/command/operations';
import { declareWar, peace } from '../src/politics/diplomacy';
import { hourlyMilitary } from '../src/command/military';
import type { Province } from '../src/types';
const p = (id: number, tag: string, neighbors: number[]): Province => ({
    id,
    name: 'P' + id,
    owner: tag,
    controller: tag,
    terrain: 'plains',
    x: id,
    y: 0,
    neighbors,
    ic: 10,
    vp: 5,
    infrastructure: 100,
    port: 0,
    airbase: 0,
    fort: 0,
    resources: {},
    supply: 100,
});
const fixture = () =>
    newWorld(
        {
            provinces: [p(0, 'GER', [1]), p(1, 'GER', [0, 2]), p(2, 'POL', [1])],
            names: { GER: 'Germany', POL: 'Poland' },
            capitals: { GER: 0, POL: 2 },
        },
        'GER',
    );
test('group preparation is defensive at peace; explicit execution and peace control authority', () => {
    const w = fixture();
    const hq = w.units.find((u) => u.kind === 'hq' && u.tag === 'GER')!;
    const u = w.units.find((u) => u.kind === 'land' && u.tag === 'GER' && u.province === 0)!;
    assert.ok(assignHQ(w, u.id, hq.id));
    assert.ok(belongsToGroup(w, u, hq.id));
    const plan = createPlan(w, 'GER', {
        name: 'Front',
        ownerId: hq.id,
        unitIds: [u.id],
        front: [1],
        objectives: [2],
        stance: 'attack',
    })!;
    assert.ok(plan);
    assert.ok(preparePlan(w, 'GER', plan.id));
    assert.deepEqual(u.order, [1]);
    assert.equal(executePlan(w, 'GER', plan.id), false);
    for (let i = 0; i < 48; i++) {
        w.hour++;
        hourlyMilitary(w);
        hourlyPlans(w);
    }
    assert.equal(u.province, 1);
    assert.equal(plan.status, 'ready');
    assert.equal(executePlan(w, 'GER', plan.id), false);
    assert.ok(declareWar(w, 'GER', 'POL'));
    assert.ok(executePlan(w, 'GER', plan.id));
    assert.deepEqual(u.order, [2]);
    assert.ok(peace(w, 'GER', 'POL'));
    assert.deepEqual(u.order, []);
    assert.equal(plan.status, 'blocked');
});
test('group membership changes immediately release affected plan orders', () => {
    const w = fixture();
    const hq = w.units.find((u) => u.kind === 'hq' && u.tag === 'GER')!;
    const u = w.units.find((u) => u.kind === 'land' && u.tag === 'GER' && u.province === 0)!;
    assert.ok(assignHQ(w, u.id, hq.id));
    const plan = createPlan(w, 'GER', {
        name: 'Front',
        ownerId: hq.id,
        unitIds: [u.id],
        front: [1],
        objectives: [2],
        stance: 'attack',
    })!;
    assert.ok(preparePlan(w, 'GER', plan.id));
    assert.ok(assignHQ(w, u.id, null));
    assert.equal(u.command, undefined);
    assert.deepEqual(u.order, []);
    assert.deepEqual(plan.unitIds, []);
    assert.equal(plan.status, 'blocked');
});

test('peace preserves defensive preparation on an unaffected friendly route', () => {
    const w = fixture();
    const hq = w.units.find((u) => u.kind === 'hq' && u.tag === 'GER')!;
    const u = w.units.find((u) => u.kind === 'land' && u.tag === 'GER' && u.province === 0)!;
    assert.ok(assignHQ(w, u.id, hq.id));
    assert.ok(declareWar(w, 'GER', 'POL'));
    const plan = createPlan(w, 'GER', {
        name: 'Defend',
        ownerId: hq.id,
        unitIds: [u.id],
        front: [1],
        objectives: [],
        stance: 'defend',
    })!;
    assert.ok(preparePlan(w, 'GER', plan.id));
    assert.deepEqual(u.order, [1]);
    const before = JSON.stringify(u.command);
    assert.ok(peace(w, 'GER', 'POL'));
    assert.equal(plan.status, 'preparing');
    assert.deepEqual(u.order, [1]);
    assert.equal(JSON.stringify(u.command), before);
});
