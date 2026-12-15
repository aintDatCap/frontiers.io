import { provinceIndustrialCapacity } from '../src/economy/industrial-core';
import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld } from '../src/game';
import { equipmentRequirements } from '../src/economy/equipment';
import { atWar, warKey, missionOf, type Province, type Unit, type World } from '../src/types';
import { haltUnits, issueOrder } from '../src/command/military';
import { addConvoy, ensureStrategy, dailyStrategy } from '../src/politics/strategy';
import {
    ensureOperations,
    hourlyOperations,
    orderMission,
    orderMissions,
    previewMissions,
    missionDistance,
    operationCombatTargets,
} from '../src/command/operations';

function fixture(): World {
    const p = (
        id: number,
        tag: string,
        neighbors: number[],
        extras: Partial<Province> = {},
    ): Province => ({
        id,
        name: 'P' + id,
        owner: tag,
        controller: tag,
        neighbors,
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
        supply: 50,
        ...extras,
    });
    const w = newWorld(
        {
            provinces: [
                p(1, 'AAA', [2, 3], { port: 3, airbase: 2 }),
                p(2, 'BBB', [1, 3], { port: 3, airbase: 2 }),
                p(3, '', [1, 2, 4, 5], { terrain: 'sea' }),
                p(4, 'BBB', [3], { port: 3 }),
                p(5, '', [3], { terrain: 'sea' }),
                p(6, 'BBB', [], { port: 3, x: 100 }),
            ],
            capitals: { AAA: 1, BBB: 2 },
            names: { AAA: 'Alpha', BBB: 'Beta' },
        },
        'AAA',
    );
    w.units = [];
    w.nextUnitId = 1;
    w.wars = [warKey('AAA', 'BBB')];
    for (const p of w.provinces) {
        p.supply = 50;
        p.infrastructure = 100;
    }
    return w;
}
function unit(w: World, kind: Unit['kind'], brigades: string[], tag = 'AAA', province = 1): Unit {
    const u: Unit = {
        id: w.nextUnitId++,
        name: kind,
        kind,
        brigades,
        equipment: Object.fromEntries(
            Object.entries(equipmentRequirements(brigades)).map(([k, v]) => [k + '_1936', v]),
        ),
        tag,
        province,
        strength: 100,
        organization: 100,
        supply: 100,
        fuel: 100,
        order: [],
        progress: 0,
        parent: null,
        experience: 0,
    };
    w.units.push(u);
    return u;
}
const province = (w: World, id: number) => w.provinces.find((p) => p.id === id)!;
const advance = (w: World, hours: number) => {
    for (let i = 0; i < hours; i++) {
        w.hour++;
        hourlyOperations(w);
    }
};
test('air sorties require friendly airbase, range and compatible aircraft', () => {
    const w = fixture(),
        u = unit(w, 'air', ['bomber']);
    assert.ok(missionDistance(province(w, 1), province(w, 6)) > 1600);
    assert.equal(orderMission(w, u.id, 6, 'bombing'), false);
    assert.equal(orderMission(w, u.id, 2, 'air_superiority'), false);
    assert.equal(orderMission(w, u.id, 2, 'bombing'), true);
    province(w, 1).airbase = 0;
    advance(w, 1);
    assert.equal(missionOf(u), undefined);
    assert.equal(orderMission(w, u.id, 2, 'bombing'), false);
});
test('interceptors reduce enemy sortie effectiveness and damage aircraft', () => {
    const a = fixture(),
        b = fixture();
    const bomber = unit(a, 'air', ['bomber']),
        control = unit(b, 'air', ['bomber']);
    const fighter = unit(a, 'air', ['fighter'], 'BBB', 2);
    assert.equal(orderMission(a, bomber.id, 2, 'logistical_bombing'), true);
    assert.equal(orderMission(b, control.id, 2, 'logistical_bombing'), true);
    assert.equal(orderMission(a, fighter.id, 2, 'air_interception', 'BBB'), true);
    advance(a, 1);
    advance(b, 1);
    assert.ok(bomber.strength < control.strength);
    assert.ok(province(a, 2).supply > province(b, 2).supply);
    assert.ok(province(b, 2).infrastructure < 100);
    assert.ok(ensureOperations(a).airControl[2] > 0);
});
test('strategic bombing targets industry and unity rather than land organization', () => {
    const w = fixture(),
        bomber = unit(w, 'air', ['bomber']),
        enemy = unit(w, 'land', ['infantry'], 'BBB', 2);
    const p = province(w, 2),
        ic = provinceIndustrialCapacity(p),
        unity = w.nations.BBB.unity;
    assert.equal(orderMission(w, bomber.id, 2, 'strategic_bombing'), true);
    advance(w, 1);
    assert.ok(provinceIndustrialCapacity(p) < ic);
    assert.ok(w.nations.BBB.unity < unity);
    assert.equal(enemy.organization, 100);
});
test('naval raiding follows actual enemy convoys and cannot destroy more than delivered', () => {
    const w = fixture(),
        raider = unit(w, 'naval', ['submarine'], 'AAA', 3);
    assert.equal(orderMission(w, raider.id, 3, 'convoy_raid'), false);
    assert.equal(addConvoy(w, 'BBB', 2, 4), true);
    w.hour = 24;
    dailyStrategy(w);
    const c = ensureStrategy(w).convoys[0],
        dest = province(w, 4),
        before = dest.supply,
        delivered = c.delivered;
    assert.ok(delivered > 0);
    assert.equal(orderMission(w, raider.id, 5, 'convoy_raid'), false);
    assert.equal(orderMission(w, raider.id, 3, 'convoy_raid'), true);
    advance(w, 24);
    assert.ok(c.delivered < delivered && c.delivered >= 0);
    assert.ok(Math.abs(before - dest.supply - (delivered - c.delivered)) < 1e-8);
});
test('naval patrol stores a sea-only route and cannot target inland', () => {
    const w = fixture(),
        navy = unit(w, 'naval', ['destroyer']);
    assert.equal(orderMission(w, navy.id, 6, 'naval_patrol'), false);
    assert.equal(orderMission(w, navy.id, 5, 'naval_patrol'), true);
    assert.deepEqual(navy.order, [3, 5]);
    assert.deepEqual(missionOf(navy)!.route, [1, 3, 5]);
});
test('landing requires sea route and reserves a suitably sized transport', () => {
    const w = fixture(),
        u = unit(w, 'land', ['marine']),
        v = unit(w, 'land', ['marine']);
    assert.equal(orderMission(w, u.id, 2, 'amphibious_landing'), false);
    const ship = unit(w, 'naval', ['transport_ship']);
    assert.equal(orderMission(w, u.id, 6, 'amphibious_landing'), false);
    assert.equal(orderMission(w, u.id, 2, 'amphibious_landing'), true);
    assert.equal(orderMission(w, v.id, 4, 'amphibious_landing'), false);
    assert.equal(orderMission(w, ship.id, 3, 'naval_patrol'), false);
    advance(w, 48);
    assert.equal(u.province, 2);
    assert.equal(province(w, 2).controller, 'AAA');
    assert.ok(ship.fuel < 100);
    assert.equal(missionOf(u), undefined);
});
test('airborne assault needs paratroopers and transport aircraft, cancels if carrier disappears', () => {
    const w = fixture(),
        u = unit(w, 'land', ['paratrooper']),
        inf = unit(w, 'land', ['infantry']);
    assert.equal(orderMission(w, u.id, 2, 'airborne_assault'), false);
    const carrier = unit(w, 'air', ['transport']);
    assert.equal(orderMission(w, inf.id, 2, 'airborne_assault'), false);
    assert.equal(orderMission(w, u.id, 6, 'airborne_assault'), false);
    assert.equal(orderMission(w, u.id, 2, 'airborne_assault'), true);
    carrier.strength = 0;
    advance(w, 1);
    assert.equal(u.province, 1);
    assert.equal(missionOf(u), undefined);
    carrier.strength = 100;
    assert.equal(orderMission(w, u.id, 2, 'airborne_assault'), true);
    advance(w, 12);
    assert.equal(u.province, 2);
    assert.equal(province(w, 2).controller, 'AAA');
    assert.equal(atWar(w, 'AAA', 'BBB'), true);
});

test('presentation combat events describe resolved missions only and expire next hour', () => {
    const w = fixture(),
        u = unit(w, 'air', ['bomber']);
    assert.equal(operationCombatTargets(w).size, 0);
    assert.equal(orderMission(w, u.id, 2, 'bombing'), true);
    assert.equal(operationCombatTargets(w).size, 0);
    advance(w, 1);
    assert.equal(operationCombatTargets(w).get(u.id), 2);
    w.hour++;
    assert.equal(operationCombatTargets(w).size, 0);
});

test('bulk mission preview reserves carriers only on commit; manual halt releases transport', () => {
    const w = fixture(),
        a = unit(w, 'land', ['marine']),
        b = unit(w, 'land', ['marine']);
    const ship = unit(w, 'naval', ['transport_ship']);
    const snapshot = JSON.stringify(w);
    const preview = previewMissions(w, 'AAA', [a.id, b.id], 2, 'amphibious_landing');
    assert.equal(preview.orders.length, 1);
    assert.equal(preview.rejected.length, 1);
    assert.equal(JSON.stringify(w), snapshot);
    assert.equal(orderMissions(w, 'AAA', [a.id, b.id], 2, 'amphibious_landing'), false);
    assert.equal(JSON.stringify(w), snapshot);
    assert.ok(orderMission(w, a.id, 2, 'amphibious_landing'));
    assert.equal(issueOrder(w, ship.id, 3), false);
    assert.ok(haltUnits(w, 'AAA', [a.id]));
    assert.equal(missionOf(a), undefined);
    assert.ok(orderMission(w, b.id, 2, 'amphibious_landing'));
});

test('mission routes retain zero-ID sea ties, crossing requirements and inclusive endpoints', () => {
    const w = fixture();
    const sea = { ...province(w, 3), id: 0, neighbors: [2, 1, 5] };
    w.provinces.push(sea);
    province(w, 1).neighbors = [2, 3, 0, 999];
    province(w, 2).neighbors = [1, 3, 0];
    province(w, 5).neighbors = [3, 0];
    const navy = unit(w, 'naval', ['destroyer']);
    const patrol = previewMissions(w, 'AAA', [navy.id], 5, 'naval_patrol').orders[0];
    assert.deepEqual(patrol.operation.route, [1, 0, 5]);
    assert.deepEqual(patrol.movement, [0, 5]);
    navy.province = 0;
    const stationary = previewMissions(w, 'AAA', [navy.id], 0, 'naval_patrol').orders[0];
    assert.deepEqual(stationary.operation.route, [0]);
    assert.deepEqual(stationary.movement, []);

    const land = unit(w, 'land', ['marine']);
    unit(w, 'naval', ['transport_ship']);
    const landing = previewMissions(w, 'AAA', [land.id], 2, 'amphibious_landing').orders[0];
    assert.deepEqual(landing.operation.route, [1, 0, 2]);
    assert.deepEqual(landing.movement, []);
    province(w, 1).neighbors = [2];
    assert.deepEqual(previewMissions(w, 'AAA', [land.id], 2, 'amphibious_landing').rejected, [
        land.id,
    ]);

    // Even a sea origin cannot use a direct edge to the land target.
    sea.controller = 'AAA';
    sea.port = 1;
    sea.neighbors = [2];
    land.province = 0;
    unit(w, 'naval', ['transport_ship'], 'AAA', 0);
    assert.deepEqual(previewMissions(w, 'AAA', [land.id], 2, 'amphibious_landing').rejected, [
        land.id,
    ]);
    sea.neighbors = [2, 3];
    assert.deepEqual(
        previewMissions(w, 'AAA', [land.id], 2, 'amphibious_landing').orders[0].operation.route,
        [0, 3, 2],
    );
});

test('strategic redeployment chooses the lower friendly land ID and allows stationary preview', () => {
    const w = fixture();
    const origin = province(w, 1);
    origin.neighbors = [40, 10, 999, 3];
    for (const id of [40, 10]) w.provinces.push({ ...origin, id, neighbors: [1, 6] });
    const destination = province(w, 6);
    destination.controller = 'AAA';
    destination.neighbors = [40, 10, 3];
    const land = unit(w, 'land', ['infantry']);
    const route = previewMissions(w, 'AAA', [land.id], 6, 'strategic_redeployment').orders[0];
    assert.deepEqual(route.movement, [10, 6]);
    assert.deepEqual(
        previewMissions(w, 'AAA', [land.id], 1, 'strategic_redeployment').orders[0].movement,
        [],
    );
    assert.deepEqual(origin.neighbors, [40, 10, 999, 3]);
});
