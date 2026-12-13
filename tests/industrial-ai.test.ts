import assert from 'node:assert/strict';
import test from 'node:test';
import { dailyAI, dailyPolitics } from '../src/diplomacy';
import { initializeEquipment, queueLine } from '../src/equipment';
import {
    initializeIndustry,
    industry,
    queueIndustryProject,
    reserveTarget,
} from '../src/industrial-core';
import {
    dailyIndustrialAI,
    industrialDemand,
    planIndustry,
    applyIndustryPlan,
} from '../src/industrial-ai';
import { ensureStrategy } from '../src/strategy';
import { researchState } from '../src/research-system';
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
        reinforcementBudget: 1,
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

test('player automation is opt-in and does not change locked or quantity-contract lines', () => {
    const { w, a, i, p } = fixture();
    w.player = a.tag;
    a.ai = false;
    i.management = 'manual';
    const u = formation();
    w.units.push(u);
    assert.equal(queueLine(w, a.tag, 'rifle_1936', 0.1), true);
    assert.equal(queueLine(w, a.tag, 'truck_1936', 0.1, 100), true);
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
    assert.ok(i.lines.some((l) => l.model === 'rifle_1936' && l.priority === 90));
    assert.ok(i.lines.some((l) => l.model === 'support_1936' && l.priority === 90));
    assert.ok(i.lines.reduce((sum, l) => sum + l.capacity, 0) <= i.effective.armament + 1e-8);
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
    assert.equal(i.inventory.rifle_1936 + industry(b).inventory.rifle_1936, 1000);
    assert.equal(a.resources.money + b.resources.money, money);
    assert.ok(i.projects.some((j) => j.kind === 'expand' && j.sector === 'armament'));
    w.hour += 28 * 24;
    dailyIndustrialAI(w, a, [p], [u], false);
    assert.equal(
        i.projects.filter((j) => j.kind === 'expand' && j.sector === 'armament').length,
        1,
    );
});

test('persistent aluminum shortage switches an unlocked fighter line to an allowed alternative', () => {
    const { w, a, i, p } = fixture();
    w.hour = 0;
    i.scarcity.aluminum = 1;
    a.resources.aluminum = 0;
    const u = formation('AAA', ['fighter'], 'air');
    w.units.push(u);
    assert.equal(queueLine(w, a.tag, 'fighter_1936', 0.5, null, 'meet-demand'), true);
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

test('AI commissions a material-saving design when no domestic alternative or partner is available', () => {
    const { w, a, b, i, p } = fixture();
    w.hour = 0;
    b.ai = false;
    delete i.models.fighter_mixed;
    a.tech.mixed_airframe = 1;
    i.scarcity.aluminum = 1;
    a.resources.aluminum = 0;
    const u = formation('AAA', ['fighter'], 'air');
    w.units.push(u);
    const research = researchState(a);
    dailyIndustrialAI(w, a, [p], [u], true);
    const project = research.projects.find((x) => x.kind === 'design');
    assert.ok(project && project.kind === 'design');
    assert.equal(project.commissioned, true);
    assert.ok((project.model.recipe.aluminum ?? 0) < (i.models.fighter_1936.recipe.aluminum ?? 0));
    assert.equal(i.models[project.model.id], undefined, 'no instant unlock');
    w.hour += 28 * 24;
    dailyIndustrialAI(w, a, [p], [u], true);
    assert.equal(research.projects.filter((x) => x.kind === 'design').length, 1);
});

test('AI licenses a substantially less material-intensive foreign model, paying the seller', () => {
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
    dailyIndustrialAI(w, a, [p], [u], true);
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
    i.effective.armament = 0;
    const changed = structuredClone(w);
    assert.equal(applyIndustryPlan(w, plan), false);
    assert.deepEqual(w, changed);
    i.effective.armament = i.installed.armament;
    assert.equal(applyIndustryPlan(w, planIndustry(w, a)), true);
    assert.ok(i.lines.length);
    const d = industrialDemand(a, [u]);
    assert.equal(d.horizon, 30);
    assert.equal(d.immediate.rifle, d.replacements.rifle);
    assert.equal(d.gross.rifle, d.targets.rifle + (d.committed.rifle ?? 0));
    assert.equal(
        d.deficits.rifle,
        d.targets.rifle - (d.stock.rifle ?? 0) - (d.forecast.rifle ?? 0),
    );
});

test('completed fixed orders do not reserve idle work and a single assisted action is atomic', () => {
    const { w, a, i } = fixture();
    w.player = a.tag;
    i.management = 'assisted';
    assert.ok(queueLine(w, a.tag, 'rifle_1936', i.effective.armament, 1));
    i.lines[0].produced = 1;
    const u = formation();
    w.units.push(u);
    const plan = planIndustry(w, a);
    assert.ok(plan.actions.length);
    const before = structuredClone(i.lines[0]);
    assert.ok(applyIndustryPlan(w, plan, 0));
    assert.deepEqual(i.lines[0], before);
    assert.equal(i.lines.length, 2);
});

test('national priority changes planner weights but not locked orders or physical capacity', () => {
    const { w, a, i } = fixture();
    w.player = a.tag;
    i.management = 'assisted';
    w.units.push(formation('AAA', ['infantry']));
    a.production.push({ id: 1, item: 'artillery', province: 1, progress: 0, cost: 1, days: 50 });
    assert.ok(queueLine(w, a.tag, 'rifle_1936', 0.1));
    i.lines[0].locked = true;
    const demand = industrialDemand(a, w.units);
    i.productionPriority = 'reinforcement';
    const reinforcement = planIndustry(w, a, demand);
    i.productionPriority = 'expansion';
    const expansion = planIndustry(w, a, demand);
    assert.notDeepEqual(reinforcement, expansion);
    assert.ok(expansion.actions.every((x) => x.kind !== 'update' || x.id !== i.lines[0].id));
    const before = structuredClone(i.lines);
    assert.equal(applyIndustryPlan(w, reinforcement), false);
    assert.deepEqual(i.lines, before);
    assert.equal(applyIndustryPlan(w, expansion), true);
    assert.deepEqual(i.lines[0], before[0]);
});
