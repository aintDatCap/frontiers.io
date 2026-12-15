import { queueIndustryProject } from '../src/economy/industrial-projects';
import assert from 'node:assert/strict';
import test from 'node:test';
import { dailyAI, dailyPolitics } from '../src/politics/diplomacy';
import { initializeEquipment, queueLine, updateLine } from '../src/economy/equipment';
import {
    initializeIndustry,
    beginIndustryDay,
    industry,
    reserveTarget,
} from '../src/economy/industrial-core';
import {
    dailyIndustrialAI,
    industrialDemand,
    planIndustry,
    applyIndustryPlan,
} from '../src/economy/industrial-ai';
import { ensureStrategy } from '../src/politics/strategy';
import { licenseResearchModel, researchState } from '../src/economy/research-system';
import { lineEstablishments } from '../src/economy/industry-establishments';
import { SECTORS } from '../src/economy/industry-types';
import type { Nation, Province, Unit, World } from '../src/types';

function fixture() {
    const nation = (tag: string, capital: number): Nation => ({
        tag,
        capital,
        name: tag,
        color: 0,
        faction: '',
        leadership: 10,
        resources: {
            coal: 1000,
            oil: 1000,
            metal: 1000,
            aluminum: 1000,
            copper: 1000,
            rubber: 1000,
            rares: 1000,
            energy: 0,
            fuel: 1000,
            supplies: 1000,
            money: 10000,
            manpower: 0,
        },
        unity: 100,
        dissent: 0,
        neutrality: 0,
        officers: 100,
        tech: { air: 2, industry: 1 },
        production: [],
        laws: {
            economy: 'basic',
            mobilization: 'mobilized',
            trade: 'free',
            conscription: 'two-year',
        },
        relations: {},
        spies: {},
        leadershipBudget: { research: 1, officers: 1, diplomacy: 1, espionage: 1 },
        ai: true,
    });
    const province = (owner: string, id: number, neighbor: number): Province => ({
        id,
        owner,
        controller: owner,
        name: owner,
        terrain: 'plains',
        x: id,
        y: 0,
        neighbors: [neighbor],
        vp: 1,
        infrastructure: 100,
        port: 0,
        airbase: 1,
        fort: 0,
        resources: { coal: 20, metal: 10, oil: 5, aluminum: 3, copper: 3, rubber: 1, rares: 2 },
        supply: 100,
        population: 10000000,
    });
    const a = nation('AAA', 1),
        b = nation('BBB', 2);
    const p = province('AAA', 1, 2),
        q = province('BBB', 2, 1);
    const w: World = {
        player: 'ZZZ',
        hour: 7 * 24,
        seed: 1,
        provinces: [p, q],
        nations: { AAA: a, BBB: b },
        units: [],
        wars: [],
        log: [],
        nextUnitId: 1,
        scenario: 'test',
    };
    initializeIndustry(
        w,
        new Map([
            [1, 30],
            [2, 30],
        ]),
    );
    initializeEquipment(w);
    for (const n of [a, b]) {
        const i = industry(n);
        i.lines = [];
        i.inventory = {};
    }
    // Most planner tests model a nation with enough whole armament cohorts to diversify.
    assert.ok(p.industry);
    p.industry.installed.armament = 20;
    beginIndustryDay(w);
    // Planning occurs after the daily civilian settlement, not before it.
    for (const n of [a, b]) industry(n).civilianFulfilled = industry(n).civilianDemand;
    return { w, a, b, p, q, i: industry(a) };
}

function formation(tag = 'AAA', brigades = ['infantry'], kind: Unit['kind'] = 'land'): Unit {
    return {
        tag,
        brigades,
        kind,
        id: 1,
        name: 'Formation',
        province: 1,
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
}

test('player automation is opt-in and does not change locked continuous lines', () => {
    const { w, a, i, p } = fixture();
    w.player = a.tag;
    a.ai = false;
    i.management = 'manual';
    const u = formation();
    w.units.push(u);
    assert.equal(queueLine(w, a.tag, 'rifle_1936', 1), true);
    assert.equal(queueLine(w, a.tag, 'truck_1936', 1), true);
    i.lines[0].locked = true;
    const before = structuredClone(i);
    dailyAI(w);
    assert.deepEqual(i, before);
    i.management = 'automatic';
    dailyIndustrialAI(w, a, [p], [u], false);
    assert.deepEqual(i.lines.slice(0, 2), before.lines);
    assert.ok(i.lines.some((l) => l.model === 'support_1936'));
    assert.equal(a.production.length, 0);
});

test('replacement demand is served before recruitment; capacity is capped and weekly decisions stable', () => {
    const { w, a, i, p } = fixture();
    const u = formation();
    u.strength = 50;
    w.units.push(u);
    a.resources.manpower = 20000;
    dailyIndustrialAI(w, a, [p], [u], true);
    assert.equal(a.production.length, 0);
    assert.equal(a.laws.economy, 'war');
    assert.ok(i.lines.some((l) => l.model === 'rifle_1936'));
    assert.ok(i.lines.some((l) => l.model === 'support_1936'));
    for (const sector of SECTORS) {
        const assigned = i.lines
            .filter((l) => i.models[l.model].sector === sector)
            .reduce((sum, l) => sum + lineEstablishments(l), 0);
        assert.ok(Number.isInteger(assigned) && assigned <= p.industry!.installed[sector]);
    }
    const lineIds = i.lines.map((l) => l.id);
    const snapshot = structuredClone(i);
    w.hour += 24;
    dailyIndustrialAI(w, a, [p], [u], true);
    assert.deepEqual(i, snapshot);
    w.hour += 6 * 24;
    dailyIndustrialAI(w, a, [p], [u], true);
    assert.deepEqual(
        i.lines.map((l) => l.id),
        lineIds,
    );
    i.inventory = { rifle_1936: 10000, support_1936: 1000 };
    u.equipment = { rifle_1936: 2400, support_1936: 80 };
    a.resources.manpower = 100;
    w.hour += 7 * 24;
    dailyIndustrialAI(w, a, [p], [u], true);
    assert.equal(a.production.length, 0, 'protect manpower for existing formation');
    a.resources.manpower = 20000;
    w.hour += 7 * 24;
    dailyIndustrialAI(w, a, [p], [u], true);
    assert.equal(a.production.length, 1);
    assert.ok(a.resources.manpower < 20000);
});

test('a minor with no armament capacity imports conserved equipment and queues expansion', () => {
    const { w, a, b, i, p } = fixture();
    w.hour = 0;
    i.effective.armament = i.installed.armament = 0;
    assert.ok(p.industry);
    p.industry.installed.armament = 0;
    industry(b).inventory.rifle_1936 = 1000;
    const money = a.resources.money + b.resources.money;
    const u = formation();
    w.units.push(u);
    dailyIndustrialAI(w, a, [p], [u], false);
    assert.equal(i.lines.length, 0);
    assert.ok(i.inventory.rifle_1936 > 0);
    assert.equal(i.inventory.rifle_1936 + (industry(b).inventory.rifle_1936 ?? 0), 1000);
    assert.equal(a.resources.money + b.resources.money, money);
    assert.ok(i.projects.some((j) => j.kind === 'expand' && j.sector === 'armament'));
    w.hour += 28 * 24;
    dailyIndustrialAI(w, a, [p], [u], false);
    assert.equal(
        i.projects.filter((j) => j.kind === 'expand' && j.sector === 'armament').length,
        1,
    );
});

test('one delegated armament cohort reserves a service week without touching locked lines', () => {
    const { w, a, i, p } = fixture();
    w.player = a.tag;
    w.units.push(formation());
    p.industry!.installed.armament = 1;
    assert.ok(queueLine(w, a.tag, 'rifle_1936', 1, false));
    i.damaged.rifle_1936 = 100;
    w.hour = 14 * 24;
    assert.ok(applyIndustryPlan(w, planIndustry(w, a)));
    assert.equal(
        i.lines.reduce((sum, l) => sum + lineEstablishments(l), 0),
        0,
    );
    beginIndustryDay(w);
    assert.ok(i.freeWork.armament > 0);
    assert.equal(i.freeWork.armament, i.effective.armament);
    w.hour += 7 * 24;
    assert.ok(applyIndustryPlan(w, planIndustry(w, a)));
    assert.equal(
        i.lines.reduce((sum, l) => sum + lineEstablishments(l), 0),
        1,
    );
    beginIndustryDay(w);
    assert.equal(i.freeWork.armament, 0);
    const line = i.lines.find((l) => lineEstablishments(l) === 1)!;
    assert.ok(updateLine(w, a.tag, line.id, { locked: true }));
    w.hour += 7 * 24;
    assert.ok(applyIndustryPlan(w, planIndustry(w, a)));
    assert.equal(lineEstablishments(i.lines.find((l) => l.id === line.id)!), 1);
});

test('persistent aluminum shortage switches an unlocked fighter line to an allowed alternative', () => {
    const { w, a, i, p } = fixture();
    w.hour = 0;
    i.scarcity.aluminum = 1;
    a.resources.aluminum = 0;
    const u = formation('AAA', ['fighter'], 'air');
    w.units.push(u);
    assert.equal(queueLine(w, a.tag, 'fighter_1936', 1, false), true);
    const id = i.lines[0].id;
    dailyIndustrialAI(w, a, [p], [u], true);
    assert.equal(i.lines[0].id, id);
    assert.equal(i.lines[0].model, 'fighter_mixed');
    assert.ok(i.lines[0].retool > 0);
    assert.equal(i.lines.length, 1);
});

test('capture cancels an AI project and surrender counts all equipment once even with zero people', () => {
    const { w, a, b, i, p, q } = fixture();
    assert.equal(
        queueIndustryProject(w, a.tag, {
            kind: 'expand',
            province: p.id,
            sector: 'armament',
            amount: 1,
        }),
        true,
    );
    p.controller = b.tag;
    dailyIndustrialAI(w, a, [], [], true);
    assert.equal(i.projects.length, 0);
    const u = formation();
    u.strength = 0;
    u.equipment = { rifle_1936: 123 };
    w.units.push(u);
    w.wars.push('AAA:BBB');
    a.unity = 10;
    dailyPolitics(w);
    assert.equal(w.units.length, 0);
    assert.equal(i.losses.rifle_1936, 123);
    dailyPolitics(w);
    assert.equal(i.losses.rifle_1936, 123);
    assert.equal(p.owner, q.owner);
});

test('industrial automation never authorizes foreign purchases for the player', () => {
    const { w, a, b, i, p } = fixture();
    w.player = a.tag;
    a.ai = false;
    i.management = 'automatic';
    a.resources.coal = 0;
    i.flows.coal.demand = 5;
    i.grossDemand.coal = 10 / 30;
    ensureStrategy(w).diplomaticPoints[b.tag] = 10;
    const stock = b.resources.coal;
    dailyIndustrialAI(w, a, [p], [], false);
    const trade = ensureStrategy(w).trades.find((t) => t.to === a.tag && t.resource === 'coal');
    assert.equal(trade, undefined);
    assert.equal(a.resources.coal, 0);
    assert.equal(b.resources.coal, stock);
    dailyIndustrialAI(w, a, [p], [], false);
    assert.equal(
        ensureStrategy(w).trades.filter((t) => t.to === a.tag && t.resource === 'coal').length,
        0,
    );
});

test('scarcity never unlocks an unavailable design or manufactures missing materials', () => {
    const { w, a, b, i, p } = fixture();
    w.hour = 0;
    b.ai = false;
    a.tech.air = 0;
    i.scarcity.aluminum = 1;
    a.resources.aluminum = 0;
    const u = formation('AAA', ['fighter'], 'air');
    w.units.push(u);
    assert.equal(queueLine(w, a.tag, 'fighter_mixed', 1), false);
    dailyIndustrialAI(w, a, [p], [u], true);
    assert.ok(i.lines.every((l) => l.model !== 'fighter_mixed'));
    assert.equal(a.resources.aluminum, 0);
    assert.equal(i.inventory.fighter_1936 ?? 0, 0);
    assert.equal(i.inventory.fighter_mixed ?? 0, 0);
});

test('contextual license pays the seller and permits a less material-intensive model', () => {
    const { w, a, b, i, p } = fixture();
    w.hour = 0;
    i.scarcity.aluminum = 1;
    a.resources.aluminum = 0;
    const u = formation('AAA', ['fighter'], 'air');
    w.units.push(u);
    const research = researchState(a);
    const source = structuredClone(i.models.fighter_1936);
    source.id = 'foreign-fighter';
    source.recipe = { ...source.recipe, aluminum: 0.02 };
    industry(b).models[source.id] = source;
    const buyerMoney = a.resources.money;
    const sellerMoney = b.resources.money;
    assert.ok(licenseResearchModel(w, a.tag, b.tag, source.id));
    const entry = Object.entries(research.licenses).find(([, x]) => x.source === source.id);
    assert.ok(entry);
    const [licensed, terms] = entry;
    assert.equal(terms.seller, b.tag);
    assert.equal(i.models[licensed].family, 'fighter');
    assert.equal(a.resources.money, buyerMoney - terms.price);
    assert.equal(b.resources.money, sellerMoney + terms.price);
});

test('AI protects supply reserves and does not recruit during civilian essential shortages', () => {
    const { w, a, i, p } = fixture();
    i.civilianDemand = 10;
    i.civilianFulfilled = 2;
    i.flows.supplies.used = 5;
    i.flows.fuel.used = 3;
    a.resources.manpower = 20000;
    i.inventory = { rifle_1936: 10000, support_1936: 1000 };
    dailyIndustrialAI(w, a, [p], [], false);
    assert.equal(a.production.length, 0);
    i.grossDemand.supplies = 5;
    i.grossDemand.fuel = 3;
    assert.equal(reserveTarget(a, 'supplies'), 150);
    assert.equal(reserveTarget(a, 'fuel'), 90);
    i.civilianFulfilled = 10;
    w.hour += 7 * 24;
    dailyIndustrialAI(w, a, [p], [], false);
    assert.equal(a.production.length, 1);
});

test('assisted planning is a pure deterministic preview and stale acceptance is atomic', () => {
    const { w, a, i, p } = fixture();
    w.player = a.tag;
    a.ai = false;
    i.management = 'assisted';
    const u = formation();
    w.units.push(u);
    const before = structuredClone(w);
    const plan = planIndustry(w, a);
    assert.ok(plan.actions.length);
    assert.deepEqual(planIndustry(w, a), plan);
    dailyIndustrialAI(w, a, [p], [u], false);
    assert.deepEqual(w, before);
    const installed = p.industry!.installed.armament;
    p.industry!.installed.armament = 0;
    const changed = structuredClone(w);
    assert.equal(applyIndustryPlan(w, plan), false);
    assert.deepEqual(w, changed);
    p.industry!.installed.armament = installed;
    assert.equal(applyIndustryPlan(w, planIndustry(w, a)), true);
    assert.ok(i.lines.length);
    const d = industrialDemand(a, [u]);
    assert.equal(d.horizon, 30);
    assert.equal(d.immediate.rifle, Math.max(0, d.replacements.rifle - (d.stock.rifle ?? 0)));
    assert.equal(d.gross.rifle, d.targets.rifle + (d.committed.rifle ?? 0));
    assert.equal(
        d.deficits.rifle,
        d.targets.rifle - (d.stock.rifle ?? 0) - (d.forecast.rifle ?? 0),
    );
});

test('paused locked lines reserve cohorts and a single assisted action is atomic', () => {
    const { w, a, i, p } = fixture();
    w.player = a.tag;
    i.management = 'assisted';
    const count = p.industry!.installed.armament;
    assert.ok(count > 2);
    assert.ok(queueLine(w, a.tag, 'rifle_1936', 1));
    assert.ok(updateLine(w, a.tag, i.lines[0].id, { paused: true }));
    assert.equal(queueLine(w, a.tag, 'support_1936', count), false);
    w.units.push(formation());
    const plan = planIndustry(w, a);
    assert.ok(plan.actions.length);
    const before = structuredClone(i.lines[0]);
    assert.ok(applyIndustryPlan(w, plan, 0));
    assert.deepEqual(i.lines[0], before);
    assert.equal(i.lines.length, 2);
    assert.ok(i.lines.reduce((sum, l) => sum + lineEstablishments(l), 0) <= count);
});

test('locking a delegated line invalidates stale assistance without changing any allocation', () => {
    const { w, a, i } = fixture();
    w.player = a.tag;
    i.management = 'assisted';
    w.units.push(formation('AAA', ['infantry']));
    assert.ok(queueLine(w, a.tag, 'rifle_1936', 1, false));
    const plan = planIndustry(w, a);
    assert.ok(plan.actions.some((x) => x.kind === 'update' && x.id === i.lines[0].id));
    assert.ok(updateLine(w, a.tag, i.lines[0].id, { locked: true }));
    const before = structuredClone(w);
    assert.equal(applyIndustryPlan(w, plan), false);
    assert.deepEqual(w, before);
    const fresh = planIndustry(w, a);
    assert.ok(fresh.actions.every((x) => x.kind !== 'update' || x.id !== i.lines[0].id));
    assert.ok(applyIndustryPlan(w, fresh));
    assert.deepEqual(i.lines[0], before.nations[a.tag].industry!.lines[0]);
});

test('assisted proposal becomes stale when the source cohort changes at equal national count', () => {
    const { w, a, b, i, p, q } = fixture();
    w.player = a.tag;
    i.management = 'assisted';
    w.units.push(formation());
    const plan = planIndustry(w, a);
    assert.ok(plan.actions.some((action) => action.kind === 'create'));
    assert.ok(p.industry && q.industry);
    q.industry.installed = structuredClone(p.industry.installed);
    p.controller = b.tag;
    q.controller = a.tag;
    const before = structuredClone(w);
    assert.equal(
        applyIndustryPlan(w, plan),
        false,
        'a count-identical plan must not silently change its provincial source',
    );
    assert.deepEqual(w, before);
});
