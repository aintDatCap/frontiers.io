import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, tick, save, load, type MapData } from '../src/game';
import { queueFormationBatch } from '../src/economy/economy';
import { queueResearchGoal, setResearchPolicy } from '../src/economy/research-system';
import { industry, INPUTS } from '../src/economy/industrial-core';
import {
    queueLine,
    equipmentRequirements,
    equipmentReadiness,
    applyEquipmentDamage,
} from '../src/economy/equipment';
import { availableEstablishments } from '../src/economy/industry-establishments';
import { createPlan, preparePlan, executePlan, hourlyPlans } from '../src/command/plans';
import { declareWar } from '../src/politics/diplomacy';
import { assignHQ } from '../src/command/operations';
import { haltUnits, hourlyMilitary } from '../src/command/military';

function scenario(): MapData {
    return {
        provinces: Array.from({ length: 6 }, (_, id) => {
            const tag = id < 3 ? 'GER' : 'POL';
            return {
                id,
                name: 'Province ' + id,
                owner: tag,
                controller: tag,
                terrain: 'plains',
                x: id,
                y: 0,
                neighbors: [id - 1, id + 1].filter((i) => i >= 0 && i < 6),
                ic: 100,
                vp: 10,
                infrastructure: 100,
                port: 0,
                airbase: 3,
                fort: 0,
                supply: 100,
                resources: {
                    energy: 500,
                    coal: 500,
                    metal: 500,
                    rares: 100,
                    oil: 100,
                    aluminum: 100,
                    copper: 100,
                    rubber: 100,
                },
            };
        }),
        names: { GER: 'Germany', POL: 'Poland' },
        capitals: { GER: 0, POL: 5 },
    };
}

test('integrated campaign: manufacture, train, research, command and replenish under one ledger', () => {
    const w = newWorld(scenario(), 'GER');
    const n = w.nations.GER;
    for (const nation of Object.values(w.nations)) nation.ai = false;
    const s = industry(n);
    s.management = 'manual';
    s.lines = [];
    s.inventory = {};
    const before = n.resources.manpower;
    const originalIds = new Set(w.units.map((u) => u.id));
    const hq = w.units.find((u) => u.tag === n.tag && u.kind === 'hq')!;
    assert.ok(hq);
    assert.ok(queueFormationBatch(w, n.tag, 'infantry', 0, false, 5, 50, hq.id));
    assert.equal(n.resources.manpower, before - 45000);
    const count = availableEstablishments(w, n, 'armament');
    assert.ok(count >= 10);
    assert.ok(queueLine(w, n.tag, 'rifle_1936', Math.floor(count * 0.85)));
    assert.ok(queueLine(w, n.tag, 'support_1936', Math.floor(count * 0.1)));
    assert.ok(setResearchPolicy(w, n.tag, { investment: 'high' }));
    assert.ok(queueResearchGoal(w, n.tag, 'industry:2'));
    tick(w, 24);
    assert.ok(n.production.some((j) => j.progress > 0));
    assert.ok(s.lines.some((l) => l.produced > 0));
    const total = () => w.units.filter((u) => u.tag === n.tag && !originalIds.has(u.id));
    for (let day = 0; day < 360 && (total().length < 5 || n.tech.industry < 2); day++) tick(w, 24);
    assert.equal(total().length, 5, 'all queued formations actually deploy');
    assert.ok(n.tech.industry >= 2, 'research goal completed during preparation');
    for (const u of total()) {
        assert.equal(equipmentReadiness(u, n), 1);
        assert.equal(u.parent, hq.id);
    }
    const unit = total()[0];
    assert.ok(assignHQ(w, unit.id, hq.id));
    const plan = createPlan(w, n.tag, {
        name: 'Defend',
        ownerId: hq.id,
        unitIds: [unit.id],
        front: [0],
        objectives: [],
        stance: 'defend',
    });
    assert.ok(plan);
    for (let day = 0; day < 30 && (unit.supply < 35 || unit.organization < 35); day++) tick(w, 24);
    assert.ok(preparePlan(w, n.tag, plan.id));
    assert.equal(plan.status, 'ready');
    assert.ok(executePlan(w, n.tag, plan.id));
    assert.ok(haltUnits(w, n.tag, [unit.id]));
    hourlyPlans(w);
    assert.equal(unit.command?.authority.kind, 'manual');
    assert.deepEqual(unit.order, []);
    const rifle = equipmentRequirements(unit.brigades).rifle;
    assert.ok(rifle > 0);
    // A real combat damage event feeds the same equipment-loss ledger and replacement demand.
    assert.ok(declareWar(w, 'GER', 'POL'));
    const ready = equipmentReadiness(unit, n);
    applyEquipmentDamage(w, unit, 10, 'combat');
    assert.ok(equipmentReadiness(unit, n) < ready);
    const after = equipmentReadiness(unit, n);
    tick(w, 24 * 15);
    assert.ok(equipmentReadiness(unit, n) > after);
    for (const key of INPUTS) {
        const f = s.flows[key];
        assert.ok(
            Math.abs(
                f.opening +
                    f.extraction +
                    f.imports -
                    f.exports +
                    f.produced -
                    f.used -
                    f.overflow -
                    f.closing,
            ) < 1e-5,
            key,
        );
    }
    const restored = load(save(w));
    assert.deepEqual(restored, w);
    tick(w, 24);
    tick(restored, 24);
    assert.deepEqual(restored, w);
});

test('a draft or paused plan cannot smuggle an executable route through a save', () => {
    const w = newWorld(scenario(), 'GER');
    const u = w.units.find((u) => u.tag === 'GER' && u.kind === 'land')!;
    const hq = w.units.find((u) => u.tag === 'GER' && u.kind === 'hq')!;
    u.province = 0;
    assert.ok(assignHQ(w, u.id, hq.id));
    const p = createPlan(w, 'GER', {
        name: 'Defend',
        ownerId: hq.id,
        unitIds: [u.id],
        front: [1],
        objectives: [],
        stance: 'defend',
    })!;
    assert.ok(p);
    assert.deepEqual(load(save(w)), w);
    u.command = {
        authority: { kind: 'plan', planId: p.id },
        task: { kind: 'move', friendlyOnly: true },
    };
    u.order = [1];
    for (const status of ['draft', 'paused', 'blocked', 'ready'] as const) {
        p.status = status;
        assert.throws(() => load(save(w)), /Invalid save: operational plan/);
    }
    p.status = 'preparing';
    assert.deepEqual(load(save(w)), w);
    u.command.task = { kind: 'move', friendlyOnly: false };
    assert.throws(() => load(save(w)), /Invalid save: operational plan/);
    u.command.task = { kind: 'move', friendlyOnly: true };
    w.plans!.plans.push({ ...p, id: w.plans!.nextPlanId++ });
    assert.throws(() => load(save(w)), /Invalid save: operational plan/);
});

test('replacement scheduler rejects corrupted allocation offsets', () => {
    const w = newWorld(scenario(), 'GER');
    w.nations.GER.industry!.gearAllocation = { rifle: { 'u:1': 7 } };
    assert.throws(() => load(save(w)), /Invalid save: industry/);
    w.nations.GER.industry!.gearAllocation.rifle['u:1'] = 2;
    assert.deepEqual(load(save(w)), w);
});

test('destroyed HQ is removed with no stale parent at save boundary', () => {
    const w = newWorld(scenario(), 'GER');
    const hq = w.units.find((u) => u.tag === 'GER' && u.kind === 'hq')!;
    const unit = w.units.find((u) => u.tag === 'GER' && u.kind === 'land')!;
    assert.ok(assignHQ(w, unit.id, hq.id));
    hq.strength = 0;
    hourlyMilitary(w);
    assert.equal(unit.parent, null);
    assert.deepEqual(load(save(w)), w);
});
