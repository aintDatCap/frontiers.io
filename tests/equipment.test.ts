import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld } from '../src/game';
import { BUILD_ITEMS, queueProduction } from '../src/economy/economy';
import { industry, initializeIndustry } from '../src/economy/industrial-core';
import { BRIGADES } from '../src/command/military';
import {
    applyPersonnelDamage,
    cancelProduction,
    disbandUnit,
    personnel,
} from '../src/personnel/manpower';
import {
    BRIGADE_EQUIPMENT,
    dailyEquipment,
    dailyProductionLines,
    equipmentReadiness,
    equipmentRequirements,
    equipmentStats,
    equipCompletedUnit,
    initializeEquipment,
    procureEquipment,
    queueLine,
    recycleEquipment,
    refitUnit,
    switchLine,
    updateLine,
    transferLineEstablishments,
} from '../src/economy/equipment';
import type { Nation, ProductionJob, Province, Unit, World } from '../src/types';
import { MATERIALS, SECTORS } from '../src/economy/industry-types';
import { lineEstablishments } from '../src/economy/industry-establishments';

function fixture(): World {
    const province = (id: number, tag: string): Province => ({
        id,
        name: tag,
        owner: tag,
        controller: tag,
        terrain: 'plains',
        x: id,
        y: 0,
        neighbors: [1 - id],
        ic: 100,
        vp: 4,
        infrastructure: 100,
        port: 2,
        airbase: 2,
        fort: 0,
        resources: { manpower: 500 },
        supply: 100,
    });
    const w = newWorld(
        {
            provinces: [province(0, 'GER'), province(1, 'POL')],
            names: { GER: 'Germany', POL: 'Poland' },
            capitals: { GER: 0, POL: 1 },
        },
        'GER',
    );
    initializeIndustry(w);
    initializeEquipment(w);
    for (const n of Object.values(w.nations)) {
        n.ai = false;
        const s = industry(n);
        s.management = 'manual';
        s.lines = [];
        s.inventory = {};
        s.damaged = {};
        s.losses = {};
        s.recovered = {};
        const site = w.provinces.find((p) => p.controller === n.tag)?.industry;
        assert.ok(site);
        for (const sector of SECTORS) site.installed[sector] = 100;
        resetDay(w, n);
        for (const key of MATERIALS) n.resources[key] = 10000;
        n.resources.energy = 10000;
        n.resources.money = 10000;
        n.resources.supplies = 10000;
        n.production = [];
    }
    w.units = [];
    return w;
}
function unit(w: World, brigades: string[], kind: Unit['kind'] = 'land'): Unit {
    const u: Unit = {
        id: w.nextUnitId++,
        name: 'Test unit',
        tag: 'GER',
        province: 0,
        kind,
        brigades,
        strength: 100,
        organization: 100,
        supply: 100,
        fuel: 100,
        order: [],
        progress: 0,
        parent: null,
        experience: 0,
        equipment: {},
    };
    w.units.push(u);
    return u;
}
function job(w: World, n: Nation, item = 'infantry', priority = 50): ProductionJob {
    n.resources.manpower = Math.max(n.resources.manpower, 50000);
    assert.ok(queueProduction(w, n.tag, item, 0, false, priority));
    return n.production.at(-1)!;
}
function demand(job: ProductionJob) {
    return { job, brigades: BUILD_ITEMS.find((b) => b.id === job.item)!.brigades! };
}
function resetDay(w: World, n: Nation): void {
    const s = industry(n);
    s.siteWork = {};
    s.lineWork = {};
    s.docks = {};
    const p = w.provinces.find((p) => p.controller === n.tag);
    assert.ok(p?.industry);
    const shipWork = Math.min(p.industry.installed.shipbuilding, p.port * 2);
    s.siteWork[p.id] = {
        civilian: 1,
        armament: 1,
        vehicle: 1,
        aircraft: 1,
        shipbuilding: shipWork / Math.max(1, p.industry.installed.shipbuilding),
    };
    for (const sector of SECTORS) {
        s.installed[sector] = p.industry.installed[sector];
        s.effective[sector] = sector === 'shipbuilding' ? shipWork : s.installed[sector];
        s.used[sector] = 0;
        s.freeWork[sector] = s.effective[sector];
    }
    let committed = 0;
    for (const l of s.lines) {
        const sector = s.models[l.model].sector;
        const effective = lineEstablishments(l) * s.siteWork[p.id][sector];
        s.lineWork[l.id] = {
            effective,
            used: 0,
            docks: sector === 'shipbuilding' ? { [p.id]: effective } : {},
        };
        s.freeWork[sector] -= effective;
        if (sector === 'shipbuilding') committed += effective;
    }
    s.docks[p.id] = { effective: s.effective.shipbuilding, used: 0, committed, lineUsed: 0 };
}
const count = (gear: Record<string, number> | undefined, id: string) => gear?.[id] ?? 0;

test('all brigade families have baseline models; initialization never replenishes stock or gear', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n);
    for (const b of BRIGADES) {
        assert.ok(BRIGADE_EQUIPMENT[b.id], b.id);
        for (const family of Object.keys(equipmentRequirements([b.id])))
            assert.ok(s.models[family + '_1936'], family);
    }
    const u = unit(w, ['infantry']);
    s.inventory.rifle_1936 = 7;
    initializeEquipment(w);
    initializeEquipment(w);
    assert.equal(s.inventory.rifle_1936, 7);
    assert.deepEqual(u.equipment, {});
    assert.equal(s.lines.length, 0);
});

test('missing aluminum blocks aircraft but not rifles; continuous output pays input bundles', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n);
    assert.ok(queueLine(w, 'GER', 'fighter_1936', 20));
    assert.ok(queueLine(w, 'GER', 'rifle_1936', 20));
    resetDay(w, n);
    n.resources.aluminum = 0;
    dailyProductionLines(w, n);
    assert.equal(count(s.inventory, 'fighter_1936'), 0);
    assert.equal(count(s.inventory, 'rifle_1936'), 280);
    assert.equal(s.used.aircraft, 0);
    assert.equal(n.resources.aluminum, 0);
    assert.ok(s.used.armament > 0 && s.used.armament <= 20);
    assert.ok(n.resources.metal < 10000);
    resetDay(w, n);
    n.resources.aluminum = 10000;
    dailyProductionLines(w, n);
    assert.equal(count(s.inventory, 'fighter_1936'), 4);
    assert.ok(count(s.inventory, 'rifle_1936') > 280);
    assert.equal(s.used.armament, 20);
});

test('integer production carries, competing lines and model switching consume real work', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n);
    w.provinces[0].industry!.installed.aircraft = 1;
    assert.ok(queueLine(w, 'GER', 'fighter_1936', 1));
    assert.equal(queueLine(w, 'GER', 'fighter_1936', 1), false);
    const [a] = s.lines;
    resetDay(w, n);
    dailyProductionLines(w, n);
    assert.ok(a.carry > 0 && a.carry < 1);
    assert.equal(a.output, 0);
    assert.equal(s.used.aircraft, 1);
    assert.equal(switchLine(w, 'GER', a.id, 'rifle_1936'), false);
    assert.equal(switchLine(w, 'GER', a.id, 'fighter_mixed'), false);
    n.tech.air = 2;
    const before = a.efficiency;
    assert.ok(switchLine(w, 'GER', a.id, 'fighter_mixed'));
    assert.ok(a.retool > 0 && a.efficiency < before);
    assert.equal(a.carry, 0);
    resetDay(w, n);
    dailyProductionLines(w, n);
    assert.equal(a.output, 0);
    assert.ok(s.used.aircraft <= 1);
    assert.equal(updateLine(w, 'GER', a.id, { capacity: NaN }), false);
    assert.equal(updateLine(w, 'GER', a.id, { capacity: 0.5 }), false);
});

test('real queued jobs share reservations, cancel exactly and transfer only held gear', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n),
        j = job(w, n);
    s.inventory.rifle_1936 = 1000;
    dailyEquipment(w, n, [], [demand(j)]);
    assert.equal(count(j.equipment, 'rifle_1936'), 1000);
    assert.equal(count(s.inventory, 'rifle_1936'), 0);
    dailyEquipment(w, n, [], [demand(j)]);
    assert.equal(count(j.equipment, 'rifle_1936'), 1000);
    assert.ok(cancelProduction(n, j.id));
    assert.equal(count(s.inventory, 'rifle_1936'), 1000);
    assert.equal(cancelProduction(n, j.id), false);
    const next = job(w, n);
    s.inventory.rifle_1936 = 7200;
    s.inventory.support_1936 = 240;
    dailyEquipment(w, n, [], [demand(next)]);
    const u = unit(w, demand(next).brigades.slice());
    equipCompletedUnit(u, next);
    equipCompletedUnit(u, next);
    assert.equal(equipmentReadiness(u, n), 1);
    assert.equal(count(next.equipment, 'rifle_1936'), 0);
    assert.equal(count(s.inventory, 'rifle_1936'), 0);
});

test('naval job cannot consume a warehouse hull through the shared replacement pool', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n),
        j = job(w, n, 'destroyer');
    s.inventory.destroyer_1936 = 1;
    dailyEquipment(w, n, [], [demand(j)]);
    assert.equal(count(j.equipment, 'destroyer_1936'), 0);
    assert.equal(s.inventory.destroyer_1936, 1);
});

test('cut capital route blocks gear despite buffered supply and resumes after reconnection', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n),
        u = unit(w, ['infantry']);
    w.provinces[1].owner = n.tag;
    w.provinces[1].controller = n.tag;
    w.provinces[0].neighbors = [];
    w.provinces[1].neighbors = [];
    u.province = 1;
    s.inventory.rifle_1936 = 100;
    dailyEquipment(w, n, [u]);
    assert.equal(u.supply, 100);
    assert.equal(count(u.equipment, 'rifle_1936'), 0);
    assert.equal(s.inventory.rifle_1936, 100);
    w.provinces[0].neighbors = [1];
    w.provinces[1].neighbors = [0];
    dailyEquipment(w, n, [u]);
    assert.equal(count(u.equipment, 'rifle_1936'), 100);
    assert.equal(count(s.inventory, 'rifle_1936'), 0);
});

test('damage, repairs, reinforcements, surrender and disband conserve whole equipment items', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n),
        u = unit(w, ['infantry']);
    u.equipment = { rifle_1936: 2400, support_1936: 80 };
    const total = (id: string) =>
        count(u.equipment, id) +
        count(s.inventory, id) +
        count(s.damaged, id) +
        count(s.losses, id);
    const initial = personnel(u);
    applyPersonnelDamage(w, u, 20, 'combat');
    assert.ok(personnel(u) < initial);
    assert.ok(equipmentReadiness(u, n) < 1);
    assert.ok(count(s.damaged, 'rifle_1936') > 0);
    assert.equal(total('rifle_1936'), 2400);
    assert.equal(total('support_1936'), 80);
    dailyEquipment(w, n, [u]);
    assert.ok(count(s.recovered, 'rifle_1936') > 0);
    assert.equal(total('rifle_1936'), 2400);
    assert.ok(disbandUnit(w, u.id));
    assert.equal(count(u.equipment, 'rifle_1936'), 0);
    assert.equal(total('rifle_1936'), 2400);
    const v = unit(w, ['fighter'], 'air');
    v.equipment = { fighter_1936: 40 };
    applyPersonnelDamage(w, v, 100, 'surrender');
    assert.equal(equipmentReadiness(v, n), 0);
    assert.equal(s.losses.fighter_1936, 40);
});

test('refits swap actual compatible stock; procurement transfers funds/items; scrap cannot repeat', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n),
        seller = w.nations.POL;
    const u = unit(w, ['fighter'], 'air');
    u.equipment = { fighter_1936: 40 };
    industry(seller).inventory.fighter_mixed = 40;
    const funds = n.resources.money + seller.resources.money;
    assert.ok(procureEquipment(w, 'GER', 'POL', 'fighter_mixed', 40));
    assert.equal(count(industry(seller).inventory, 'fighter_mixed'), 0);
    assert.equal(n.resources.money + seller.resources.money, funds);
    assert.ok(refitUnit(w, u.id, 'fighter_mixed', 40));
    assert.equal(count(u.equipment, 'fighter_mixed'), 40);
    assert.equal(count(s.inventory, 'fighter_1936'), 40);
    assert.equal(equipmentReadiness(u, n), 1);
    assert.ok(equipmentStats(u, n).speed < 1);
    s.damaged.fighter_1936 = 1;
    const metal = n.resources.metal;
    assert.ok(recycleEquipment(n, 'fighter_1936', 1));
    assert.ok(n.resources.metal > metal);
    assert.equal(recycleEquipment(n, 'fighter_1936', 1), false);
});

test('surrender transfers only salvageable compatible gear to the actual captor', () => {
    const w = fixture(),
        n = w.nations.GER,
        opponent = w.nations.POL,
        u = unit(w, ['infantry']);
    u.equipment = { rifle_1936: 2400, support_1936: 80 };
    w.wars = ['GER:POL'];
    applyPersonnelDamage(w, u, 100, 'surrender', undefined, 'POL');
    assert.equal(equipmentReadiness(u, n), 0);
    assert.equal(industry(opponent).damaged.rifle_1936, 600);
    assert.equal(industry(n).losses.rifle_1936, 1800);
    assert.equal(industry(n).losses.rifle_1936 + industry(opponent).damaged.rifle_1936, 2400);
});

test('scarce replacements follow inherited HQ priorities, not unit ID', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n);
    const first = unit(w, ['infantry']),
        second = unit(w, ['infantry']),
        hq = unit(w, ['hq'], 'hq');
    second.parent = hq.id;
    hq.reinforcementPriority = 2;
    s.inventory.rifle_1936 = 100;
    dailyEquipment(w, n, [first, second]);
    assert.equal(count(first.equipment, 'rifle_1936'), 40);
    assert.equal(count(second.equipment, 'rifle_1936'), 60);
    assert.equal(count(s.inventory, 'rifle_1936'), 0);
});

test('recurring scarce stock is shared by weighted priority across replacement and training', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n);
    const low = unit(w, ['infantry']),
        high = unit(w, ['infantry']);
    low.reinforcementPriority = 0;
    high.reinforcementPriority = 2;
    const trainee = job(w, n);
    for (let i = 0; i < 12; i++) {
        w.hour = i * 7 * 24;
        s.inventory.rifle_1936 = 1;
        dailyEquipment(w, n, [high, low], [demand(trainee)]);
        assert.equal(count(s.inventory, 'rifle_1936'), 0);
    }
    assert.equal(count(low.equipment, 'rifle_1936'), 2);
    assert.equal(count(trainee.equipment, 'rifle_1936'), 4);
    assert.equal(count(high.equipment, 'rifle_1936'), 6);
});

test('pausing retains exclusive commitments; switching preserves stock and discards unfinished work', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n);
    w.provinces[0].industry!.installed.aircraft = 5;
    assert.ok(queueLine(w, 'GER', 'fighter_1936', 5));
    resetDay(w, n);
    dailyProductionLines(w, n);
    const line = s.lines[0];
    assert.equal(line.produced, 1);
    const stock = s.inventory.fighter_1936;
    assert.ok(updateLine(w, 'GER', line.id, { paused: true }));
    assert.equal(queueLine(w, 'GER', 'fighter_1936', 1), false);
    resetDay(w, n);
    dailyProductionLines(w, n);
    assert.equal(s.used.aircraft, 0);
    assert.equal(s.inventory.fighter_1936, stock);
    n.tech.air = 2;
    assert.ok(switchLine(w, 'GER', line.id, 'fighter_mixed'));
    assert.equal(lineEstablishments(line), 5);
    assert.equal(line.produced, 0);
    assert.equal(line.carry, 0);
    assert.equal(s.inventory.fighter_1936, stock);
    assert.ok(line.retool > 0);
    assert.ok(updateLine(w, 'GER', line.id, { paused: false }));
    resetDay(w, n);
    dailyProductionLines(w, n);
    assert.equal(line.output, 0);
    assert.equal(s.used.aircraft, 5);
});

test('naval refit needs shipbuilding work as well as a replacement hull', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n),
        u = unit(w, ['destroyer'], 'naval');
    u.equipment = { destroyer_1936: 1 };
    s.models.destroyer_test = { ...s.models.destroyer_1936, id: 'destroyer_test' };
    s.inventory.destroyer_test = 1;
    w.provinces[0].industry!.installed.shipbuilding = 0;
    resetDay(w, n);
    const supplies = n.resources.supplies;
    assert.equal(refitUnit(w, u.id, 'destroyer_test', 1), false);
    assert.equal(n.resources.supplies, supplies);
    assert.equal(s.inventory.destroyer_test, 1);
    w.provinces[0].industry!.installed.shipbuilding = 100;
    resetDay(w, n);
    assert.ok(refitUnit(w, u.id, 'destroyer_test', 1));
    assert.ok(s.used.shipbuilding > 0);
    assert.equal(s.inventory.destroyer_1936, 1);
    assert.equal(count(u.equipment, 'destroyer_test'), 1);
});

test('integer cohort transfer is atomic, preserves source identity and dilutes target efficiency', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n);
    assert.ok(queueLine(w, n.tag, 'rifle_1936', 30));
    assert.ok(queueLine(w, n.tag, 'support_1936', 10));
    const [a, b] = s.lines;
    b.efficiency = 0.8;
    const before = JSON.stringify(w);
    assert.equal(transferLineEstablishments(w, n.tag, a.id, b.id, 31), false);
    assert.equal(JSON.stringify(w), before);
    assert.ok(transferLineEstablishments(w, n.tag, a.id, b.id, 20));
    assert.equal(lineEstablishments(a), 10);
    assert.equal(lineEstablishments(b), 30);
    assert.equal(b.assignments[0], 30);
    assert.ok(Math.abs(b.efficiency - 0.5) < 1e-8);
    assert.ok(a.locked && b.locked);
});
