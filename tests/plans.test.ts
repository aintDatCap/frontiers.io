import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld } from '../src/game.ts';
import { type Province, type Unit, warKey } from '../src/types.ts';
import { setSpyMission } from '../src/strategy.ts';
import {
  ensurePlans,
  createPlan,
  addPlanArrow,
  addPlanMarker,
  removePlan,
  removePlanItem,
  setPlanVisible,
  setPlansVisible,
  togglePlanVisibility,
  visibleProvinceIds,
} from '../src/plans.ts';

function province(id: number, owner: string, neighbors: number[]): Province {
  return {
    id,
    owner,
    controller: owner,
    neighbors,
    name: 'P' + id,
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
    supply: 0,
  };
}
function unit(id: number, tag: string, province: number, strength = 100): Unit {
  return {
    id,
    tag,
    province,
    name: 'U' + id,
    kind: 'land',
    brigades: ['infantry'],
    strength,
    organization: 100,
    supply: 100,
    fuel: 100,
    order: [],
    progress: 0,
    parent: null,
    experience: 0,
  };
}
function fixture() {
  const w = newWorld(
    {
      provinces: [
        province(10, 'GER', [20]),
        province(20, 'POL', [10, 30]),
        province(30, 'POL', [20, 40]),
        province(40, 'POL', [30]),
        province(50, 'ITA', [60]),
        province(60, 'POL', [50]),
        province(70, 'POL', []),
        province(80, 'SWE', [90]),
        province(90, 'POL', [80]),
        province(100, 'POL', []),
      ],
      names: { GER: 'Germany', POL: 'Poland', ITA: 'Italy', SWE: 'Sweden' },
      capitals: { GER: 10, POL: 30, ITA: 50, SWE: 80 },
    },
    'GER',
  );
  w.nations.GER.faction = w.nations.ITA.faction = 'axis';
  w.nations.POL.faction = w.nations.SWE.faction = 'neutral';
  w.nations.GER.spies = {};
  w.wars = [warKey('GER', 'POL')];
  w.units = [
    unit(1, 'GER', 10),
    unit(2, 'ITA', 50),
    unit(3, 'POL', 40),
    unit(4, 'POL', 70, 0),
    unit(5, 'SWE', 80),
    unit(6, 'POL', 100),
  ];
  return w;
}

test('planning annotations are optional, serializable and independent of simulation', () => {
  const w = fixture();
  const before = JSON.parse(JSON.stringify(w));
  const state = ensurePlans(w);
  assert.equal(ensurePlans(w), state);
  const a = createPlan(w, '  Northern offensive  ', 0x112233)!;
  const b = createPlan(w, 'Reserve', '#aa00ff')!;
  assert.equal(a.name, 'Northern offensive');
  assert.notEqual(a.id, b.id);
  const arrow = addPlanArrow(w, a.id, 10, 70)!;
  const marker = addPlanMarker(w, a.id, 40, 'Objective')!;
  const custom = addPlanMarker(w, b.id, 20, 'Reserve', '#ff0000')!;
  assert.equal(arrow.color, a.color);
  assert.equal(marker.color, a.color);
  assert.equal(custom.color, '#ff0000');
  assert.equal(marker.text, 'Objective');
  assert.equal(new Set([arrow.id, marker.id, custom.id]).size, 3);
  assert.equal(createPlan(w, '   ', 0), undefined);
  assert.equal(addPlanArrow(w, a.id, 10, 10), undefined);
  assert.equal(addPlanArrow(w, a.id, 10, 999), undefined);
  assert.equal(addPlanMarker(w, 999, 10, 'invalid'), undefined);
  assert.equal(addPlanMarker(w, a.id, 999, 'invalid'), undefined);
  assert.equal(a.items.length, 2);
  assert.ok(togglePlanVisibility(w, a.id));
  assert.equal(a.visible, false);
  assert.ok(setPlanVisible(w, a.id, true));
  setPlansVisible(w, false);
  assert.equal(state.visible, false);
  assert.ok(removePlanItem(w, a.id, arrow.id));
  assert.equal(removePlanItem(w, a.id, arrow.id), false);
  assert.ok(removePlan(w, b.id));
  assert.equal(removePlan(w, b.id), false);
  const c = createPlan(w, 'Third')!;
  assert.ok(c.id > b.id);
  const restored = JSON.parse(JSON.stringify(w)) as typeof w;
  assert.deepEqual(ensurePlans(restored), state);
  assert.ok(addPlanMarker(restored, c.id, 10, 'new')!.id > custom.id);
  const { plans: _plans, ...unchanged } = w;
  assert.deepEqual(JSON.parse(JSON.stringify(unchanged)), before);
});

test('fog reveals friendly formations, adjacent provinces and occupied targets of strong spy networks', () => {
  const w = fixture();
  const sorted = () => [...visibleProvinceIds(w, 'GER')].sort((a, b) => a - b);
  assert.deepEqual(sorted(), [10, 20, 50, 60]);
  w.nations.GER.spies.POL = 4;
  assert.deepEqual(sorted(), [10, 20, 50, 60]);
  assert.ok(setSpyMission(w, 'GER', 'POL', 'military'));
  assert.deepEqual(sorted(), [10, 20, 40, 50, 60, 100]);
  assert.ok(setSpyMission(w, 'GER', 'POL', 'none'));
  w.nations.GER.spies.POL = 5;
  w.nations.GER.spies.SWE = 10;
  const snapshot = JSON.stringify(w);
  assert.deepEqual(sorted(), [10, 20, 40, 50, 60, 100]);
  assert.equal(JSON.stringify(w), snapshot);
  assert.equal(visibleProvinceIds(w, 'MISSING').size, 0);
  w.wars = [];
  assert.deepEqual(sorted(), [10, 20, 50, 60]);
});

test('neutral factions do not share sight and occupation follows controller', () => {
  const w = fixture();
  w.nations.GER.faction = w.nations.ITA.faction = 'neutral';
  w.provinces.find((p) => p.id === 30)!.controller = 'GER';
  assert.deepEqual(
    [...visibleProvinceIds(w, 'GER')].sort((a, b) => a - b),
    [10, 20, 30],
  );
});
