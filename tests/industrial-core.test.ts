import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, save, load, tick } from '../src/game';
import { dailyEconomy } from '../src/economy';
import {
  industry,
  beginIndustryDay,
  runEnergyAndFuel,
  allocateWork,
  finishIndustryDay,
  INPUTS,
  reserveDays,
} from '../src/industrial-core';
import {
  queueIndustryProject,
  runIndustryProjects,
  cancelIndustryProject,
} from '../src/industrial-projects';
import { queueRecycle, runEquipmentOrders, queueLine } from '../src/equipment';
import { SECTORS, MATERIALS } from '../src/industry-types';
import type { Province } from '../src/types';
const p = (id: number, tag: string): Province => ({
  id,
  name: tag + id,
  owner: tag,
  controller: tag,
  terrain: 'plains',
  x: id,
  y: 0,
  neighbors: id === 0 ? [1] : [0],
  ic: 100,
  vp: 4,
  infrastructure: 100,
  port: 3,
  airbase: 2,
  fort: 0,
  supply: 100,
  resources: { energy: 30, metal: 10, rares: 4, oil: 2 },
});
function fixture() {
  return newWorld(
    {
      provinces: [p(0, 'GER'), p(1, 'POL')],
      capitals: { GER: 0, POL: 1 },
      names: { GER: 'Germany', POL: 'Poland' },
    },
    'GER',
  );
}
test('real retool has downtime, site compatibility, physical capture and paid work', () => {
  const w = fixture(),
    n = w.nations.GER,
    s = industry(n),
    site = w.provinces[0].industry!,
    ps = new Map(w.provinces.map((p) => [p.id, p]));
  beginIndustryDay(w);
  const before = s.effective.vehicle;
  assert.equal(
    queueIndustryProject(w, 'GER', {
      kind: 'retool',
      province: 0,
      from: 'vehicle',
      sector: 'aircraft',
      amount: 1,
    }),
    false,
  );
  assert.ok(
    queueIndustryProject(w, 'GER', {
      kind: 'retool',
      province: 0,
      from: 'vehicle',
      sector: 'armament',
      amount: 1,
    }),
  );
  w.hour += 24;
  beginIndustryDay(w);
  assert.ok(s.effective.vehicle < before);
  const j = s.projects[0],
    money = n.resources.money;
  n.resources.energy = 100;
  runIndustryProjects(w, n, ps);
  assert.ok(j.progress > 0);
  assert.ok(n.resources.money < money);
  assert.ok(cancelIndustryProject(w, 'GER', j.id));
  assert.equal(site.installed.vehicle, 13);
  assert.ok(
    queueIndustryProject(w, 'GER', {
      kind: 'retool',
      province: 0,
      from: 'vehicle',
      sector: 'armament',
      amount: 1,
    }),
  );
  const j2 = s.projects[0];
  j2.progress = j2.work - 0.001;
  runIndustryProjects(w, n, ps);
  assert.equal(site.installed.vehicle, 12);
  assert.equal(site.installed.armament, 26);
  w.provinces[0].ic *= 0.5;
  w.provinces[0].controller = 'POL';
  w.hour += 24;
  beginIndustryDay(w);
  assert.equal(s.installed.vehicle, 0);
  assert.ok(site.damage > 0.49);
  assert.ok(industry(w.nations.POL).installed.vehicle > 13);
});
test('energy flow and synthetic inputs, no free extraction, bounded stocks and same-day guard', () => {
  const w = fixture(),
    n = w.nations.GER,
    s = industry(n);
  for (const k of MATERIALS) n.resources[k] = 0;
  const site = w.provinces[0].industry!;
  for (const k of MATERIALS) site.deposits[k].developed = 0;
  const powers = beginIndustryDay(w);
  n.tech.synthetic_fuel = 1;
  n.tech.synthetic_rubber = 1;
  powers.get('GER')!.syntheticFuel = 10;
  powers.get('GER')!.syntheticRubber = 10;
  runEnergyAndFuel(n, powers.get('GER')!, 100);
  assert.equal(n.resources.fuel, s.flows.fuel.opening);
  assert.equal(n.resources.energy, 0);
  assert.equal(allocateWork(n, 'vehicle', 1, { energy: 1, metal: 1 }, 'test'), 0);
  finishIndustryDay(n);
  assert.equal(reserveDays(n, 'energy'), null);
  w.hour += 24;
  dailyEconomy(w);
  const saved = save(w);
  dailyEconomy(w);
  assert.equal(save(w), saved);
  for (const k of INPUTS) assert.ok(Number.isFinite(n.resources[k]));
});
test('queued recycling executes only inside real work day and hull lines are rejected', () => {
  const w = fixture(),
    n = w.nations.GER,
    s = industry(n);
  s.damaged.rifle_1936 = 2;
  assert.ok(queueRecycle(n, 'rifle_1936', 2));
  assert.equal(queueRecycle(n, 'rifle_1936', 1), false);
  assert.equal(s.damaged.rifle_1936, 2);
  assert.equal(n.resources.energy, 0);
  assert.equal(queueLine(w, 'GER', 'destroyer_1936', 1), false);
  n.resources.energy = 10;
  runEquipmentOrders(w, n);
  assert.equal(s.damaged.rifle_1936 ?? 0, 0);
  assert.equal(s.maintenance.length, 0);
});

test('genuine pre-industry saves migrate both versions and continue deterministically', () => {
  for (const version of [1, 2]) {
    const legacy = JSON.parse(save(fixture()));
    legacy.version = version;
    for (const n of Object.values(legacy.world.nations) as any[]) {
      delete n.industry;
      delete n.researchSystem;
      n.resources.energy = 200;
      n.resources.rares = 100;
      for (const key of ['coal', 'aluminum', 'copper', 'rubber']) delete n.resources[key];
      for (const j of n.production) delete j.equipment;
      if (version === 1) delete n.manpower;
    }
    for (const p of legacy.world.provinces) {
      delete p.industry;
      if (version === 1) {
        delete p.population;
        delete p.coreTag;
      }
    }
    for (const u of legacy.world.units) delete u.equipment;
    delete legacy.world.strategy.convoyFleetInitialized;
    const w = load(JSON.stringify(legacy)),
      n = w.nations.GER;
    assert.equal(n.resources.energy, 0);
    assert.equal(n.resources.coal, 100);
    assert.equal(n.resources.aluminum, 25);
    assert.equal(n.resources.rares, 35);
    assert.ok(n.industry && n.researchSystem);
    const duplicate = load(save(w));
    tick(w, 48);
    tick(duplicate, 48);
    assert.equal(save(w), save(duplicate));
    const bad = JSON.parse(save(w));
    bad.world.nations.GER.industry.models.rifle_1936.recipe = {};
    assert.throws(() => load(JSON.stringify(bad)), /Invalid save/);
  }
});
