import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld } from '../src/game';
import type { Province, World } from '../src/types';
import { warKey } from '../src/types';
import {
    cancelTrade,
    dailyStrategy,
    ensureStrategy,
    setTradeEmbargo,
    settleIndustryTrade,
    tradeOffer,
    previewImports,
    applyTradeProposal,
    setTradePolicy,
    dailyTradeAI,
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
        for (const flow of Object.values(n.industry.flows)) {
            flow.imports = 0;
            flow.exports = 0;
        }
    }
    return w;
}

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b);

test('snapshot shares protected export stock without re-export or iteration bias', () => {
    const w = fixture();
    const a = w.nations.AAA,
        b = w.nations.BBB,
        c = w.nations.CCC;
    assert.ok(a.industry && b.industry && c.industry);
    a.resources.copper = 14;
    a.industry.grossDemand.copper = 4 / 30;
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'copper', 10, 2), true);
    assert.equal(tradeOffer(w, 'AAA', 'CCC', 'copper', 10, 2), true);
    assert.equal(tradeOffer(w, 'BBB', 'DDD', 'copper', 10, 2), true);
    b.resources.copper = 0;
    const reversed = structuredClone(w);
    ensureStrategy(reversed).trades.reverse();
    settleIndustryTrade(w);
    settleIndustryTrade(reversed);
    assert.deepEqual(w.nations, reversed.nations);
    near(a.resources.copper, 4);
    near(b.resources.copper, 5);
    near(c.resources.copper, 25);
    near(a.resources.money, 120);
    near(a.industry.flows.copper.exports, 10);
    near(b.industry.flows.copper.imports, 5);
    near(c.industry.flows.copper.imports, 5);
    near(a.industry.flows.money.imports, 20);
    assert.equal(ensureStrategy(w).trades[2].delivered, 0);
    const snapshot = structuredClone(w.nations);
    settleIndustryTrade(w);
    dailyStrategy(w);
    // Strategy has other daily effects, but must not settle trades again.
    assert.equal(a.resources.copper, snapshot.AAA.resources.copper);
    assert.equal(a.resources.money, snapshot.AAA.resources.money);
});

test('competing contracts share treasury without a money reserve', () => {
    const w = fixture();
    const b = w.nations.BBB;
    assert.ok(b.industry);
    b.resources.money = 14;
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'copper', 10, 1), true);
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'rubber', 10, 1), true);
    settleIndustryTrade(w);
    near(b.resources.money, 0);
    near(b.industry.flows.money.exports, 14);
    for (const t of ensureStrategy(w).trades) near(t.delivered ?? -1, 7);
});

test('trade rejects energy, duplicate, inaccessible, embargoed and hostile deals; supports cancel', () => {
    const w = fixture();
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'energy', 1, 1), false);
    assert.equal(tradeOffer(w, 'AAA', 'DDD', 'copper', 1, 1), false);
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'copper', 1, 1), true);
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'copper', 1, 1), false);
    assert.equal(setTradeEmbargo(w, 'BBB', 'AAA', true), true);
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'rubber', 1, 1), false);
    settleIndustryTrade(w);
    assert.equal(ensureStrategy(w).trades[0].reason, 'embargo');
    assert.equal(ensureStrategy(w).trades[0].delivered, 0);
    assert.equal(cancelTrade(w, 'AAA', 'BBB', 'copper'), true);
    assert.equal(cancelTrade(w, 'AAA', 'BBB', 'copper'), false);
    setTradeEmbargo(w, 'BBB', 'AAA', false);
    w.nations.BBB.laws.trade = 'restricted';
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'copper', 1, 1), false);
    w.nations.BBB.laws.trade = 'free';
    w.wars.push(warKey('AAA', 'BBB'));
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'copper', 1, 1), false);
});

test('sea port capacity and hostile naval presence cause accounted cargo losses', () => {
    const w = fixture(true);
    const a = w.nations.AAA,
        b = w.nations.BBB;
    assert.ok(a.industry && b.industry);
    assert.equal(tradeOffer(w, 'AAA', 'BBB', 'copper', 10, 2), true);
    w.wars.push(warKey('AAA', 'CCC'));
    w.units.push({
        id: 1000,
        name: 'Raider',
        tag: 'CCC',
        province: 5,
        kind: 'naval',
        brigades: ['destroyer'],
        strength: 100,
        organization: 100,
        supply: 100,
        fuel: 100,
        order: [],
        progress: 0,
        parent: null,
        experience: 0,
    });
    settleIndustryTrade(w);
    const t = ensureStrategy(w).trades[0];
    assert.deepEqual(t.route, [1, 5, 2]);
    assert.equal(t.mode, 'sea');
    near(t.shipped ?? -1, 4);
    near(t.delivered ?? -1, 3.2);
    near(t.lost ?? -1, 0.8);
    near(a.industry.flows.copper.exports, 4);
    near(b.industry.flows.copper.imports, 3.2);
    near(a.resources.copper + b.resources.copper, 39.2);
    near(a.resources.money + b.resources.money, 200);
    near(t.paid ?? -1, 6.4);
    assert.match(t.reason ?? '', /convoy disruption/);
});

test('trade proposals respect a separate authorization, route and budget and reject stale acceptance', () => {
    const w = fixture(),
        buyer = w.nations.AAA,
        seller = w.nations.BBB;
    seller.ai = true;
    buyer.resources.copper = 0;
    buyer.industry!.grossDemand.copper = 2;
    buyer.industry!.flows.copper.demand = 2;
    seller.resources.copper = 1000;
    seller.industry!.grossDemand.copper = 0;
    ensureStrategy(w).diplomaticPoints.BBB = 10;
    assert.ok(
        setTradePolicy(w, 'AAA', { management: 'assisted', dailyBudget: 3, minReliability: 1 }),
    );
    const before = structuredClone(w);
    const proposal = previewImports(w, 'AAA', 'copper')[0];
    assert.ok(proposal);
    assert.equal(proposal.from, 'BBB');
    assert.equal(proposal.mode, 'land');
    assert.ok(proposal.amount * proposal.price <= 3);
    assert.deepEqual(w, before);
    w.hour = 7 * 24;
    ensureStrategy(w).lastTradeDay = 7;
    dailyTradeAI(w);
    assert.equal(ensureStrategy(w).trades.length, 0);
    assert.ok(setTradeEmbargo(w, 'AAA', 'BBB', true));
    assert.equal(applyTradeProposal(w, proposal), false);
    assert.ok(setTradeEmbargo(w, 'AAA', 'BBB', false));
    const current = previewImports(w, 'AAA', 'copper')[0];
    assert.ok(current && applyTradeProposal(w, current));
    assert.equal(buyer.resources.copper, 0);
    assert.equal(ensureStrategy(w).trades.length, 1);
});
