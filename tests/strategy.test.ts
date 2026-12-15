import test from 'node:test';
import assert from 'node:assert/strict';
import type { Province, Unit, World } from '../src/types';
import { warKey, missionOf } from '../src/types';
import { newWorld, tick, save, load } from '../src/game';
import {
    addConvoy,
    dailyStrategy,
    ensureStrategy,
    mobilize,
    setSpyMission,
    tradeOffer,
    cancelTrade,
    settleIndustryTrade,
} from '../src/politics/strategy';
import {
    assignHQ,
    ensureOperations,
    hourlyOperations,
    orderMission,
} from '../src/command/operations';
import { hourlyMilitary } from '../src/command/military';
import { equipmentRequirements } from '../src/economy/equipment';

function fixture(): World {
    const province = (
        id: number,
        owner: string,
        neighbors: number[],
        overrides: Partial<Province> = {},
    ): Province => ({
        id,
        name: 'Province ' + id,
        owner,
        controller: owner,
        neighbors,
        terrain: 'plains',
        x: id,
        y: 0,
        ic: 0,
        vp: 0,
        infrastructure: 100,
        port: 0,
        airbase: 0,
        fort: 0,
        resources: {},
        supply: 0,
        ...overrides,
    });
    const w = newWorld(
        {
            provinces: [
                province(1, 'AAA', [2, 4], { port: 3, ic: 10, vp: 1, airbase: 2 }),
                province(2, 'AAA', [1, 3]),
                province(3, 'AAA', [2, 5], { port: 2 }),
                province(4, '', [1, 5], { terrain: 'sea' }),
                province(5, '', [4, 3, 6], { terrain: 'sea' }),
                province(6, 'BBB', [5], { port: 2, ic: 10, vp: 1, airbase: 2 }),
                province(7, 'AAA', [], { port: 2 }),
            ],
            capitals: { AAA: 1, BBB: 6 },
            names: { AAA: 'Alpha', BBB: 'Beta' },
        },
        'AAA',
    );
    w.units = [];
    w.nextUnitId = 1;
    for (const n of Object.values(w.nations)) n.ai = false;
    return w;
}

function unit(w: World, kind: Unit['kind'], tag = 'AAA', province = 1): Unit {
    const brigades = { land: ['infantry'], hq: ['hq'], air: ['bomber'], naval: ['destroyer'] };
    const u: Unit = {
        id: w.nextUnitId++,
        name: kind,
        tag,
        province,
        kind,
        brigades: brigades[kind],
        equipment: Object.fromEntries(
            Object.entries(equipmentRequirements(brigades[kind])).map(([k, v]) => [k + '_1936', v]),
        ),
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

function nextDay(w: World): void {
    w.hour += 24;
    dailyStrategy(w);
}

test('trade conserves both commodity and money, charges diplomatic points and executes once daily', () => {
    const w = fixture(),
        s = ensureStrategy(w);
    const a = w.nations.AAA.resources,
        b = w.nations.BBB.resources;
    const before = [a.coal, b.coal, a.money, b.money];
    const points = s.diplomaticPoints.AAA;
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'energy', 10, 2), false);
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'coal', 2, 2), true);
    assert.equal(s.diplomaticPoints.AAA, points - 1);
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'coal', 2, 2), false);
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'money', 10, 2), false);
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'metal', NaN, 2), false);
    assert.equal(tradeOffer(w, 'AAA', 'AAA', 'metal', 10, 2), false);
    nextDay(w);
    settleIndustryTrade(w);
    assert.deepEqual(
        [a.coal, b.coal, a.money, b.money],
        [before[0] - 2, before[1] + 2, before[2] + 4, before[3] - 4],
    );
    dailyStrategy(w);
    settleIndustryTrade(w);
    assert.deepEqual(
        [a.coal, b.coal, a.money, b.money],
        [before[0] - 2, before[1] + 2, before[2] + 4, before[3] - 4],
    );
    b.money = 0;
    nextDay(w);
    settleIndustryTrade(w);
    assert.equal(a.coal, before[0] - 2);
    w.wars.push(warKey('AAA', 'BBB'));
    nextDay(w);
    settleIndustryTrade(w);
    assert.equal(s.trades.length, 0);
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'metal', 1, 1), false);
});

test('convoys use sea-only intermediate nodes, conserve supply and respect port capacity', () => {
    const w = fixture(),
        s = ensureStrategy(w);
    const origin = w.provinces[0],
        dest = w.provinces[2];
    origin.supply = 15;
    dest.supply = 1;
    assert.equal(addConvoy(w, 'AAA', 1, 3), true);
    assert.deepEqual(s.convoys[0].route, [1, 4, 5, 3]);
    assert.equal(addConvoy(w, 'AAA', 1, 3), false);
    assert.equal(addConvoy(w, 'AAA', 1, 7), false);
    assert.equal(addConvoy(w, 'AAA', 1, 6), false);
    assert.equal(addConvoy(w, 'AAA', 1, 2), false);
    nextDay(w);
    assert.deepEqual([origin.supply, dest.supply, s.convoys[0].delivered], [11, 5, 4]);
    dailyStrategy(w);
    assert.deepEqual([origin.supply, dest.supply], [11, 5]);
    dest.controller = 'BBB';
    nextDay(w);
    assert.deepEqual([origin.supply, dest.supply, s.convoys[0].delivered], [11, 5, 0]);
});

test('spy missions validate targets, replace missions, affect dissent/unity and support counterintelligence', () => {
    const w = fixture(),
        a = w.nations.AAA,
        b = w.nations.BBB;
    const s = ensureStrategy(w);
    assert.equal(setSpyMission(w, 'AAA', 'AAA', 'disrupt'), false);
    assert.equal(setSpyMission(w, 'AAA', 'ZZZ', 'military'), false);
    assert.equal(setSpyMission(w, 'AAA', 'BBB', 'unknown'), false);
    assert.equal(setSpyMission(w, 'AAA', 'BBB', 'disrupt'), true);
    const dissent = b.dissent;
    nextDay(w);
    assert.ok(a.spies.BBB > 0);
    assert.ok(b.dissent > dissent);
    assert.equal(setSpyMission(w, 'AAA', 'BBB', 'support'), true);
    assert.equal(s.intelligence.length, 1);
    const unity = b.unity;
    nextDay(w);
    assert.ok(b.unity > unity);
    assert.equal(setSpyMission(w, 'AAA', 'BBB', 'none'), true);
    assert.equal(s.intelligence.length, 0);
    assert.equal(setSpyMission(w, 'BBB', 'BBB', 'counterintelligence'), true);
    const spies = a.spies.BBB;
    nextDay(w);
    assert.ok(a.spies.BBB < spies);
});

test('weather is deterministic by province/day, independent of seed and traversal order', () => {
    const a = fixture(),
        b = fixture();
    b.seed = 987654321;
    b.provinces.reverse();
    const seedA = a.seed,
        seedB = b.seed;
    for (let i = 0; i < 10; i++) {
        nextDay(a);
        nextDay(b);
        assert.deepEqual(ensureStrategy(a).weather, ensureStrategy(b).weather);
        assert.equal(a.seed, seedA);
        assert.equal(b.seed, seedB);
        for (const p of a.provinces) {
            const weather = ensureStrategy(a).weather[p.id];
            assert.ok(['clear', 'rain', 'snow', 'storm'].includes(weather));
            if (p.terrain === 'sea') assert.notEqual(weather, 'snow');
        }
    }
});

test('mobilization consumes manpower only to reinforce land units, and is idempotent', () => {
    const w = fixture(),
        a = w.nations.AAA;
    const land = unit(w, 'land'),
        air = unit(w, 'air'),
        enemy = unit(w, 'land', 'BBB', 6);
    land.strength = 98;
    air.strength = 90;
    enemy.strength = 90;
    a.resources.manpower = 45;
    assert.equal(mobilize(w, 'ZZZ'), false);
    assert.equal(mobilize(w, 'AAA'), true);
    assert.equal(mobilize(w, 'AAA'), false);
    nextDay(w);
    assert.deepEqual(
        [land.strength, air.strength, enemy.strength, a.resources.manpower],
        [99, 90, 90, 15],
    );
    nextDay(w);
    assert.deepEqual([land.strength, a.resources.manpower], [99.5, 0]);
    nextDay(w);
    assert.equal(land.strength, 99.5);
    assert.ok(ensureStrategy(w).leaders[land.id]);
});

test('HQ assignment rejects self-parenting, indirect cycles and foreign or non-HQ parents', () => {
    const w = fixture(),
        top = unit(w, 'hq'),
        sub = unit(w, 'hq'),
        leaf = unit(w, 'land');
    const foreign = unit(w, 'hq', 'BBB', 6);
    assert.equal(assignHQ(w, sub.id, top.id), true);
    assert.equal(assignHQ(w, leaf.id, sub.id), true);
    assert.equal(assignHQ(w, top.id, sub.id), false);
    assert.equal(assignHQ(w, top.id, top.id), false);
    assert.equal(assignHQ(w, leaf.id, foreign.id), false);
    assert.equal(assignHQ(w, sub.id, leaf.id), false);
    assert.equal(top.parent, null);
    assert.equal(leaf.parent, sub.id);
    top.strength = 0;
    hourlyOperations(w);
    assert.equal(sub.parent, null);
    assert.equal(assignHQ(w, leaf.id, null), true);
    assert.equal(leaf.parent, null);
});

test('strategic redeployment follows connected friendly land, accelerates movement and ends on arrival', () => {
    const w = fixture(),
        u = unit(w, 'land');
    assert.equal(orderMission(w, u.id, 7, 'strategic_redeployment'), false);
    assert.equal(orderMission(w, u.id, 4, 'strategic_redeployment'), false);
    assert.equal(orderMission(w, u.id, 6, 'strategic_redeployment'), false);
    assert.equal(orderMission(w, u.id, 3, 'strategic_redeployment'), true);
    assert.deepEqual(u.order, [2, 3]);
    hourlyOperations(w);
    assert.equal(u.progress, 8);
    for (let i = 0; i < 30 && missionOf(u); i++) {
        hourlyMilitary(w);
        hourlyOperations(w);
    }
    assert.equal(u.province, 3);
    assert.equal(missionOf(u), undefined);
    assert.equal(u.organization, 85);
});

test('bombing damages enemy land organization and province supply, consumes fuel, expires after 24 hours', () => {
    const w = fixture(),
        bomber = unit(w, 'air'),
        enemy = unit(w, 'land', 'BBB', 6);
    const target = w.provinces.find((p) => p.id === 6)!;
    target.supply = 50;
    w.wars.push(warKey('AAA', 'BBB'));
    assert.equal(orderMission(w, bomber.id, target.id, 'bombing'), true);
    hourlyOperations(w);
    assert.equal(enemy.organization, 99.9);
    assert.equal(target.supply, 49.9);
    assert.equal(bomber.fuel, 99.75);
    assert.equal(bomber.supply, 99.9);
    assert.equal(missionOf(bomber)!.remaining, 23);
    for (let i = 0; i < 23; i++) hourlyOperations(w);
    assert.equal(missionOf(bomber), undefined);
    assert.ok(enemy.organization < 99.9);
});

test('illegal mission targets and incompatible unit types do not replace a valid operation', () => {
    const w = fixture(),
        air = unit(w, 'air'),
        navy = unit(w, 'naval'),
        land = unit(w, 'land');
    assert.equal(orderMission(w, air.id, 6, 'bombing'), false); // neutral
    w.wars.push(warKey('AAA', 'BBB'));
    assert.equal(orderMission(w, air.id, 6, 'bombing'), true);
    const op = missionOf(air);
    assert.equal(orderMission(w, air.id, 1, 'bombing'), false);
    assert.equal(orderMission(w, air.id, 4, 'bombing'), false);
    assert.equal(orderMission(w, navy.id, 6, 'naval_patrol'), false);
    assert.equal(orderMission(w, land.id, 6, 'bombing'), false);
    assert.equal(orderMission(w, land.id, 1, 'amphibious_landing'), false);
    assert.equal(orderMission(w, air.id, 6, 'unknown'), false);
    assert.equal(orderMission(w, air.id, 999, 'bombing'), false);
    assert.equal(orderMission(w, 999, 6, 'bombing'), false);
    assert.equal(missionOf(air), op);
});

test('tick invokes both systems at midnight and save/load preserves their state and continuation', () => {
    const w = fixture(),
        bomber = unit(w, 'air'),
        enemy = unit(w, 'land', 'BBB', 6);
    w.wars.push(warKey('AAA', 'BBB'));
    assert.equal(orderMission(w, bomber.id, 6, 'bombing'), true);
    assert.equal(mobilize(w, 'AAA'), true);
    assert.equal(setSpyMission(w, 'AAA', 'BBB', 'military'), true);
    // Prevent normal hourly recovery from masking the bombing damage.
    enemy.supply = 0;
    w.hour = 23;
    tick(w);
    assert.equal(w.hour, 24);
    assert.equal(ensureStrategy(w).lastDay, 1);
    assert.ok(w.nations.AAA.spies.BBB > 0);
    assert.equal(missionOf(bomber)!.remaining, 23);
    assert.ok(enemy.organization < 100);
    const restored = load(save(w));
    assert.deepEqual(ensureStrategy(restored), ensureStrategy(w));
    assert.deepEqual(ensureOperations(restored), ensureOperations(w));
    tick(w, 2);
    tick(restored, 2);
    assert.deepEqual(restored, w);
});

test('sea trade breaks ties by sea ID then exporting port and invalidates cached routes', () => {
    const w = fixture();
    const p = (id: number) => w.provinces.find((q) => q.id === id)!;
    p(1).neighbors = [2, 5, 4];
    p(3).neighbors = [2, 5, 4];
    p(4).neighbors = [6, 3, 1];
    p(5).neighbors = [6, 3, 1];
    p(6).neighbors = [5, 4];
    const s = ensureStrategy(w);
    const offer = () => tradeOffer(w, 'AAA', 'BBB', 'coal', 2, 2);
    const cancel = () => cancelTrade(w, 'AAA', 'BBB', 'coal');
    assert.equal(offer(), true);
    assert.deepEqual(s.trades[0].route, [1, 4, 6]);
    s.trades[0].route![0] = 999;
    assert.equal(cancel(), true);
    assert.equal(offer(), true);
    assert.deepEqual(s.trades[0].route, [1, 4, 6]);
    assert.equal(cancel(), true);
    p(4).neighbors = [3, 1, 5];
    p(5).neighbors.push(4);
    p(6).neighbors = [5];
    assert.equal(offer(), true);
    assert.deepEqual(s.trades[0].route, [1, 5, 6]);
    assert.deepEqual(p(1).neighbors, [2, 5, 4]);
});
