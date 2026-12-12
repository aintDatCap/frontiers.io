import type { World, Province, Unit, Nation } from './types';
import type { MapData } from './game';
const obj = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): x is number =>
  typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const int = (x: unknown, min = 0): x is number => num(x, min) && Number.isSafeInteger(x);
const str = (x: unknown, max = 500): x is string => typeof x === 'string' && x.length <= max;
const numericRecord = (x: unknown, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  obj(x) && Object.values(x).every((v) => num(v, min, max));
const strings = (x: unknown, max = 500) => Array.isArray(x) && x.every((v) => str(v, max));
const terrain = new Set([
  'plains',
  'forest',
  'mountain',
  'urban',
  'desert',
  'jungle',
  'marsh',
  'sea',
]);
const resourceKeys = ['energy', 'metal', 'rares', 'oil', 'fuel', 'supplies', 'money', 'manpower'];
const budgetKeys = ['consumer', 'supply', 'production', 'reinforcement', 'upgrade'];
const leadershipKeys = ['research', 'officers', 'diplomacy', 'espionage'];
const fail = (s: string): never => {
  throw new Error('Invalid save: ' + s);
};
export function mapIdentity(data: Pick<MapData, 'provinces'>): string {
  let h = 2166136261;
  const add = (x: number) => {
    h = Math.imul(h ^ x, 16777619) >>> 0;
  };
  for (const p of [...data.provinces].sort((a, b) => a.id - b.id)) {
    add(p.id);
    add(Math.round(p.x * 1000));
    add(Math.round(p.y * 1000));
    for (const n of [...p.neighbors].sort((a, b) => a - b)) add(n);
    add(-1);
  }
  return data.provinces.length + '-' + h.toString(16);
}
export function checkWorld(x: unknown): World {
  if (
    !obj(x) ||
    !int(x.hour) ||
    !int(x.seed) ||
    !int(x.nextUnitId, 1) ||
    !str(x.player, 12) ||
    !str(x.scenario, 64) ||
    !obj(x.nations) ||
    !Array.isArray(x.provinces) ||
    !Array.isArray(x.units) ||
    !strings(x.wars, 32) ||
    !strings(x.log, 2000)
  )
    return fail('missing or malformed world fields');
  const w = x as unknown as World;
  if (
    w.provinces.length < 1 ||
    w.provinces.length > 200000 ||
    w.units.length > 200000 ||
    Object.keys(w.nations).length > 1000
  )
    return fail('world limits exceeded');
  if (!Object.hasOwn(w.nations, w.player)) return fail('unknown player nation');
  const ids = new Set<number>(),
    tags = new Set(Object.keys(w.nations)),
    units = new Set<number>();
  for (const [tag, n] of Object.entries(w.nations)) {
    if (
      !/^[A-Z0-9]{2,12}$/.test(tag) ||
      !obj(n) ||
      n.tag !== tag ||
      !str(n.name) ||
      !num(n.color, 0, 0xffffff) ||
      !int(n.capital) ||
      !str(n.faction) ||
      !numericRecord(n.resources) ||
      !resourceKeys.every((k) => Object.hasOwn(n.resources, k)) ||
      !num(n.ic) ||
      !num(n.leadership) ||
      !num(n.unity, 0, 100) ||
      !num(n.dissent, 0, 100) ||
      !num(n.neutrality, 0, 100) ||
      !num(n.officers) ||
      !numericRecord(n.tech) ||
      !numericRecord(n.relations, -100, 100) ||
      !numericRecord(n.spies, 0, 100) ||
      !obj(n.laws) ||
      !Object.values(n.laws).every((v) => str(v)) ||
      !numericRecord(n.budget, 0, 100) ||
      !budgetKeys.every((k) => Object.hasOwn(n.budget, k)) ||
      !numericRecord(n.leadershipBudget, 0, 100) ||
      !leadershipKeys.every((k) => Object.hasOwn(n.leadershipBudget, k)) ||
      typeof n.ai !== 'boolean' ||
      !Array.isArray(n.research) ||
      !Array.isArray(n.production)
    )
      return fail('nation ' + tag);
    for (const j of n.research)
      if (!obj(j) || !str(j.id) || !num(j.progress)) return fail('research job');
    for (const j of n.production)
      if (
        !obj(j) ||
        !int(j.id) ||
        !str(j.item) ||
        !num(j.progress) ||
        !num(j.cost, 0.00001) ||
        !num(j.days, 0.00001) ||
        !int(j.province)
      )
        return fail('production job');
  }
  for (const p of w.provinces) {
    if (
      !obj(p) ||
      !int(p.id) ||
      ids.has(p.id) ||
      !str(p.name) ||
      !str(p.owner, 12) ||
      !str(p.controller, 12) ||
      !terrain.has(p.terrain) ||
      !num(p.x, -180, 180) ||
      !num(p.y, -90, 90) ||
      !Array.isArray(p.neighbors) ||
      !p.neighbors.every((v) => int(v)) ||
      !num(p.ic) ||
      !num(p.vp) ||
      !num(p.infrastructure, 0, 100) ||
      !num(p.port) ||
      !num(p.airbase) ||
      !num(p.fort) ||
      !numericRecord(p.resources) ||
      !num(p.supply, 0, 100)
    )
      return fail('province ' + String(p?.id));
    ids.add(p.id);
  }
  for (const p of w.provinces)
    if (p.neighbors.some((n) => !ids.has(n) || n === p.id)) return fail('invalid adjacency');
  for (const n of Object.values(w.nations))
    if (!ids.has(n.capital) || n.production.some((j) => !ids.has(j.province)))
      return fail('invalid capital or build site');
  for (const u of w.units) {
    if (
      !obj(u) ||
      !int(u.id, 1) ||
      units.has(u.id) ||
      !str(u.name) ||
      !tags.has(u.tag) ||
      !ids.has(u.province) ||
      !['land', 'air', 'naval', 'hq'].includes(u.kind) ||
      !strings(u.brigades) ||
      !num(u.strength, 0, 100) ||
      !num(u.organization, 0, 100) ||
      !num(u.supply, 0, 100) ||
      !num(u.fuel, 0, 100) ||
      !Array.isArray(u.order) ||
      !u.order.every((id) => ids.has(id)) ||
      !num(u.progress, 0, 1000) ||
      !(u.parent === null || int(u.parent, 1)) ||
      !num(u.experience, 0, 100)
    )
      return fail('formation ' + String(u?.id));
    units.add(u.id);
  }
  for (const k of w.wars) {
    const [a, b, ...rest] = k.split(':');
    if (rest.length || a >= b || !tags.has(a) || !tags.has(b)) return fail('war key');
  }
  if (new Set(w.wars).size !== w.wars.length) return fail('duplicate war');
  if (w.units.some((u) => u.id >= w.nextUnitId)) return fail('formation counter');
  return w;
}
export function checkMap(w: World, data: MapData) {
  const actual = mapIdentity(data);
  if (mapIdentity(w) !== actual)
    throw new Error('Save belongs to a different map version. Load the matching map.');
}
