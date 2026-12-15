import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld } from '../src/game';
import type { Province, World } from '../src/types';
import { warKey } from '../src/types';
import { ensureCampaign } from '../src/politics/campaign';
import {
    addConvoy,
    assignedConvoyFleet,
    cancelConvoy,
    cancelTrade,
    dailyStrategy,
    enemyConvoyRoutes,
    ensureStrategy,
    initializeConvoyFleet,
    raidConvoys,
    settleIndustryTrade,
    tradeOffer,
} from '../src/politics/strategy';

function province(id: number, tag: string, neighbors: number[], port = 0): Province {
    return {
        id,
        name: 'Province ' + id,
        owner: tag,
        controller: tag,
        terrain: tag ? 'plains' : 'sea',
        x: id,
        y: 0,
        neighbors,
        ic: 10,
        vp: tag ? 1 : 0,
        infrastructure: 100,
        port,
        airbase: 0,
        fort: 0,
        resources: {},
        supply: 0,
    };
}

function fixture(sea = false): World {
    const provinces = sea
        ? [
              province(1, 'AAA', [5], 3),
              province(2, 'BBB', [5], 2),
              province(3, 'CCC', []),
              province(4, 'DDD', []),
              province(5, '', [1, 2]),
          ]
        : [
              province(1, 'AAA', [2, 3]),
              province(2, 'BBB', [1, 4]),
              province(3, 'CCC', [1]),
              province(4, 'DDD', [2]),
          ];
    const w = newWorld(
        {
            provinces,
            capitals: { AAA: 1, BBB: 2, CCC: 3, DDD: 4 },
            names: { AAA: 'Alpha', BBB: 'Beta', CCC: 'Gamma', DDD: 'Delta' },
        },
        'AAA',
    );
    w.units = [];
    w.hour += 24;
    for (const n of Object.values(w.nations)) {
        n.ai = false;
        n.resources.money = 100;
        n.resources.copper = 20;
        n.resources.rubber = 20;
        assert.ok(n.industry, 'new worlds must have industry ledgers');
        n.industry.reserve = {};
        for (const flow of Object.values(n.industry.flows)) {
            flow.imports = 0;
            flow.exports = 0;
        }
    }
    return w;
}

test('merchant fleet is finite, reserved across supply and trade, and returned on cancellation', () => {
    const w = fixture(true);
    const a = w.nations.AAA;
    assert.ok(a.industry);
    const inventory = a.industry.inventory;
    assert.equal(inventory.convoy_1936, 3);
    const extra = province(6, 'AAA', [5], 2);
    w.provinces.push(extra);
    w.provinces[4].neighbors.push(6);
    w.provinces[0].supply = 20;
    // No reseeding when ports change.
    initializeConvoyFleet(w);
    assert.equal(inventory.convoy_1936, 3);
    assert.equal(addConvoy(w, 'AAA', 1, 6), true);
    assert.equal(inventory.convoy_1936, 1);
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'copper', 8, 1), true);
    settleIndustryTrade(w);
    assert.equal(ensureStrategy(w).trades[0].shipped, 2);
    assert.equal(assignedConvoyFleet(w, 'AAA'), 3);
    assert.equal(inventory.convoy_1936, 0);
    dailyStrategy(w);
    assert.equal(ensureStrategy(w).convoys[0].delivered, 4);
    assert.equal(cancelTrade(w, 'AAA', 'BBB', 'copper'), true);
    assert.equal(inventory.convoy_1936, 1);
    assert.equal(cancelConvoy(w, 'AAA', 1, 6), true);
    assert.equal(inventory.convoy_1936, 3);
    assert.equal(assignedConvoyFleet(w, 'AAA'), 0);
});

test('raid sinks assigned convoy gear and never regenerates lost hulls', () => {
    const w = fixture(true);
    const a = w.nations.AAA;
    assert.ok(a.industry);
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'copper', 4, 1), true);
    settleIndustryTrade(w);
    const t = ensureStrategy(w).trades[0];
    assert.equal(t.fleet, 2);
    w.wars.push(warKey('AAA', 'CCC'));
    assert.deepEqual(enemyConvoyRoutes(w, 'CCC', 5), [t]);
    const delivered = t.delivered;
    assert.equal(raidConvoys(w, 'CCC', 5, 5), 1);
    assert.equal(t.fleet, 1);
    assert.equal(t.hullsLost, 1);
    assert.equal(a.industry.losses.convoy_1936, 1);
    assert.equal(t.delivered, delivered);
    assert.equal(raidConvoys(w, 'CCC', 5, 100), 1);
    assert.deepEqual(enemyConvoyRoutes(w, 'CCC', 5), []);
    assert.equal(a.industry.losses.convoy_1936, 2);
    assert.equal(cancelTrade(w, 'AAA', 'BBB', 'copper'), true);
    initializeConvoyFleet(w);
    assert.equal(a.industry.inventory.convoy_1936, 1);
});

test('zero merchant stock prevents maritime cargo; production stock enables later settlement', () => {
    const w = fixture(true);
    const a = w.nations.AAA;
    assert.ok(a.industry);
    a.industry.inventory.convoy_1936 = 0;
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'copper', 4, 1), true);
    settleIndustryTrade(w);
    const t = ensureStrategy(w).trades[0];
    assert.equal(t.delivered, 0);
    assert.equal(t.reason, 'convoy fleet');
    a.industry.inventory.convoy_1936 = 1;
    w.hour += 24;
    settleIndustryTrade(w);
    assert.equal(t.delivered, 2);
    assert.equal(t.fleet, 1);
});

test('cached routes invalidate on port, control, access expiry and war changes', () => {
    const sea = fixture(true);
    assert.equal(tradeOffer(sea, 'AAA', 'BBB', 'copper', 4, 1), true);
    settleIndustryTrade(sea);
    const t = ensureStrategy(sea).trades[0];
    sea.provinces[1].port = 0;
    sea.hour += 24;
    settleIndustryTrade(sea);
    assert.equal(t.reason, 'no accessible route');
    assert.equal(t.fleet, 0);
    sea.provinces[1].port = 2;
    sea.provinces[1].controller = 'CCC';
    sea.hour += 24;
    settleIndustryTrade(sea);
    assert.equal(t.delivered, 0);
    sea.provinces[1].controller = 'BBB';
    sea.hour += 24;
    settleIndustryTrade(sea);
    assert.ok((t.delivered ?? 0) > 0);

    const land = fixture();
    assert.equal(tradeOffer(land, 'AAA', 'DDD', 'copper', 4, 1), false);
    const day = Math.floor(land.hour / 24);
    ensureCampaign(land).agreements.push({
        kind: 'access',
        from: 'BBB',
        to: 'AAA',
        since: day,
        expires: day + 2,
        delivered: 0,
    });
    assert.equal(tradeOffer(land, 'AAA', 'DDD', 'copper', 4, 1), true);
    settleIndustryTrade(land);
    const deal = ensureStrategy(land).trades[0];
    assert.equal(deal.delivered, 4);
    land.hour += 24;
    land.wars.push(warKey('AAA', 'BBB'));
    settleIndustryTrade(land);
    assert.equal(deal.delivered, 0);
    land.wars = [];
    land.hour += 24;
    settleIndustryTrade(land);
    assert.equal(deal.delivered, 0, 'expired access must invalidate previously cached route');
});

test('overseas troops share finite delivered cargo; no merchant hull means no supply', async () => {
    const { dailySupply } = await import('../src/command/military');
    const w = fixture(true);
    w.provinces[1].owner = w.provinces[1].controller = 'AAA';
    assert.ok(addConvoy(w, 'AAA', 1, 2));
    const c = ensureStrategy(w).convoys[0];
    const n = w.nations.AAA;
    w.units = [1, 2].map((id) => ({
        id,
        tag: 'AAA',
        name: 'Island troops',
        kind: 'land',
        brigades: ['infantry', 'infantry', 'infantry'],
        province: 2,
        strength: 100,
        organization: 100,
        supply: 50,
        fuel: 100,
        experience: 0,
        order: [],
        progress: 0,
        parent: null,
        equipment: {},
    }));
    n.resources.supplies = 20;
    c.delivered = 10;
    c.fleet = 0;
    dailySupply(w);
    assert.equal(n.resources.supplies, 20);
    assert.equal(w.units[0].supply, 35);
    c.fleet = 1;
    c.delivered = 2;
    dailySupply(w);
    assert.equal(n.resources.supplies, 18);
    assert.equal(w.units[0].supply, 40);
    assert.equal(w.units[1].supply, 20);
});
