import assert from 'node:assert/strict';
import test from 'node:test';
import { industry, initializeIndustry } from '../src/industrial-core';
import type { EquipmentModel } from '../src/industry-types';
import {
    cancelResearchProject,
    configureResearchProject,
    setResearchPriority,
    adoptResearchOffer,
    commissionDesign,
    dailyResearch,
    DEFAULT_DESIGN,
    initializeResearch,
    licenseResearchModel,
    previewDesign,
    procureResearchEquipment,
    queueResearchGoal,
    researchState,
    researchGoalPath,
    setResearchPolicy,
    validateResearch,
} from '../src/research-system';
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
        reinforcementBudget: 1,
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
    initializeResearch(w);
    setResearchPolicy(w, n.tag, { automation: false });
    for (const country of [n, seller]) {
        country.resources = nation(country.tag).resources;
        const i = industry(country);
        i.skilled = 1e6;
        i.effective.aircraft = 100;
        i.effective.civilian = 100;
        i.effective.armament = 100;
        i.effective.vehicle = 100;
        i.models[aircraft.id] = structuredClone(aircraft);
        i.reserve = {};
    }
    return { w, n, seller };
}
function tick(w: World, n: Nation, days = 1) {
    for (let day = 0; day < days; day++) {
        w.hour += 24;
        const i = industry(n);
        for (const key of Object.keys(i.used)) {
            if (key === 'aircraft') i.used.aircraft = 0;
            if (key === 'civilian') i.used.civilian = 0;
            if (key === 'armament') i.used.armament = 0;
            if (key === 'vehicle') i.used.vehicle = 0;
            if (key === 'shipbuilding') i.used.shipbuilding = 0;
        }
        n.resources.energy = 1e5;
        dailyResearch(w, n);
    }
}
test('public science consumes actual funding, completes with skilled staff, and pauses without funds', () => {
    const { w, n } = fixture();
    setResearchPolicy(w, n.tag, { automation: false });
    assert.equal(queueResearchGoal(w, n.tag, 'physics'), true);
    const cash = n.resources.money;
    tick(w, n, 30);
    assert.ok(researchState(n).knowledge.physics >= 1);
    assert.ok(n.resources.money < cash);
    assert.ok(validateResearch(n));
    assert.equal(queueResearchGoal(w, n.tag, 'physics'), true);
    n.resources.money = 0;
    tick(w, n, 4);
    const p = researchState(n).projects.find((item) => item.kind === 'science');
    assert.equal(p?.progress, 0);
});
test('aircraft theory survives missing aluminum; prototype stalls then resumes', () => {
    const { w, n } = fixture();
    setResearchPolicy(w, n.tag, { automation: false });
    n.resources.aluminum = 0;
    assert.equal(queueResearchGoal(w, n.tag, 'air'), true);
    tick(w, n, 100);
    const p = researchState(n).projects.find(
        (item) => item.kind === 'technology' && item.technology === 'air',
    );
    assert.equal(p?.phase, 'prototype');
    assert.equal(p?.progress, 0);
    assert.ok(researchState(n).knowledge.engineering > 0);
    assert.equal(n.tech.air, 2);
    n.resources.aluminum = 10000;
    tick(w, n, 150);
    assert.equal(n.tech.air, 3);
    assert.ok(n.resources.aluminum < 10000);
});
test('private-led policy initiates work autonomously within the shared budget', () => {
    const { w, n } = fixture();
    setResearchPolicy(w, n.tag, { publicShare: 0, automation: true });
    tick(w, n, 1);
    assert.ok(researchState(n).projects.length > 0);
    assert.equal(researchState(n).publicWork, 0);
    assert.ok(researchState(n).privateWork > 0);
    tick(w, n, 365);
    assert.ok(n.tech.air > 2 || n.tech.industry > 1 || Object.keys(n.tech).length > 3);
    assert.ok(validateResearch(n));
});
test('commissioned substitution needs technology, phases and explicit adoption', () => {
    const { w, n } = fixture();
    const options = { ...DEFAULT_DESIGN, substitution: 'mixed_airframe' as const };
    assert.equal(previewDesign(n, aircraft.id, options), null);
    n.tech.mixed_airframe = 1;
    const preview = previewDesign(n, aircraft.id, options);
    assert.ok(preview);
    assert.ok((preview.model.recipe.aluminum ?? 0) < (aircraft.recipe.aluminum ?? 0));
    assert.ok(preview.model.work > aircraft.work);
    assert.equal(
        previewDesign(n, aircraft.id, {
            ...options,
            firepower: 1,
            protection: 1,
            mobility: 1,
            reliability: 1,
            range: 1,
        }),
        null,
    );
    const id = commissionDesign(w, n.tag, aircraft.id, options);
    assert.notEqual(id, null);
    const modelId = n.tag + '-design-' + id;
    assert.equal(industry(n).models[modelId], undefined);
    assert.equal(adoptResearchOffer(w, n.tag, modelId, true), false);
    tick(w, n, 365);
    assert.ok(researchState(n).offers.some((o) => o.model.id === modelId));
    assert.equal(adoptResearchOffer(w, n.tag, modelId, true), true);
    assert.ok(industry(n).models[modelId]);
    assert.equal(adoptResearchOffer(w, n.tag, modelId, true), false);
});
test('licensing and procurement are paid, bilateral, and conserve gear', () => {
    const { w, n, seller } = fixture();
    const buyerCash = n.resources.money,
        sellerCash = seller.resources.money;
    assert.equal(licenseResearchModel(w, n.tag, seller.tag, aircraft.id), true);
    assert.equal(licenseResearchModel(w, n.tag, seller.tag, aircraft.id), false);
    assert.ok(n.resources.money < buyerCash);
    assert.equal(n.resources.money + seller.resources.money, buyerCash + sellerCash);
    industry(seller).inventory[aircraft.id] = 3;
    assert.equal(procureResearchEquipment(w, n.tag, seller.tag, aircraft.id, 4), false);
    assert.equal(procureResearchEquipment(w, n.tag, seller.tag, aircraft.id, 2), true);
    assert.equal(industry(seller).inventory[aircraft.id], 1);
    assert.equal(industry(n).inventory[aircraft.id], 2);
    w.wars.push('AAA:BBB');
    assert.equal(procureResearchEquipment(w, n.tag, seller.tag, aircraft.id, 1), false);
});
test('research survives JSON serialization; invalid numeric values rejected', () => {
    const { w, n } = fixture();
    queueResearchGoal(w, n.tag, 'physics');
    tick(w, n);
    const copy: World = JSON.parse(JSON.stringify(w));
    assert.ok(validateResearch(copy.nations.AAA));
    tick(w, n);
    tick(copy, copy.nations.AAA);
    assert.deepEqual(researchState(n), researchState(copy.nations.AAA));
    researchState(copy.nations.AAA).publicShare = Infinity;
    assert.equal(validateResearch(copy.nations.AAA), false);
});

test('0%, 50%, 100% share complete identical research and designs with identical cost', () => {
    const results = [0, 50, 100].map((publicShare) => {
        const { w, n } = fixture();
        const s = researchState(n);
        assert.ok(setResearchPolicy(w, n.tag, { publicShare, investment: 'high' }));
        assert.ok(queueResearchGoal(w, n.tag, 'physics'));
        assert.ok(queueResearchGoal(w, n.tag, 'air'));
        assert.ok(queueResearchGoal(w, n.tag, 'air_doctrine'));
        assert.ok(
            commissionDesign(w, n.tag, aircraft.id, { ...DEFAULT_DESIGN, reliability: 0.25 }),
        );
        tick(w, n);
        assert.ok(s.publicWork + s.privateWork > 0);
        assert.ok(
            Math.abs(s.publicWork - ((s.publicWork + s.privateWork) * publicShare) / 100) < 1e-8,
        );
        assert.ok(s.publicWork + s.privateWork <= s.capacity + 1e-8);
        assert.ok(s.spent <= s.budget + 1e-8);
        tick(w, n, 365);
        assert.ok(s.knowledge.physics >= 1);
        assert.equal(n.tech.air, 3);
        assert.equal(n.tech.air_doctrine, 1);
        assert.ok(s.offers.some((o) => o.base === aircraft.id));
        assert.ok(validateResearch(n));
        return { knowledge: s.knowledge, tech: n.tech, offers: s.offers, resources: n.resources };
    });
    assert.deepEqual(results[0], results[1]);
    assert.deepEqual(results[1], results[2]);
});

test('policy changes preserve work, goals share prerequisites, and project commands validate', () => {
    const { w, n } = fixture();
    const s = researchState(n);
    n.tech.infantry = 0;
    assert.ok(queueResearchGoal(w, n.tag, 'artillery'));
    assert.ok(queueResearchGoal(w, n.tag, 'anti_tank'));
    assert.equal(queueResearchGoal(w, n.tag, 'artillery'), false);
    assert.equal(
        s.projects.filter((p) => p.kind === 'technology' && p.technology === 'infantry').length,
        1,
    );
    assert.ok(setResearchPolicy(w, n.tag, { publicShare: 100, investment: 'high' }));
    assert.ok(setResearchPriority(w, n.tag, 'land', 'high'));
    const p = s.projects[0];
    tick(w, n);
    const progress = p.progress,
        phase = p.phase,
        cash = n.resources.money;
    assert.ok(progress > 0);
    assert.ok(setResearchPolicy(w, n.tag, { publicShare: 0 }));
    assert.equal(p.progress, progress);
    assert.equal(p.phase, phase);
    assert.equal(n.resources.money, cash);
    tick(w, n);
    assert.equal(s.publicWork, 0);
    assert.ok(s.privateWork > 0);
    assert.ok(p.progress > progress);
    assert.equal(setResearchPolicy(w, n.tag, { publicShare: 101, automation: true }), false);
    assert.equal(s.automation, false);
    assert.equal(setResearchPolicy(w, n.tag, { publicShare: 2.5 }), false);
    assert.equal(configureResearchProject(w, n.tag, p.id, NaN, false), false);
    assert.ok(configureResearchProject(w, n.tag, p.id, 3, true));
    const paused = p.progress;
    tick(w, n);
    assert.equal(p.progress, paused);
    assert.ok(configureResearchProject(w, n.tag, p.id, 3, false));
    tick(w, n, 365);
    assert.equal(n.tech.infantry, 1);
    assert.equal(n.tech.artillery, 1);
    assert.equal(n.tech.anti_tank, 1);
    assert.equal(s.goals.length, 0);
    assert.ok(queueResearchGoal(w, n.tag, 'physics'));
    assert.ok(cancelResearchProject(w, n.tag, s.projects[0].id));
    assert.equal(s.goals.length, 0);
    assert.ok(validateResearch(n));
});

test('blocked physical research does not take useful work from feasible projects', () => {
    const { w, n } = fixture();
    const s = researchState(n);
    assert.ok(queueResearchGoal(w, n.tag, 'air'));
    assert.ok(queueResearchGoal(w, n.tag, 'physics'));
    const air = s.projects.find((p) => p.kind === 'technology')!;
    const science = s.projects.find((p) => p.kind === 'science')!;
    air.phase = 'prototype';
    n.resources.aluminum = 0;
    n.resources.money = 0;
    tick(w, n);
    assert.equal(air.progress, 0);
    assert.equal(science.progress, 0);
    assert.equal(s.spent, 0);
    n.resources.money = 0.1;
    tick(w, n);
    assert.equal(air.progress, 0);
    assert.ok(science.progress > 0);
    assert.ok(s.spent <= 0.1);
    assert.ok(n.resources.money >= 0);
    assert.ok(validateResearch(n));
});

test('experience comes from paid tests, completed production/repair and observed equipment movement, then decays', () => {
    const { w, n } = fixture();
    setResearchPolicy(w, n.tag, { automation: false });
    const s = researchState(n),
        i = industry(n);
    const org = s.organizations.find((o) => o.id === 'aircraft')!;
    const u = {
        id: 1,
        name: 'Test wing',
        tag: n.tag,
        province: 1,
        kind: 'air' as const,
        brigades: ['fighter'],
        strength: 100,
        organization: 100,
        supply: 100,
        fuel: 100,
        order: [],
        progress: 0,
        parent: null,
        experience: 0,
        equipment: { [aircraft.id]: 4 },
    };
    w.units.push(u);
    tick(w, n);
    assert.equal(org.experience!.operational, 0);
    assert.equal(org.experience!.repair, 0);
    u.province = 2;
    i.recovered[aircraft.id] = 2;
    i.losses[aircraft.id] = 1;
    i.lines.push({
        id: 999,
        model: aircraft.id,
        capacity: 1,
        priority: 1,
        efficiency: 1,
        experience: 0,
        retool: 0,
        carry: 0,
        produced: 3,
        target: null,
        goal: 'continuous',
        paused: false,
        locked: false,
        output: 3,
        bottleneck: '',
    });
    assert.equal(queueResearchGoal(w, n.tag, 'air'), true);
    const p = s.projects[0];
    p.phase = 'prototype';
    const aluminum = n.resources.aluminum;
    tick(w, n);
    assert.ok(n.resources.aluminum < aluminum);
    for (const key of ['production', 'testing', 'repair', 'field', 'operational'] as const)
        assert.ok(org.experience![key] > 0, key);
    const prior = { ...org.experience! };
    i.lines[i.lines.length - 1].output = 0;
    n.resources.aluminum = 0;
    tick(w, n);
    for (const key of ['production', 'testing', 'repair', 'field', 'operational'] as const)
        assert.ok(org.experience![key] < prior[key], key);
    assert.ok(org.practical <= 20);
    assert.ok(validateResearch(n));
    const legacy = JSON.parse(JSON.stringify(n)) as Nation;
    const old = legacy.researchSystem! as Partial<ReturnType<typeof researchState>>;
    delete old.publicShare;
    delete old.priorities;
    delete old.activity;
    delete old.recoveredBaseline;
    delete old.fieldBaseline;
    for (const o of old.organizations!) delete o.experience;
    assert.equal(validateResearch(legacy), false);
});

test('model goals expand prerequisites and preserve distinct fundamental medicine and field medicine', () => {
    const { w, n } = fixture();
    const s = researchState(n);
    n.tech.air = 0;
    n.tech.agriculture = 0;
    assert.ok(queueResearchGoal(w, n.tag, aircraft.id));
    assert.deepEqual(researchGoalPath(n, aircraft.id), ['air', aircraft.id]);
    assert.ok(queueResearchGoal(w, n.tag, 'air_doctrine'));
    assert.ok(queueResearchGoal(w, n.tag, 'medicine'));
    assert.ok(queueResearchGoal(w, n.tag, 'science:medicine'));
    assert.equal(
        s.projects.filter((p) => p.kind === 'technology' && p.technology === 'air').length,
        1,
    );
    assert.equal(s.projects.filter((p) => p.kind === 'design').length, 0);
    assert.ok(setResearchPolicy(w, n.tag, { investment: 'high' }));
    tick(w, n, 365);
    assert.equal(n.tech.air, 1);
    assert.equal(n.tech.air_doctrine, 1);
    assert.equal(n.tech.agriculture, 1);
    assert.equal(n.tech.medicine, 1);
    assert.ok(s.knowledge.medicine >= 1);
    assert.ok(s.offers.some((o) => o.base === aircraft.id));
    assert.equal(s.goals.length, 0);
    assert.ok(validateResearch(n));
});

test('accept adoption obeys fee cap, benefit and actual funds, without switching production', () => {
    const { w, n } = fixture();
    const s = researchState(n);
    assert.ok(setResearchPolicy(w, n.tag, { adoption: 'accept', adoptionCostCap: 0 }));
    const projectId = commissionDesign(
        w,
        n.tag,
        aircraft.id,
        { ...DEFAULT_DESIGN, reliability: 0.25 },
        false,
    );
    assert.notEqual(projectId, null);
    const modelId = n.tag + '-design-' + projectId;
    tick(w, n, 365);
    const offer = s.offers.find((o) => o.model.id === modelId)!;
    assert.equal(offer.status, 'pending');
    assert.ok(offer.fee > 0);
    const lineModels = industry(n).lines.map((l) => l.model);
    n.resources.money = 0;
    assert.ok(setResearchPolicy(w, n.tag, { adoptionCostCap: 10 }));
    assert.equal(adoptResearchOffer(w, n.tag, modelId, true), false);
    tick(w, n);
    assert.equal(offer.status, 'pending');
    n.resources.money = 100;
    tick(w, n);
    assert.equal(offer.status, 'adopted');
    assert.equal(n.resources.money, 100 - offer.fee);
    assert.deepEqual(
        industry(n).lines.map((l) => l.model),
        lineModels,
    );
    assert.ok(validateResearch(n));
});

test('automation respects cancellation, explicit requeue, and zero skilled staff', () => {
    const { w, n } = fixture();
    const s = researchState(n);
    assert.ok(setResearchPolicy(w, n.tag, { automation: true }));
    assert.ok(queueResearchGoal(w, n.tag, 'physics'));
    const science = s.projects.find((p) => p.kind === 'science' && p.discipline === 'physics')!;
    assert.ok(cancelResearchProject(w, n.tag, science.id));
    tick(w, n, 30);
    assert.ok(!s.projects.some((p) => p.kind === 'science' && p.discipline === 'physics'));
    assert.ok(queueResearchGoal(w, n.tag, 'physics'));
    assert.ok(s.projects.some((p) => p.kind === 'science' && p.discipline === 'physics'));
    assert.ok(validateResearch(n));
    const minor = fixture();
    industry(minor.n).skilled = 0;
    assert.ok(setResearchPolicy(minor.w, minor.n.tag, { automation: true, investment: 'high' }));
    tick(minor.w, minor.n, 20);
    assert.equal(researchState(minor.n).capacity, 0);
    assert.equal(researchState(minor.n).spent, 0);
    assert.equal(researchState(minor.n).projects.length, 0);
});

test('cash starvation divides available funds between feasible projects', () => {
    const { w, n } = fixture();
    const s = researchState(n);
    assert.ok(queueResearchGoal(w, n.tag, 'physics'));
    assert.ok(queueResearchGoal(w, n.tag, 'chemistry'));
    n.resources.money = 0.12;
    tick(w, n);
    assert.ok(s.projects.every((p) => p.lastWork > 0));
    assert.ok(Math.abs(s.spent - 0.12) < 1e-8);
    assert.ok(Math.abs(n.resources.money) < 1e-8);
    assert.ok(validateResearch(n));
    Object.assign(s, { extra: true });
    assert.equal(validateResearch(n), false);
});
