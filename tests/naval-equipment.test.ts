import assert from 'node:assert/strict';
import test from 'node:test';
import { newWorld } from '../src/game';
import { industry, initializeIndustry } from '../src/economy/industrial-core';
import {
    initializeEquipment,
    equipCompletedUnit,
    queueLine,
    dailyProductionLines,
    updateLine,
} from '../src/economy/equipment';
import { cancelProduction } from '../src/personnel/manpower';
import { MATERIALS } from '../src/economy/industry-types';
import {
    advanceNavalJob,
    allocateNavalRefit,
    dockRemaining,
    militaryHull,
    navalJobEligible,
    type NavalJob,
} from '../src/economy/naval-equipment';
import type { Nation, Province, Unit, World } from '../src/types';

function fixture(): World {
    const p = (id: number, tag: string, port: number): Province => ({
        id,
        name: String(id),
        owner: tag,
        controller: tag,
        terrain: tag ? 'plains' : 'sea',
        x: id,
        y: 0,
        neighbors: id === 3 ? [0, 1, 2] : [3],
        ic: tag ? 100 : 0,
        vp: 4,
        infrastructure: 100,
        port,
        airbase: 0,
        fort: 0,
        resources: { manpower: 500 },
        supply: 100,
    });
    const w = newWorld(
        {
            provinces: [p(0, 'GER', 2), p(1, 'GER', 4), p(2, 'POL', 2), p(3, '', 0)],
            capitals: { GER: 0, POL: 2 },
            names: { GER: 'Germany', POL: 'Poland' },
        },
        'GER',
    );
    initializeIndustry(w);
    initializeEquipment(w);
    for (const n of Object.values(w.nations)) {
        n.ai = false;
        const s = industry(n);
        s.lines = [];
        s.inventory = {};
        n.production = [];
        for (const key of MATERIALS) n.resources[key] = 10000;
        n.resources.energy = 10000;
        n.resources.money = 10000;
        n.resources.supplies = 10000;
    }
    w.units = [];
    reset(w, w.nations.GER);
    return w;
}
function reset(w: World, n: Nation, small = 2, big = 4) {
    const s = industry(n);
    s.docks = {};
    s.siteWork = {};
    s.lineWork = {};
    let total = 0;
    let installed = 0;
    let assigned = 0;
    for (const [id, work] of [
        [0, small],
        [1, big],
    ]) {
        const p = w.provinces[id];
        assert.ok(p.industry);
        assert.ok(work <= p.port * 2);
        p.industry.installed.shipbuilding = work;
        if (p.controller !== n.tag) continue;
        installed += work;
        total += work;
        s.siteWork[id] = { civilian: 0, armament: 0, vehicle: 0, aircraft: 0, shipbuilding: 1 };
        let committed = 0;
        for (const l of s.lines) {
            if (s.models[l.model].sector !== 'shipbuilding') continue;
            const count = l.assignments[id] ?? 0;
            if (!count) continue;
            const ledger = (s.lineWork[l.id] ??= { effective: 0, used: 0, docks: {} });
            ledger.effective += count;
            ledger.docks[id] = count;
            committed += count;
        }
        assert.ok(committed <= work);
        assigned += committed;
        s.docks[id] = { effective: work, used: 0, committed, lineUsed: 0 };
    }
    s.installed.shipbuilding = installed;
    s.effective.shipbuilding = total;
    s.freeWork.shipbuilding = total - assigned;
    s.used.shipbuilding = 0;
}
function job(n: Nation, id: number, province = 0, item = 'destroyer'): NavalJob {
    const j: NavalJob = {
        id,
        item,
        province,
        progress: 0,
        cost: 5,
        days: 100,
        reservedPersonnel: 300,
    };
    n.production.push(j);
    return j;
}

test('military hulls require the right port size and controlled shipyard; convoys are not hull jobs', () => {
    const w = fixture(),
        n = w.nations.GER;
    assert.ok(navalJobEligible(w, n, 0, ['destroyer']));
    assert.equal(navalJobEligible(w, n, 0, ['carrier']), false);
    assert.ok(navalJobEligible(w, n, 1, ['carrier']));
    assert.equal(navalJobEligible(w, n, 2, ['destroyer']), false);
    assert.equal(navalJobEligible(w, n, 3, ['destroyer']), false);
    assert.equal(navalJobEligible(w, n, 0, ['fighter']), false);
    assert.equal(militaryHull(industry(n).models.convoy_1936), false);
    assert.equal(militaryHull(industry(n).models.destroyer_1936), true);
});

test('construction competes for local dock work and cannot borrow an idle distant slip or warehouse hull', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n);
    const a = job(n, 1),
        b = job(n, 2),
        c = job(n, 3, 1);
    s.inventory.destroyer_1936 = 1;
    assert.equal(advanceNavalJob(w, n, a, ['destroyer']), false);
    assert.equal(a.hullProgress?.destroyer, 2);
    assert.equal(dockRemaining(n, 0), 0);
    assert.equal(advanceNavalJob(w, n, b, ['destroyer']), false);
    assert.equal(b.hullProgress?.destroyer, 0);
    assert.equal(dockRemaining(n, 1), 4);
    assert.equal(advanceNavalJob(w, n, c, ['destroyer']), false);
    assert.equal(c.hullProgress?.destroyer, 4);
    assert.equal(s.used.shipbuilding, 6);
    assert.equal(s.inventory.destroyer_1936, 1);
    assert.deepEqual(a.equipment, {});
    assert.equal(a.hullProvince, 0);
    a.province = 1;
    reset(w, n);
    assert.equal(advanceNavalJob(w, n, a, ['destroyer']), false);
    assert.equal(a.hullProgress?.destroyer, 2);
    assert.equal(s.used.shipbuilding, 0);
});

test('resource shortages and occupation pause paid hull progress; phase completion transfers exact gear', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n),
        j = job(n, 1);
    const money = n.resources.money,
        metal = n.resources.metal;
    n.resources.money = 0;
    assert.equal(advanceNavalJob(w, n, j, ['destroyer']), false);
    assert.equal(j.hullProgress?.destroyer, 0);
    assert.equal(n.resources.metal, metal);
    n.resources.money = money;
    assert.equal(advanceNavalJob(w, n, j, ['destroyer']), false);
    assert.equal(j.hullProgress?.destroyer, 2);
    assert.ok(n.resources.metal < metal && n.resources.money < money);
    w.provinces[0].controller = 'POL';
    reset(w, n);
    assert.equal(advanceNavalJob(w, n, j, ['destroyer']), false);
    assert.equal(j.hullProgress?.destroyer, 2);
    assert.equal(s.used.shipbuilding, 0);
    w.provinces[0].controller = 'GER';
    let finished = false;
    for (let i = 0; i < 100 && !finished; i++) {
        reset(w, n);
        finished = advanceNavalJob(w, n, j, ['destroyer']);
    }
    assert.ok(finished);
    assert.equal(j.hullProgress?.destroyer, 0);
    assert.equal(j.equipment?.destroyer_1936, 1);
    assert.equal(s.inventory.destroyer_1936, undefined);
    const before = n.resources.money;
    reset(w, n);
    assert.ok(advanceNavalJob(w, n, j, ['destroyer']));
    assert.equal(n.resources.money, before);
    const u: Unit = {
        id: 1,
        tag: n.tag,
        name: 'Destroyer',
        province: j.province,
        kind: 'naval',
        brigades: ['destroyer'],
        strength: 100,
        organization: 30,
        supply: 0,
        fuel: 0,
        order: [],
        progress: 0,
        parent: null,
        experience: 0,
    };
    equipCompletedUnit(u, j);
    equipCompletedUnit(u, j);
    assert.deepEqual(u.equipment, { destroyer_1936: 1 });
    assert.deepEqual(j.equipment, {});
});

test('cancelled incomplete hull yields no inventory or free material refund', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n),
        j = job(n, 1);
    advanceNavalJob(w, n, j, ['destroyer']);
    const metal = n.resources.metal,
        money = n.resources.money,
        people = n.resources.manpower;
    assert.ok(cancelProduction(n, j.id));
    assert.equal(n.resources.manpower, people + 300);
    assert.equal(n.resources.metal, metal);
    assert.equal(n.resources.money, money);
    assert.equal(s.inventory.destroyer_1936, undefined);
    assert.equal(cancelProduction(n, j.id), false);
});

test('refits pay the actual local dock, never spare distant national capacity', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n);
    const m = s.models.destroyer_1936;
    w.provinces[0].port = 3;
    w.provinces[1].port = 10;
    reset(w, n, 0, 20);
    assert.equal(allocateNavalRefit(w, n, 0, m, 1), false);
    assert.equal(s.used.shipbuilding, 0);
    reset(w, n, 5, 20);
    const supplies = n.resources.supplies;
    assert.ok(allocateNavalRefit(w, n, 0, m, 1));
    assert.ok(s.docks[0].used > 0);
    assert.equal(s.docks[1].used, 0);
    assert.equal(s.used.shipbuilding, s.docks[0].used);
    assert.ok(n.resources.supplies < supplies);
});

test('continuous convoy lines and hull jobs share one exclusive local dock ledger', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n);
    assert.ok(queueLine(w, n.tag, 'convoy_1936', 2));
    const line = s.lines[0];
    assert.deepEqual(line.assignments, { 0: 2 });
    reset(w, n);
    assert.equal(dockRemaining(n, 0), 0);
    assert.equal(dockRemaining(n, 1), 4);
    const local = job(n, 1);
    const distant = job(n, 2, 1);
    assert.equal(advanceNavalJob(w, n, local, ['destroyer']), false);
    assert.equal(local.hullProgress?.destroyer, 0);
    dailyProductionLines(w, n);
    assert.equal(s.docks[0].used, 2);
    assert.equal(s.docks[0].lineUsed, 2);
    assert.equal(s.freeWork.shipbuilding, 4);
    assert.equal(advanceNavalJob(w, n, distant, ['destroyer']), false);
    assert.equal(distant.hullProgress?.destroyer, 4);
    assert.equal(s.used.shipbuilding, 6);
    assert.ok(updateLine(w, n.tag, line.id, { paused: true }));
    reset(w, n);
    dailyProductionLines(w, n);
    assert.equal(s.docks[0].used, 0);
    assert.equal(dockRemaining(n, 0), 0);
    assert.equal(advanceNavalJob(w, n, local, ['destroyer']), false);
    assert.equal(local.hullProgress?.destroyer, 0);
});
