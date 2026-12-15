import { provinceIndex } from '../src/province-index';
import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, tick, save, load } from '../src/game.ts';
import { dailyEconomy, queueProduction } from '../src/economy/economy.ts';
import { queueResearchGoal, setResearchPolicy } from '../src/economy/research-system.ts';
import { INPUTS, allocateWork } from '../src/economy/industrial-core';
import { phaseRequirements } from '../src/economy/research-system';
import { issueOrder, hourlyMilitary, dailySupply, previewMove } from '../src/command/military.ts';
import { declareWar, peace, dailyPolitics } from '../src/politics/diplomacy.ts';
import { atWar, setLeadershipBudget, type Province } from '../src/types.ts';

function province(id: number, owner: string, neighbors: number[], sea = false): Province {
    return {
        id,
        name: 'P' + id,
        owner,
        controller: owner,
        neighbors,
        terrain: sea ? 'sea' : 'plains',
        x: id,
        y: 0,
        ic: sea ? 0 : 100,
        vp: sea ? 0 : 10,
        infrastructure: 100,
        port: id === 0 || id === 4 ? 5 : 0,
        airbase: 0,
        fort: 0,
        resources: {},
        supply: 0,
    };
}
function world() {
    return newWorld(
        {
            provinces: [
                province(0, 'GER', [2, 1, 3]),
                province(1, 'GER', [0, 4]),
                province(2, 'GER', [0, 4]),
                province(3, '', [0, 4], true),
                province(4, 'GER', [1, 2, 3, 5]),
                province(5, 'POL', [4]),
                province(6, 'GER', []),
            ],
            names: { GER: 'Germany', POL: 'Poland' },
            capitals: { GER: 0, POL: 5 },
        },
        'GER',
    );
}
test('new worlds and hourly/daily ticks are deterministic', () => {
    const a = world(),
        b = world();
    assert.deepEqual(a, b);
    tick(a, 72);
    for (let i = 0; i < 72; i++) tick(b);
    assert.equal(a.hour, 72);
    assert.deepEqual(a, b);
});
test('land pathfinding uses stable shortest route; invalid orders preserve route', () => {
    const w = world(),
        u = w.units.find((u) => u.tag === 'GER' && u.kind === 'land' && u.province === 0)!;
    assert.ok(u);
    assert.equal(issueOrder(w, u.id, 4), true);
    assert.deepEqual(u.order, [1, 4]);
    for (const target of [3, 5, 6, 999]) assert.equal(issueOrder(w, u.id, target), false);
    assert.equal(issueOrder(w, -1, 4), false);
    assert.deepEqual(u.order, [1, 4]);
    for (let i = 0; i < 40; i++) hourlyMilitary(w);
    assert.equal(u.province, 4);
    assert.deepEqual(u.order, []);
});
test('fleet crosses sea between friendly ports, not inland', () => {
    const w = world(),
        u = w.units.find((u) => u.tag === 'GER' && u.kind === 'naval')!;
    assert.ok(u);
    assert.equal(issueOrder(w, u.id, 1), false);
    assert.equal(issueOrder(w, u.id, 4), true);
    assert.deepEqual(u.order, [3, 4]);
    for (let i = 0; i < 20; i++) hourlyMilitary(w);
    assert.equal(u.province, 4);
    assert.deepEqual(u.order, []);
});
test('industrial inputs and oil conversion balance; scarcity limits actual work, not unrelated sectors', () => {
    const w = world(),
        n = w.nations.GER,
        r = n.resources,
        i = n.industry!;
    for (const p of w.provinces)
        if (p.controller === 'GER' && p.industry) {
            p.industry.hydro = 0;
            p.industry.deposits.coal.developed = 0;
        }
    r.coal = 0;
    dailyEconomy(w);
    assert.equal(r.energy, 0);
    assert.equal(i.flows.energy.produced, 0);
    assert.equal(
        i.lines.reduce((a, l) => a + l.output, 0),
        0,
    );
    assert.equal(i.used.armament, 0);
    assert.equal(i.flows.fuel.produced, 0);
    r.coal = 1000;
    w.hour += 24;
    dailyEconomy(w);
    assert.ok(i.flows.energy.produced > 0);
    assert.ok(i.used.armament > 0);
    assert.ok(i.flows.fuel.produced <= i.flows.oil.used);
    for (const nation of Object.values(w.nations))
        for (const key of INPUTS) {
            const f = nation.industry!.flows[key];
            assert.ok(Number.isFinite(nation.resources[key]) && nation.resources[key] >= 0);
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
                ) < 1e-6,
            );
        }
    r.energy = 10;
    r.aluminum = 0;
    r.metal = 10;
    i.used.aircraft = 0;
    i.used.armament = 0;
    assert.equal(
        allocateWork(n, 'aircraft', 2, { aluminum: 1, metal: 1, energy: 1 }, 'aircraft'),
        0,
    );
    assert.equal(r.metal, 10);
    assert.equal(allocateWork(n, 'armament', 2, { metal: 1, energy: 1 }, 'rifles'), 2);
    assert.equal(r.metal, 8);
});
test('supply allocation cannot spend more than stock', () => {
    const w = world(),
        n = w.nations.GER;
    n.resources.supplies = 1;
    n.resources.fuel = 1;
    dailySupply(w);
    assert.equal(n.resources.supplies, 0);
    assert.equal(n.resources.fuel, 0);
    assert.ok(
        w.units.every((u) => u.supply >= 0 && u.supply <= 100 && u.fuel >= 0 && u.fuel <= 100),
    );
});
test('war is symmetric, duplicate declarations rejected, peace restores occupation', () => {
    const w = world();
    assert.equal(declareWar(w, 'GER', 'GER'), false);
    assert.equal(declareWar(w, 'GER', 'missing'), false);
    assert.equal(declareWar(w, 'GER', 'POL'), true);
    assert.ok(atWar(w, 'POL', 'GER'));
    assert.equal(declareWar(w, 'POL', 'GER'), false);
    w.provinces[5].controller = 'GER';
    assert.equal(peace(w, 'POL', 'GER'), true);
    assert.equal(w.provinces[5].controller, 'POL');
    assert.equal(atWar(w, 'GER', 'POL'), false);
});
test('capture of all enemy victory points triggers surrender', () => {
    const w = world();
    assert.ok(declareWar(w, 'GER', 'POL'));
    w.provinces[5].controller = 'GER';
    dailyPolitics(w);
    assert.equal(w.provinces[5].owner, 'GER');
    assert.equal(
        w.units.some((u) => u.tag === 'POL'),
        false,
    );
    assert.equal(atWar(w, 'GER', 'POL'), false);
});
test('production and research validate requests and complete jobs', () => {
    const w = world(),
        n = w.nations.GER,
        count = w.units.length,
        id = w.nextUnitId;
    assert.equal(queueProduction(w, 'GER', 'missing', 0), false);
    assert.equal(queueProduction(w, 'GER', 'infantry', 5), false);
    assert.equal(queueProduction(w, 'GER', 'destroyer', 1), false);
    assert.ok(queueProduction(w, 'GER', 'infantry', 0));
    assert.ok(setResearchPolicy(w, 'GER', { investment: 'high' }));
    assert.ok(queueResearchGoal(w, 'GER', 'armor'));
    assert.equal(queueResearchGoal(w, 'GER', 'armor'), false);
    assert.equal(queueResearchGoal(w, 'GER', 'missing'), false);
    // Training cannot deploy a formation until its real equipment is available.
    n.production[0].progress = n.production[0].days;
    n.industry!.inventory = {};
    n.industry!.lines.forEach((l) => (l.paused = true));
    dailyEconomy(w);
    assert.equal(n.production.length, 1);
    assert.equal(w.units.length, count);
    // Supply an explicit fixture stock, and isolate the final research milestone.
    n.industry!.inventory.rifle_1936 = 7200;
    n.industry!.inventory.support_1936 = 240;
    const capability = (n.tech.armor ?? 0) + 1;
    const project = n.researchSystem!.programs['armor:' + capability]!;
    project.progress = 0.999999;
    w.hour += 24;
    dailyEconomy(w);
    assert.equal(n.production.length, 0);
    assert.equal(n.tech.armor, capability);
    assert.equal(n.researchSystem!.programs['armor:' + capability], undefined);
    assert.deepEqual(w.units.at(-1)!.equipment, { rifle_1936: 7200, support_1936: 240 });
    assert.equal(n.industry!.inventory.rifle_1936 ?? 0, 0);
    assert.equal(w.units.length, count + 1);
    assert.ok(w.units.some((u) => u.id === id && u.tag === 'GER' && u.kind === 'land'));
    assert.equal(w.nextUnitId, id + 1);
});
test('save round trip preserves state and future simulation', () => {
    const w = world();
    tick(w, 25);
    const restored = load(save(w));
    assert.deepEqual(restored, w);
    tick(restored, 48);
    tick(w, 48);
    assert.deepEqual(restored, w);
    assert.throws(() => load('{}'));
    assert.throws(() => load('not JSON'));
});

test('leadership allocation uses one validated pool totaling 100%', () => {
    const n = world().nations.GER;
    const before = { ...n.leadershipBudget };
    assert.equal(
        setLeadershipBudget(n, { research: 40, officers: 30, diplomacy: 20, espionage: 11 }),
        false,
    );
    assert.deepEqual(n.leadershipBudget, before);
    assert.ok(setLeadershipBudget(n, { research: 40, officers: 30, diplomacy: 20, espionage: 10 }));
    assert.equal(
        Object.values(n.leadershipBudget).reduce((a, b) => a + b, 0),
        100,
    );
});

test('save rejects orphan command authority and malformed plan geometry', () => {
    const w = world();
    const u = w.units.find((u) => u.tag === 'GER' && u.kind === 'land')!;
    const hq = w.units.find((u) => u.tag === 'GER' && u.kind === 'hq')!;
    assert.ok(u && hq);
    u.parent = hq.id;
    w.plans = {
        nextPlanId: 2,
        plans: [
            {
                id: 1,
                tag: 'GER',
                name: 'Defense',
                ownerId: hq.id,
                unitIds: [u.id],
                front: [u.province],
                objectives: [],
                stance: 'defend',
                color: 0xffc857,
                status: 'ready',
                reason: '',
            },
        ],
    };
    u.command = {
        authority: { kind: 'plan', planId: 1 },
        task: { kind: 'hold', reason: 'complete' },
    };
    u.order = [];
    const raw = save(w);
    assert.deepEqual(load(raw), w);
    const bad = JSON.parse(raw);
    bad.world.plans.plans[0].unitIds = [];
    assert.throws(() => load(JSON.stringify(bad)), /Invalid save: operational plan/);
    bad.world.plans.plans[0].unitIds = [u.id];
    bad.world.plans.plans[0].front = [999999];
    assert.throws(() => load(JSON.stringify(bad)), /Invalid save: operational plan/);
    const orphan = JSON.parse(raw);
    delete orphan.world.plans;
    assert.throws(() => load(JSON.stringify(orphan)), /Invalid save: operational plan/);
    const move = JSON.parse(raw);
    const formation = move.world.units.find((v: { id: number }) => v.id === u.id);
    delete formation.command;
    formation.order = [4];
    assert.throws(() => load(JSON.stringify(move)), /Invalid save: formation/);
});

test('movement preserves sparse numeric ties, missing neighbors and air transit rules', () => {
    const w = world();
    const u = w.units.find((u) => u.tag === 'GER' && u.kind === 'land' && u.province === 0)!;
    w.provinces = w.provinces.map((p) => ({
        ...p,
        id: p.id === 1 || p.id === 2 ? p.id * 10 : p.id,
        neighbors: p.neighbors.map((id) => (id === 1 || id === 2 ? id * 10 : id)),
    }));
    const origin = w.provinces.find((p) => p.id === 0)!;
    origin.neighbors.push(999);
    const original = [...origin.neighbors];
    assert.deepEqual(previewMove(w, 'GER', u.id, 4), [10, 4]);
    assert.deepEqual(previewMove(w, 'GER', u.id, 0), []);
    assert.deepEqual(origin.neighbors, original);

    u.kind = 'air';
    assert.deepEqual(previewMove(w, 'GER', u.id, 0), []);
    assert.equal(previewMove(w, 'GER', u.id, 4), undefined);
    w.provinces.find((p) => p.id === 4)!.airbase = 1;
    assert.deepEqual(previewMove(w, 'GER', u.id, 4), [3, 4]);
    assert.deepEqual(previewMove(w, 'GER', u.id, 4, true), [10, 4]);
});

test('province index shares live canonical objects and refreshes on topology replacement', () => {
    const w = world();
    const first = provinceIndex(w);
    assert.equal(provinceIndex(w), first);
    w.provinces[0].controller = 'POL';
    assert.equal(first.get(w.provinces[0].id), w.provinces[0]);
    assert.equal(first.get(w.provinces[0].id)?.controller, 'POL');
    w.provinces.push(province(77, 'GER', []));
    assert.equal(provinceIndex(w).get(77), w.provinces.at(-1));
    w.provinces = w.provinces.map((p) => ({ ...p }));
    const replacement = provinceIndex(w);
    assert.notEqual(replacement, first);
    assert.equal(replacement.get(77), w.provinces.at(-1));
});
