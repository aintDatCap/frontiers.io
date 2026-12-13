import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld } from '../src/game';
import { industry, initializeIndustry } from '../src/industrial-core';
import { BRIGADES } from '../src/military';
import { applyPersonnelDamage, cancelProduction, disbandUnit, personnel } from '../src/manpower';
import {
    acquireJobEquipment,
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
} from '../src/equipment';
import type { Nation, ProductionJob, Province, Unit, World } from '../src/types';
import { MATERIALS, SECTORS } from '../src/industry-types';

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
        for (const sector of SECTORS) {
            s.installed[sector] = 100;
            s.effective[sector] = 100;
            s.used[sector] = 0;
        }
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
function job(n: Nation): ProductionJob {
    const j: ProductionJob = {
        id: 1,
        item: 'infantry',
        progress: 0,
        cost: 1,
        days: 1,
        province: 0,
        reservedPersonnel: 0,
    };
    n.production.push(j);
    return j;
}
function resetDay(n: Nation): void {
    for (const sector of SECTORS) industry(n).used[sector] = 0;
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

test('missing aluminum blocks aircraft but not rifles; input bundles and exact contract caps', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n);
    assert.ok(queueLine(w, 'GER', 'fighter_1936', 20, 2));
    assert.ok(queueLine(w, 'GER', 'rifle_1936', 20, 5));
    n.resources.aluminum = 0;
    dailyProductionLines(w, n);
    assert.equal(count(s.inventory, 'fighter_1936'), 0);
    assert.equal(count(s.inventory, 'rifle_1936'), 5);
    assert.equal(s.used.aircraft, 0);
    assert.equal(n.resources.aluminum, 0);
    assert.ok(s.used.armament > 0 && s.used.armament <= 20);
    assert.ok(n.resources.metal < 10000);
    resetDay(n);
    n.resources.aluminum = 10000;
    dailyProductionLines(w, n);
    assert.equal(count(s.inventory, 'fighter_1936'), 2);
    assert.equal(count(s.inventory, 'rifle_1936'), 5);
    assert.equal(s.used.armament, 0);
});

test('integer production carries, competing lines and model switching consume real work', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n);
    s.effective.aircraft = 1;
    assert.ok(queueLine(w, 'GER', 'fighter_1936', 1));
    assert.ok(queueLine(w, 'GER', 'fighter_1936', 1));
    const [a, b] = s.lines;
    assert.ok(updateLine(w, 'GER', a.id, { priority: 100 }));
    dailyProductionLines(w, n);
    assert.ok(a.carry > 0 && a.carry < 1);
    assert.equal(a.output, 0);
    assert.equal(b.carry, 0);
    assert.equal(s.used.aircraft, 1);
    assert.equal(switchLine(w, 'GER', a.id, 'rifle_1936'), false);
    assert.equal(switchLine(w, 'GER', a.id, 'fighter_mixed'), false);
    n.tech.air = 2;
    const before = a.efficiency;
    assert.ok(switchLine(w, 'GER', a.id, 'fighter_mixed'));
    assert.ok(a.retool > 0 && a.efficiency < before);
    assert.equal(a.carry, 0);
    resetDay(n);
    dailyProductionLines(w, n);
    assert.equal(a.output, 0);
    assert.ok(s.used.aircraft <= 1);
    assert.equal(updateLine(w, 'GER', a.id, { capacity: NaN }), false);
    assert.equal(updateLine(w, 'GER', a.id, { target: -1 }), false);
});

test('partial reservations are not double-spent, cancellation returns precisely reserved gear', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n),
        j = job(n);
    s.inventory.rifle_1936 = 1000;
    assert.equal(acquireJobEquipment(w, n, j, ['infantry']), false);
    assert.equal(count(j.equipment, 'rifle_1936'), 1000);
    assert.equal(count(s.inventory, 'rifle_1936'), 0);
    assert.equal(acquireJobEquipment(w, n, j, ['infantry']), false);
    assert.equal(count(j.equipment, 'rifle_1936'), 1000);
    assert.ok(cancelProduction(n, j.id));
    assert.equal(count(s.inventory, 'rifle_1936'), 1000);
    assert.equal(cancelProduction(n, j.id), false);
    const next = job(n);
    s.inventory.rifle_1936 = 2400;
    s.inventory.support_1936 = 80;
    assert.ok(acquireJobEquipment(w, n, next, ['infantry']));
    const u = unit(w, ['infantry']);
    equipCompletedUnit(u, next);
    assert.equal(equipmentReadiness(u, n), 1);
    assert.equal(count(next.equipment, 'rifle_1936'), 0);
    assert.equal(count(s.inventory, 'rifle_1936'), 0);
});

test('naval job requires a controlled port and a produced hull', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n),
        j = job(n);
    assert.equal(acquireJobEquipment(w, n, j, ['destroyer']), false);
    s.inventory.destroyer_1936 = 1;
    w.provinces[0].port = 0;
    assert.equal(acquireJobEquipment(w, n, j, ['destroyer']), false);
    assert.equal(s.inventory.destroyer_1936, 1);
    w.provinces[0].port = 2;
    assert.ok(acquireJobEquipment(w, n, j, ['destroyer']));
    assert.equal(count(s.inventory, 'destroyer_1936'), 0);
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
    hq.reinforcementPriority = 3;
    s.inventory.rifle_1936 = 100;
    dailyEquipment(w, n, [first, second]);
    assert.equal(count(first.equipment, 'rifle_1936'), 0);
    assert.equal(count(second.equipment, 'rifle_1936'), 100);
    assert.equal(count(s.inventory, 'rifle_1936'), 0);
});

test('switched quantity contract preserves only the outstanding number', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n);
    s.effective.aircraft = 5;
    assert.ok(queueLine(w, 'GER', 'fighter_1936', 20, 3));
    dailyProductionLines(w, n);
    const line = s.lines[0];
    assert.equal(line.produced, 1);
    n.tech.air = 2;
    assert.ok(switchLine(w, 'GER', line.id, 'fighter_mixed'));
    assert.equal(line.target, 2);
    assert.equal(line.produced, 0);
});

test('naval refit needs shipbuilding work as well as a replacement hull', () => {
    const w = fixture(),
        n = w.nations.GER,
        s = industry(n),
        u = unit(w, ['destroyer'], 'naval');
    u.equipment = { destroyer_1936: 1 };
    s.models.destroyer_test = { ...s.models.destroyer_1936, id: 'destroyer_test' };
    s.inventory.destroyer_test = 1;
    s.effective.shipbuilding = 0;
    const supplies = n.resources.supplies;
    assert.equal(refitUnit(w, u.id, 'destroyer_test', 1), false);
    assert.equal(n.resources.supplies, supplies);
    assert.equal(s.inventory.destroyer_test, 1);
    s.effective.shipbuilding = 100;
    assert.ok(refitUnit(w, u.id, 'destroyer_test', 1));
    assert.ok(s.used.shipbuilding > 0);
    assert.equal(s.inventory.destroyer_1936, 1);
    assert.equal(count(u.equipment, 'destroyer_test'), 1);
});
