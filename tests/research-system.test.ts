import assert from 'node:assert/strict';
import test from 'node:test';
import { industry, initializeIndustry } from '../src/industrial-core';
import type { EquipmentModel } from '../src/industry-types';
import {
  cancelResearchProject,
  setPublicInstituteFunding,
  startStateProgram,
  adoptResearchOffer,
  commissionDesign,
  dailyResearch,
  DEFAULT_DESIGN,
  initializeResearch,
  licenseResearchModel,
  previewDesign,
  procureResearchEquipment,
  queueScientificProject,
  researchState,
  setResearchFunding,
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
    ic: 20,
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
    research: [],
    production: [],
    laws: {},
    relations: {},
    spies: {},
    budget: { consumer: 1, supply: 1, production: 1, reinforcement: 1, upgrade: 1 },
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
      ic: 0,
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
  for (const country of [n, seller]) {
    country.resources = nation(country.tag).resources;
    const i = industry(country);
    i.skilled = 1e6;
    i.effective.aircraft = 100;
    i.effective.civilian = 100;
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
  setResearchFunding(w, n.tag, 'industrial', 0);
  assert.equal(queueScientificProject(w, n.tag, 'physics'), true);
  const cash = n.resources.money;
  tick(w, n, 30);
  assert.ok(researchState(n).knowledge.physics >= 1);
  assert.ok(n.resources.money < cash);
  assert.ok(validateResearch(n));
  assert.equal(queueScientificProject(w, n.tag, 'physics'), true);
  n.resources.money = 0;
  tick(w, n, 4);
  const p = researchState(n).projects.find((item) => item.kind === 'science');
  assert.equal(p?.progress, 0);
});
test('aircraft theory survives missing aluminum; prototype stalls then resumes', () => {
  const { w, n } = fixture();
  setResearchFunding(w, n.tag, 'industrial', 0);
  n.resources.aluminum = 0;
  assert.equal(queueScientificProject(w, n.tag, 'air'), true);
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
test('industrial channel initiates work autonomously, constrained by shared funding', () => {
  const { w, n } = fixture();
  setResearchFunding(w, n.tag, 'public', 0);
  tick(w, n, 1);
  assert.ok(researchState(n).projects.some((p) => p.channel === 'industrial'));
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
  queueScientificProject(w, n.tag, 'physics');
  tick(w, n);
  const copy: World = JSON.parse(JSON.stringify(w));
  assert.ok(validateResearch(copy.nations.AAA));
  tick(w, n);
  tick(copy, copy.nations.AAA);
  assert.deepEqual(researchState(n), researchState(copy.nations.AAA));
  researchState(copy.nations.AAA).publicFunding = Infinity;
  assert.equal(validateResearch(copy.nations.AAA), false);
});

test('public institutes allocate existing research capacity; state programs persist and respect funding', () => {
  const { w, n } = fixture();
  setResearchFunding(w, n.tag, 'industrial', 0);
  const s = researchState(n);
  assert.equal(s.publicInstitutes.length, 3);
  assert.ok(s.publicInstitutes.some((i) => i.kind === 'university'));
  assert.ok(s.publicInstitutes.some((i) => i.kind === 'scientific_institute'));
  assert.equal(startStateProgram(w, n.tag, 'air', ['science', 'science']), null);
  const id = startStateProgram(w, n.tag, 'air', ['science', 'aircraft']);
  assert.ok(id);
  assert.equal(startStateProgram(w, n.tag, 'air', ['science', 'aircraft']), null);
  assert.equal(s.projects.length, 1);
  assert.equal(s.projects[0].publicInstitute, 'science');
  assert.equal(setPublicInstituteFunding(w, n.tag, 'science', 0), true);
  const cash = n.resources.money;
  tick(w, n);
  assert.equal(s.projects[0].progress, 0);
  assert.equal(n.resources.money, cash);
  assert.equal(setPublicInstituteFunding(w, n.tag, 'science', 1), true);
  tick(w, n);
  assert.ok(s.projects[0].progress > 0);
  assert.ok(n.resources.money < cash);
  assert.ok(s.projects.reduce((sum, p) => sum + p.lastWork, 0) <= s.capacity * 0.55);
  const copy = JSON.parse(JSON.stringify(n)) as Nation;
  assert.ok(validateResearch(copy));
  assert.deepEqual(researchState(copy).programs, s.programs);
  assert.equal(cancelResearchProject(w, n.tag, id), true);
  assert.equal(s.programs[0].status, 'cancelled');
  assert.ok(validateResearch(n));
});

test('experience comes from paid tests, completed production/repair and observed equipment movement, then decays', () => {
  const { w, n } = fixture();
  setResearchFunding(w, n.tag, 'industrial', 0);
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
    stockTarget: null,
    paused: false,
    locked: false,
    output: 3,
    bottleneck: '',
  });
  assert.equal(queueScientificProject(w, n.tag, 'air'), true);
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
  delete old.publicInstitutes;
  delete old.programs;
  delete old.activity;
  delete old.recoveredBaseline;
  delete old.fieldBaseline;
  for (const o of old.organizations!) delete o.experience;
  for (const p of old.projects!) delete p.publicInstitute;
  assert.ok(validateResearch(legacy));
  assert.equal(researchState(legacy).publicInstitutes.length, 3);
  assert.equal(researchState(legacy).recoveredBaseline[aircraft.id], 2);
});
