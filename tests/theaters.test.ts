import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newWorld } from '../src/game';
import {
  addObjective,
  configureTheater,
  dailyTheaters,
  removeObjective,
  ensureTheaters,
} from '../src/theaters';
import { declareWar } from '../src/diplomacy';
import type { Province } from '../src/types';
const p = (id: number, tag: string, neighbors: number[]): Province => ({
  id,
  name: 'P' + id,
  owner: tag,
  controller: tag,
  terrain: 'plains',
  x: id,
  y: 0,
  neighbors,
  ic: 10,
  vp: 5,
  infrastructure: 100,
  port: 0,
  airbase: 0,
  fort: 0,
  resources: {},
  supply: 100,
});
const fixture = () =>
  newWorld(
    {
      provinces: [p(0, 'GER', [1]), p(1, 'GER', [0, 2]), p(2, 'POL', [1])],
      names: { GER: 'Germany', POL: 'Poland' },
      capitals: { GER: 0, POL: 2 },
    },
    'GER',
  );
test('theater orders only supplied subordinates and respects stance, hostilities and objectives', () => {
  const w = fixture(),
    hq = w.units.find((u) => u.kind === 'hq' && u.tag === 'GER')!,
    u = w.units.find((u) => u.kind === 'land' && u.tag === 'GER' && u.province === 0)!;
  assert.equal(configureTheater(w, 'POL', hq.id, 'attack', true), false);
  assert.ok(configureTheater(w, 'GER', hq.id, 'attack', true));
  assert.ok(addObjective(w, 'GER', hq.id, 2));
  assert.equal(addObjective(w, 'GER', hq.id, 2), false);
  dailyTheaters(w);
  assert.deepEqual(u.order, []);
  assert.ok(declareWar(w, 'GER', 'POL'));
  dailyTheaters(w);
  assert.deepEqual(u.order, [1, 2]);
  u.order = [];
  u.supply = 10;
  dailyTheaters(w);
  assert.deepEqual(u.order, []);
  assert.ok(removeObjective(w, 'GER', hq.id, 2));
  assert.equal(ensureTheaters(w).commands[hq.id].objectives.length, 0);
});
test('prepare stance approaches friendly frontier; disabled command does not move', () => {
  const w = fixture(),
    hq = w.units.find((u) => u.kind === 'hq' && u.tag === 'GER')!,
    u = w.units.find((u) => u.kind === 'land' && u.tag === 'GER' && u.province === 0)!;
  declareWar(w, 'GER', 'POL');
  addObjective(w, 'GER', hq.id, 2);
  configureTheater(w, 'GER', hq.id, 'prepare', false);
  dailyTheaters(w);
  assert.deepEqual(u.order, []);
  configureTheater(w, 'GER', hq.id, 'prepare', true);
  dailyTheaters(w);
  assert.deepEqual(u.order, [1]);
});
