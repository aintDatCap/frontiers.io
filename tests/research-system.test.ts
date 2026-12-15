import assert from 'node:assert/strict';
import test from 'node:test';
import { industry, initializeIndustry } from '../src/economy/industrial-core';
import { initializeEquipment } from '../src/economy/equipment';
import type { EquipmentModel } from '../src/economy/industry-types';
import {
    cancelResearchGoal,
    clearResearchGoals,
    pauseResearchGoal,
    reorderResearchGoal,
    dailyResearch,
    initializeResearch,
    licenseResearchModel,
    procureResearchEquipment,
    queueResearchGoal,
    researchState,
    researchGoalPath,
    researchCatalog,
    setResearchPolicy,
    validateResearch,
} from '../src/economy/research-system';
import type { Nation, World } from '../src/types';

function nation(tag: string): Nation {
    return {
        tag,
        name: tag,
        color: 0,
        capital: 1,
        faction: '',
        leadership: 30,
        resources: {
            coal: 1e5,
            oil: 1e5,
            metal: 1e5,
            aluminum: 1e5,
            copper: 1e5,
            rubber: 1e5,
            rares: 1e5,
            energy: 1e5,
            fuel: 1e5,
            supplies: 1e5,
            money: 1e5,
            manpower: 1e5,
        },
        unity: 100,
        dissent: 0,
        neutrality: 0,
        officers: 0,
        tech: { industry: 1, air: 2, education: 5 },
        production: [],
        laws: {},
        relations: {},
        spies: {},

        leadershipBudget: { research: 1, officers: 0, diplomacy: 0, espionage: 0 },
        ai: false,
    };
}
const aircraft: EquipmentModel = {
    id: 'test-fighter',
    name: 'Test fighter',
    family: 'fighter',
    sector: 'aircraft',
    work: 4,
    recipe: { aluminum: 2, metal: 1, copper: 0.1, energy: 0.5 },
    stats: { attack: 10, defense: 5, speed: 100, reliability: 0.7, range: 100 },
    requires: { air: 1 },
    provenance: 'Synthetic test fixture',
};
function fixture() {
    const n = nation('AAA'),
        seller = nation('BBB');
    const w: World = {
        hour: 0,
        seed: 1,
        player: n.tag,
        provinces: ['AAA', 'BBB'].map((tag, id) => ({
            id,
            name: tag,
            owner: tag,
            controller: tag,
            terrain: 'plains',
            x: id,
            y: 0,
            neighbors: [1 - id],
            vp: 0,
            infrastructure: 100,
            port: 0,
            airbase: 0,
            fort: 0,
            resources: {},
            supply: 100,
        })),
        nations: { AAA: n, BBB: seller },
        units: [],
        wars: [],
        log: [],
        nextUnitId: 1,
        scenario: 'test',
    };
    initializeIndustry(w);
    initializeEquipment(w);
    initializeResearch(w);
    for (const country of [n, seller]) {
        country.resources = nation(country.tag).resources;
        const i = industry(country);
        i.skilled = 1e6;
        i.effective.aircraft = 100;
        i.effective.civilian = 100;
        i.effective.armament = 100;
        i.effective.vehicle = 100;
        i.models[aircraft.id] = structuredClone(aircraft);
        for (const key of ['aircraft', 'civilian', 'armament', 'vehicle', 'shipbuilding'] as const)
            i.freeWork[key] = 100;
    }
    return { w, n, seller };
}
function tick(w: World, n: Nation, days = 1) {
    for (let day = 0; day < days; day++) {
        w.hour += 24;
        const i = industry(n);
        for (const key of [
            'aircraft',
            'civilian',
            'armament',
            'vehicle',
            'shipbuilding',
        ] as const) {
            i.used[key] = 0;
            i.freeWork[key] = 100;
        }
        n.resources.energy = 1e5;
        dailyResearch(w, n);
    }
}

test('finite graph has valid acyclic edges and explicit previous milestones', () => {
    const catalog = researchCatalog(),
        nodes = new Map(catalog.map((c) => [c.id, c]));
    assert.equal(nodes.size, catalog.length);
    assert.ok(catalog.length < 200);
    const visit = (id: string, seen = new Set<string>()) => {
        assert.ok(!seen.has(id), 'cycle at ' + id);
        const c = nodes.get(id);
        assert.ok(c, 'missing edge ' + id);
        for (const req of c.prerequisites) visit(req, new Set([...seen, id]));
    };
    for (const c of catalog) visit(c.id);
    assert.ok(nodes.get('air:3')?.prerequisites.includes('air:2'));
    const { w, n } = fixture();
    n.tech.air = 6;
    assert.equal(queueResearchGoal(w, n.tag, 'air'), false);
});

test('shared prerequisites deduplicate; goals reorder, pause, cancel and clear while preserving earned work', () => {
    const { w, n } = fixture();
    assert.ok(queueResearchGoal(w, n.tag, 'artillery'));
    assert.ok(queueResearchGoal(w, n.tag, 'anti_tank'));
    assert.deepEqual(researchGoalPath(n, 'artillery'), ['infantry:1', 'artillery:1']);
    assert.equal(queueResearchGoal(w, n.tag, 'artillery'), false);
    assert.ok(reorderResearchGoal(w, n.tag, 'anti_tank', 0));
    tick(w, n);
    const s = researchState(n),
        p = s.programs['infantry:1'];
    assert.ok(p.progress > 0);
    assert.equal(Object.keys(s.programs).filter((id) => id === 'infantry:1').length, 1);
    assert.ok(pauseResearchGoal(w, n.tag, 'anti_tank', true));
    assert.ok(cancelResearchGoal(w, n.tag, 'artillery'));
    const progress = p.progress,
        money = n.resources.money;
    tick(w, n);
    assert.equal(p.progress, progress);
    assert.equal(n.resources.money, money);
    assert.ok(clearResearchGoals(w, n.tag));
    assert.ok(queueResearchGoal(w, n.tag, 'infantry:1'));
    tick(w, n);
    assert.ok(p.progress > progress);
    assert.ok(validateResearch(n));
});

test('theory is paid without aluminum; prototype stalls atomically and resumes on actual free work', () => {
    const { w, n } = fixture();
    n.resources.aluminum = 0;
    assert.ok(queueResearchGoal(w, n.tag, 'air'));
    assert.ok(setResearchPolicy(w, n.tag, { investment: 'high' }));
    const cash = n.resources.money;
    tick(w, n, 150);
    const s = researchState(n),
        p = s.programs['air:3'];
    assert.equal(p.progress, 0.65);
    assert.equal(n.tech.air, 2);
    assert.ok(n.resources.money < cash);
    assert.equal(p.bottleneck, 'aluminum');
    const before = { ...n.resources };
    tick(w, n);
    assert.equal(n.resources.money, before.money);
    assert.equal(n.resources.metal, before.metal);
    assert.equal(s.work, 0);
    n.resources.aluminum = 1000;
    w.hour += 24;
    industry(n).freeWork.aircraft = 0;
    dailyResearch(w, n);
    assert.equal(p.progress, 0.65);
    assert.equal(p.bottleneck, 'aircraft capacity');
    tick(w, n, 150);
    assert.equal(n.tech.air, 3);
    assert.ok(n.resources.aluminum < 1000);
    assert.ok(!s.programs['air:3']);
    assert.ok(validateResearch(n));
});

test('blocked prototype yields the slot to feasible theory; funding and slots share one pool', () => {
    const { w, n } = fixture();
    assert.ok(queueResearchGoal(w, n.tag, 'air'));
    const s = researchState(n);
    s.programs['air:3'] = { progress: 0.65, lastWork: 0, bottleneck: '' };
    n.resources.aluminum = 0;
    assert.ok(queueResearchGoal(w, n.tag, 'education'));
    assert.ok(queueResearchGoal(w, n.tag, 'agriculture'));
    n.resources.money = 0.12;
    tick(w, n);
    assert.equal(s.programs['air:3'].progress, 0.65);
    assert.ok(s.programs['education:6'].progress > 0);
    assert.equal(s.programs['agriculture:1'].progress, 0);
    assert.equal(s.slots, 1);
    assert.ok(s.spent <= 0.12 + 1e-8);
    assert.ok(Math.abs(s.work - s.capacity) < 1e-8);
    n.resources.money = 100;
    tick(w, n);
    assert.ok(s.slots > 1);
    assert.ok(s.programs['agriculture:1'].progress > 0);
    assert.ok(Math.abs(s.work - s.capacity) < 1e-8);
    assert.ok(validateResearch(n));
});

test('catalog model goals unlock existing model requirements without offers or changing production', () => {
    const { w, n } = fixture();
    n.tech.air = 0;
    assert.ok(queueResearchGoal(w, n.tag, aircraft.id));
    assert.deepEqual(researchGoalPath(n, aircraft.id), ['air:1']);
    const models = industry(n).lines.map((l) => l.model);
    assert.ok(setResearchPolicy(w, n.tag, { investment: 'high' }));
    tick(w, n, 200);
    assert.equal(n.tech.air, 1);
    assert.equal(researchState(n).goals.length, 0);
    assert.deepEqual(
        industry(n).lines.map((l) => l.model),
        models,
    );
    assert.equal(queueResearchGoal(w, n.tag, aircraft.id), false);
    assert.ok(validateResearch(n));
});

test('fixed material alternatives have a concrete capability requirement and tradeoff', () => {
    const { w, n } = fixture();
    const m = industry(n).models.fighter_conductor_saving;
    const base = industry(n).models.fighter_1936;
    assert.ok(m && base);
    assert.equal(m.requires?.electrical_substitution, 1);
    assert.ok((m.recipe.copper ?? 0) < (base.recipe.copper ?? 0));
    assert.ok(m.work > base.work);
    assert.ok(queueResearchGoal(w, n.tag, m.id));
    tick(w, n, 200);
    assert.equal(n.tech.electrical_substitution, 1);
});

test('licensing and procurement are paid, bilateral, and conserve gear', () => {
    const { w, n, seller } = fixture();
    const buyerCash = n.resources.money,
        sellerCash = seller.resources.money;
    assert.ok(licenseResearchModel(w, n.tag, seller.tag, aircraft.id));
    assert.equal(licenseResearchModel(w, n.tag, seller.tag, aircraft.id), false);
    assert.ok(n.resources.money < buyerCash);
    assert.equal(n.resources.money + seller.resources.money, buyerCash + sellerCash);
    industry(seller).inventory[aircraft.id] = 3;
    assert.equal(procureResearchEquipment(w, n.tag, seller.tag, aircraft.id, 4), false);
    assert.ok(procureResearchEquipment(w, n.tag, seller.tag, aircraft.id, 2));
    assert.equal(industry(seller).inventory[aircraft.id], 1);
    assert.equal(industry(n).inventory[aircraft.id], 2);
    w.wars.push('AAA:BBB');
    assert.equal(procureResearchEquipment(w, n.tag, seller.tag, aircraft.id, 1), false);
});

test('save round-trip deterministic; malformed state and old fields rejected', () => {
    const { w, n } = fixture();
    assert.ok(queueResearchGoal(w, n.tag, 'education'));
    tick(w, n);
    const copy: World = JSON.parse(JSON.stringify(w));
    assert.ok(validateResearch(copy.nations.AAA));
    tick(w, n);
    tick(copy, copy.nations.AAA);
    assert.deepEqual(researchState(n), researchState(copy.nations.AAA));
    researchState(copy.nations.AAA).programs['education:6'].progress = Infinity;
    assert.equal(validateResearch(copy.nations.AAA), false);
    Object.assign(researchState(n), { publicShare: 50 });
    assert.equal(validateResearch(n), false);
});

test('minor has at least one slot with usable staff; no staff or funds means no progress', () => {
    const { w, n } = fixture();
    industry(n).skilled = 100;
    assert.ok(queueResearchGoal(w, n.tag, 'education'));
    tick(w, n);
    const s = researchState(n),
        p = s.programs['education:6'];
    assert.equal(s.slots, 1);
    assert.ok(p.progress > 0);
    const before = p.progress;
    n.resources.money = 0;
    tick(w, n);
    assert.equal(p.progress, before);
    assert.equal(s.spent, 0);
    assert.equal(s.slots, 0);
    assert.equal(s.capacity, 0);
    industry(n).skilled = 0;
    n.resources.money = 100;
    tick(w, n);
    assert.equal(s.slots, 0);
    assert.equal(p.progress, before);
});

test('partial prototype capacity is paid once and remaining slot work advances theory', () => {
    const { w, n } = fixture();
    industry(n).skilled = 100;
    assert.ok(queueResearchGoal(w, n.tag, 'air'));
    assert.ok(queueResearchGoal(w, n.tag, 'education'));
    const s = researchState(n),
        i = industry(n);
    s.programs['air:3'] = { progress: 0.65, lastWork: 0, bottleneck: '' };
    i.freeWork.aircraft = 0.025;
    const metal = n.resources.metal;
    dailyResearch(w, n);
    assert.equal(s.slots, 1);
    assert.equal(s.programs['air:3'].lastWork, 0.025);
    assert.equal(i.freeWork.aircraft, 0);
    assert.ok(Math.abs(metal - n.resources.metal - 0.025 * 0.12) < 1e-8);
    assert.equal(s.programs['air:3'].bottleneck, 'aircraft capacity');
    assert.ok(s.programs['education:6'].progress > 0);
    assert.ok(Math.abs(s.work - s.capacity) < 1e-8);
    assert.ok(validateResearch(n));
});

test('remaining daily work crosses the theory boundary without creating capacity', () => {
    const { w, n } = fixture();
    assert.ok(queueResearchGoal(w, n.tag, 'air'));
    const s = researchState(n),
        i = industry(n);
    s.programs['air:3'] = { progress: 0.64999, lastWork: 0, bottleneck: '' };
    const cash = n.resources.money;
    tick(w, n);
    assert.ok(s.programs['air:3'].progress > 0.65);
    assert.ok(i.used.aircraft > 0);
    assert.ok(Math.abs(s.work - s.capacity) < 1e-8);
    assert.ok(Math.abs(cash - n.resources.money - s.spent) < 1e-8);
    assert.ok(s.spent <= s.budget + 1e-8);
    assert.ok(validateResearch(n));
});

test('AI fills a funded slot despite an existing blocked prototype', () => {
    const { w, n } = fixture();
    n.ai = true;
    w.player = 'BBB';
    industry(n).skilled = 100;
    assert.ok(queueResearchGoal(w, n.tag, 'air'));
    const s = researchState(n);
    s.programs['air:3'] = { progress: 0.65, lastWork: 0, bottleneck: '' };
    n.resources.aluminum = 0;
    tick(w, n);
    assert.equal(s.slots, 1);
    assert.equal(s.programs['air:3'].progress, 0.65);
    assert.ok(Object.entries(s.programs).some(([id, p]) => id !== 'air:3' && p.progress > 0));
    assert.ok(Math.abs(s.work - s.capacity) < 1e-8);
    assert.ok(validateResearch(n));
});
