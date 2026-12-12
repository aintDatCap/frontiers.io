import {
  establishment,
  reservePersonnel,
  reinforcePersonnel,
  dailyRecruitment,
  CONSCRIPTION,
  reinforcementPriority,
} from './manpower';
import { governmentModifiers, occupationModifiers } from './government';
import type { World, Nation, Resource, Unit, Province } from './types';

type Tech = {
  id: string;
  name: string;
  days: number;
  cost: number;
  requires?: Record<string, number>;
};
// Original campaign abstractions, not exact historical game formulas.
export const TECHS: Tech[] = [
  { id: 'industry', name: 'Industrial efficiency', days: 90, cost: 1 },
  { id: 'agriculture', name: 'Agriculture', days: 80, cost: 1 },
  { id: 'infantry', name: 'Infantry weapons', days: 100, cost: 1 },
  { id: 'armor', name: 'Armored warfare', days: 120, cost: 1 },
  { id: 'air', name: 'Aircraft technology', days: 120, cost: 1 },
  { id: 'naval', name: 'Naval technology', days: 140, cost: 1 },
  { id: 'supply', name: 'Supply production', days: 90, cost: 1 },
  { id: 'education', name: 'Education', days: 100, cost: 1 },
  {
    id: 'construction',
    name: 'Construction engineering',
    days: 100,
    cost: 1,
    requires: { industry: 1 },
  },
  { id: 'logistics', name: 'Logistics organization', days: 100, cost: 1, requires: { supply: 1 } },
  { id: 'refining', name: 'Fuel refining', days: 110, cost: 1, requires: { industry: 1 } },
  { id: 'artillery', name: 'Artillery development', days: 100, cost: 1, requires: { infantry: 1 } },
  { id: 'mechanization', name: 'Motorized equipment', days: 110, cost: 1, requires: { armor: 1 } },
  {
    id: 'officer_training',
    name: 'Officer training',
    days: 100,
    cost: 1,
    requires: { education: 1 },
  },
  { id: 'anti_tank', name: 'Anti-tank weapons', days: 95, cost: 1, requires: { infantry: 1 } },
  { id: 'land_doctrine', name: 'Land doctrine', days: 120, cost: 1, requires: { infantry: 1 } },
  { id: 'air_doctrine', name: 'Air doctrine', days: 120, cost: 1, requires: { air: 1 } },
  { id: 'naval_doctrine', name: 'Naval doctrine', days: 120, cost: 1, requires: { naval: 1 } },
  { id: 'medicine', name: 'Field medicine', days: 95, cost: 1, requires: { agriculture: 1 } },
];
type Building = 'ic' | 'infrastructure' | 'port' | 'airbase' | 'fort';
type BuildItem = {
  id: string;
  name: string;
  cost: number;
  days: number;
  kind?: Unit['kind'];
  building?: Building;
  manpower?: number;
  brigades?: string[];
};
export const BUILD_ITEMS: BuildItem[] = [
  {
    id: 'infantry',
    name: 'Infantry division',
    cost: 5,
    days: 60,
    kind: 'land',
    brigades: ['infantry', 'infantry', 'infantry'],
  },
  {
    id: 'armor',
    name: 'Armored division',
    cost: 12,
    days: 100,
    kind: 'land',
    brigades: ['armor', 'motorized'],
  },
  {
    id: 'militia',
    name: 'Militia division',
    cost: 3,
    days: 40,
    kind: 'land',
    brigades: ['militia', 'militia'],
  },
  {
    id: 'motorized',
    name: 'Motorized division',
    cost: 8,
    days: 80,
    kind: 'land',
    brigades: ['motorized', 'motorized', 'artillery'],
  },
  {
    id: 'artillery',
    name: 'Artillery-supported division',
    cost: 7,
    days: 75,
    kind: 'land',
    brigades: ['infantry', 'infantry', 'artillery'],
  },
  {
    id: 'mountain',
    name: 'Mountain division',
    cost: 6,
    days: 70,
    kind: 'land',
    brigades: ['mountain', 'mountain', 'engineer'],
  },
  {
    id: 'marine',
    name: 'Marine division',
    cost: 8,
    days: 80,
    kind: 'land',
    brigades: ['marine', 'marine', 'engineer'],
  },
  {
    id: 'paratrooper',
    name: 'Airborne division',
    cost: 9,
    days: 90,
    kind: 'land',
    brigades: ['paratrooper', 'paratrooper'],
  },
  {
    id: 'mechanized',
    name: 'Mechanized division',
    cost: 11,
    days: 95,
    kind: 'land',
    brigades: ['mechanized', 'mechanized', 'tank_destroyer'],
  },
  {
    id: 'heavy_armor',
    name: 'Heavy armored division',
    cost: 16,
    days: 135,
    kind: 'land',
    brigades: ['heavy_armor', 'motorized', 'engineer'],
  },
  {
    id: 'garrison',
    name: 'Garrison division',
    cost: 3,
    days: 40,
    kind: 'land',
    brigades: ['garrison', 'garrison'],
  },
  {
    id: 'cavalry',
    name: 'Cavalry division',
    cost: 4,
    days: 50,
    kind: 'land',
    brigades: ['cavalry', 'cavalry'],
  },
  { id: 'hq', name: 'Headquarters', cost: 4, days: 30, kind: 'hq', brigades: ['hq'] },
  {
    id: 'fighter',
    name: 'Fighter wing',
    cost: 10,
    days: 90,
    kind: 'air',
    brigades: ['fighter'],
  },
  {
    id: 'bomber',
    name: 'Bomber wing',
    cost: 14,
    days: 120,
    kind: 'air',
    brigades: ['bomber'],
  },
  {
    id: 'transport_plane',
    name: 'Transport aircraft wing',
    cost: 11,
    days: 100,
    kind: 'air',
    brigades: ['transport_plane'],
  },
  {
    id: 'cas',
    name: 'Close air support wing',
    cost: 9,
    days: 85,
    kind: 'air',
    brigades: ['cas'],
  },
  {
    id: 'strategic_bomber',
    name: 'Strategic bomber wing',
    cost: 18,
    days: 150,
    kind: 'air',
    brigades: ['strategic_bomber'],
  },
  {
    id: 'naval_bomber',
    name: 'Naval bomber wing',
    cost: 12,
    days: 105,
    kind: 'air',
    brigades: ['naval_bomber'],
  },
  {
    id: 'transport_ship',
    name: 'Transport flotilla',
    cost: 6,
    days: 85,
    kind: 'naval',
    brigades: ['transport_ship'],
  },
  {
    id: 'carrier',
    name: 'Carrier task group',
    cost: 24,
    days: 300,
    kind: 'naval',
    brigades: ['carrier', 'destroyer'],
  },
  {
    id: 'destroyer',
    name: 'Destroyer flotilla',
    cost: 8,
    days: 120,
    kind: 'naval',
    brigades: ['destroyer'],
  },
  {
    id: 'submarine',
    name: 'Submarine flotilla',
    cost: 6,
    days: 100,
    kind: 'naval',
    brigades: ['submarine'],
  },
  {
    id: 'cruiser',
    name: 'Cruiser squadron',
    cost: 13,
    days: 180,
    kind: 'naval',
    brigades: ['cruiser', 'destroyer'],
  },
  {
    id: 'battleship',
    name: 'Battleship squadron',
    cost: 22,
    days: 280,
    kind: 'naval',
    brigades: ['battleship', 'destroyer'],
  },
  { id: 'ic', name: 'Factory', cost: 5, days: 180, building: 'ic' },
  { id: 'infrastructure', name: 'Infrastructure', cost: 3, days: 90, building: 'infrastructure' },
  { id: 'port', name: 'Naval base', cost: 4, days: 120, building: 'port' },
  { id: 'airbase', name: 'Air base', cost: 4, days: 90, building: 'airbase' },
  { id: 'fort', name: 'Fortification', cost: 4, days: 90, building: 'fort' },
];
for (const b of BUILD_ITEMS) if (b.kind && b.brigades) b.manpower = establishment(b.brigades);
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
const positive = (x: number) => (Number.isFinite(x) ? Math.max(0, x) : 0);
const stockLimit = Number.MAX_SAFE_INTEGER;
const stock = (x: number) => (x === Infinity ? stockLimit : Math.min(stockLimit, positive(x)));
const level = (n: Nation, id: string) => Math.min(100, positive(n.tech[id] ?? 0));
const practicalKey = (b: BuildItem) =>
  b.building
    ? 'construction'
    : b.kind === 'land'
      ? b.brigades?.includes('armor') || b.brigades?.includes('motorized')
        ? 'mechanized'
        : 'infantry'
      : (b.kind ?? 'construction');
// Optional, JSON-serializable nation state; legacy saves need no migration.
type PracticalNation = Nation & { practical?: Record<string, number> };
const practical = (n: Nation, b: BuildItem) =>
  Math.min(20, positive((n as PracticalNation).practical?.[practicalKey(b)] ?? 0));
const requirementMet = (n: Nation, t: Tech) =>
  Object.entries(t.requires ?? {}).every(([k, v]) => level(n, k) >= v);
export function officerRatio(n: Nation, units: readonly Unit[]): number {
  const demand = units.reduce(
    (s, u) => s + (u.tag === n.tag && u.strength > 0 ? Math.max(1, u.brigades.length) * 2 : 0),
    0,
  );
  return demand ? clamp(positive(n.officers) / demand, 0, 1.4) : 1;
}
function eligible(p: Province | undefined, tag: string, b: BuildItem): boolean {
  return (
    !!p &&
    p.owner === tag &&
    p.controller === tag &&
    p.terrain !== 'sea' &&
    (b.kind !== 'naval' || p.port > 0) &&
    (b.kind !== 'air' || p.airbase > 0) &&
    (!b.building ||
      b.building === 'ic' ||
      p[b.building] < (b.building === 'infrastructure' ? 100 : 10))
  );
}
export const buildPersonnel = (item: BuildItem, reserve = false) =>
  Math.round((item.manpower ?? 0) * (reserve && item.kind === 'land' ? 0.6 : 1));
export function queueProduction(
  w: World,
  tag: string,
  item: string,
  province: number,
  reserve = false,
): boolean {
  const n = w.nations[tag],
    b = BUILD_ITEMS.find((x) => x.id === item);
  if (
    !n ||
    !b ||
    (reserve && (b.kind !== 'land' || n.laws.mobilization === 'mobilized')) ||
    !eligible(
      w.provinces.find((p) => p.id === province),
      tag,
      b,
    )
  )
    return false;
  const id = 1 + n.production.reduce((max, j) => Math.max(max, j.id), 0);
  const discount =
    1 -
    Math.min(0.35, practical(n, b) * 0.015 + (b.building ? 0.025 * level(n, 'construction') : 0));
  const job = {
    id,
    item,
    province,
    progress: 0,
    cost: b.cost,
    days: Math.max(1, Math.ceil(b.days * discount)),
    ...(reserve ? { reserve: true } : {}),
  };
  if (!reservePersonnel(n, job, buildPersonnel(b, reserve))) return false;
  n.production.push(job);
  return true;
}
export function queueResearch(w: World, tag: string, id: string): boolean {
  const n = w.nations[tag];
  const t = TECHS.find((t) => t.id === id);
  if (
    !n ||
    !t ||
    !requirementMet(n, t) ||
    level(n, id) >= 100 ||
    n.research.some((j) => j.id === id)
  )
    return false;
  n.research.push({ id, progress: 0 });
  return true;
}
function allocations<K extends string>(
  total: number,
  budget: Record<K, number>,
): Record<K, number> {
  const keys = Object.keys(budget) as K[];
  const max = keys.reduce((m, k) => Math.max(m, positive(budget[k])), 0);
  const sum = max ? keys.reduce((s, k) => s + positive(budget[k]) / max, 0) : 0;
  return Object.fromEntries(
    keys.map((k) => [k, sum ? positive(total) * (positive(budget[k]) / max / sum) : 0]),
  ) as Record<K, number>;
}
function complete(w: World, n: Nation, b: BuildItem, p: Province, reserve: boolean): void {
  if (b.building)
    p[b.building] =
      b.building === 'infrastructure' ? Math.min(100, p.infrastructure + 10) : p[b.building] + 1;
  else if (b.kind) {
    const id = w.nextUnitId++;
    w.units.push({
      id,
      name: b.name + ' ' + id,
      tag: n.tag,
      province: p.id,
      kind: b.kind,
      brigades: [...(b.brigades ?? [])],
      strength: reserve ? 60 : 100,
      ...(reserve ? { reserve: true } : {}),
      organization: 30,
      supply: 100,
      fuel: 100,
      order: [],
      progress: 0,
      parent: null,
      experience: 0,
    });
  }
  const knowledge = ((n as PracticalNation).practical ??= {});
  knowledge[practicalKey(b)] = Math.min(20, practical(n, b) + 1);
  w.log.push(n.tag + ': completed ' + b.name);
}
export function dailyEconomy(w: World): void {
  const provinces = new Map(w.provinces.map((p) => [p.id, p]));
  const byId = new Map(w.units.map((u) => [u.id, u]));
  const controlled = new Map<string, Province[]>(),
    formations = new Map<string, Unit[]>();
  for (const p of w.provinces)
    if (p.terrain !== 'sea') {
      const a = controlled.get(p.controller) ?? [];
      a.push(p);
      controlled.set(p.controller, a);
    }
  for (const u of w.units) {
    const a = formations.get(u.tag) ?? [];
    a.push(u);
    formations.set(u.tag, a);
  }
  for (const n of Object.values(w.nations)) {
    const knowledge = (n as PracticalNation).practical;
    if (knowledge)
      for (const k of Object.keys(knowledge)) knowledge[k] = Math.max(0, knowledge[k] * 0.9995);
    const owned = controlled.get(n.tag) ?? [];
    const gov = governmentModifiers(w, n.tag);
    const occ = new Map(owned.map((p) => [p.id, occupationModifiers(w, p)]));
    const units = formations.get(n.tag) ?? [];
    const r = n.resources;
    for (const key of Object.keys(r) as Resource[]) r[key] = stock(r[key]);
    for (const p of owned)
      for (const key of Object.keys(p.resources) as Resource[])
        if (key !== 'manpower')
          r[key] = stock(r[key] + positive(p.resources[key] ?? 0) * occ.get(p.id)!.resources);
    const wartime = w.wars.some((pair) => pair.split(':').includes(n.tag));
    const mobilization: Record<string, number> = {
      civilian: 0.8,
      basic: 1,
      full: 1.2,
      war: 1.35,
      total: 1.5,
    };
    const law = mobilization[n.laws.economy] ?? 1;
    const trade = n.laws.trade;
    // Restricted access reduces industrial efficiency and civilian export income;
    // explicit bilateral deals are handled separately by strategy.ts.
    const market = trade === 'closed' ? 0.85 : trade === 'restricted' ? 0.95 : 1;
    const potential =
      owned.reduce((s, p) => stock(s + positive(p.ic) * occ.get(p.id)!.industry), 0) *
      law *
      market *
      gov.industry *
      (1 - Math.max(0, (CONSCRIPTION[n.laws.conscription] ?? 0.015) - 0.025) * 2) *
      (1 + 0.05 * level(n, 'industry')) *
      clamp(1 - positive(n.dissent) / 100, 0, 1);
    n.ic = Math.min(potential, r.energy / 2, r.metal, r.rares * 2);
    n.ic = positive(n.ic);
    r.energy -= 2 * n.ic;
    r.metal -= n.ic;
    r.rares -= 0.5 * n.ic;
    const oil = Math.min(positive(r.oil), n.ic * 0.1);
    r.oil -= oil;
    r.fuel += oil * (1 + 0.05 * level(n, 'refining'));
    const a = allocations(n.ic, n.budget);
    const conscription: Record<string, number> = {
      volunteer: 0.6,
      'one-year': 1,
      'two-year': 1.3,
      'three-year': 1.6,
      service: 2,
      emergency: 3,
    };
    const draft = conscription[n.laws.conscription] ?? 1;
    const mobilized = n.laws.mobilization === 'mobilized';
    const goods =
      n.ic * (wartime ? 0.12 : 0.25) * (1 + Math.max(0, draft - 1) * 0.15) +
      (mobilized ? n.ic * 0.025 : 0) +
      units.length * 0.05;
    n.dissent = clamp(
      positive(n.dissent) + (goods * gov.consumerDemand - a.consumer) * 0.1,
      0,
      100,
    );
    r.money += a.consumer * 0.2 * market;
    r.supplies +=
      a.supply * 4 * gov.supply * (1 + 0.05 * level(n, 'supply') + 0.03 * level(n, 'logistics'));
    dailyRecruitment(w, n, owned, units, (p) => occ.get(p.id)!.manpower);
    let production =
      a.production * (1 - Math.max(0, (CONSCRIPTION[n.laws.conscription] ?? 0.015) - 0.05));
    n.production = n.production.filter((j) => {
      const b = BUILD_ITEMS.find((x) => x.id === j.item);
      const p = provinces.get(j.province);
      if (
        !b ||
        !p ||
        !eligible(p, n.tag, b) ||
        !Number.isFinite(j.cost) ||
        j.cost <= 0 ||
        !Number.isFinite(j.days) ||
        j.days <= 0
      )
        return true;
      if (!reservePersonnel(n, j, buildPersonnel(b, j.reserve))) return true;
      j.progress = clamp(positive(j.progress), 0, j.days);
      const spent = Math.min(production, j.cost, Math.max(0, (j.days - j.progress) * j.cost));
      production = Math.max(0, production - spent);
      j.progress = Math.min(j.days, j.progress + spent / j.cost);
      if (j.progress + 1e-8 < j.days) return true;
      complete(w, n, b, p, !!j.reserve);
      return false;
    });
    const ratio = officerRatio(n, units);
    let reinforce = a.reinforcement,
      upgrade = a.upgrade;
    for (const u of [...units].sort(
      (a, b) => reinforcementPriority(b, byId) - reinforcementPriority(a, byId) || a.id - b.id,
    )) {
      if (u.strength <= 0) continue;
      const efficiency = 2 * (1 + 0.05 * level(n, 'medicine'));
      const repair = reinforcePersonnel(n, u, reinforce * efficiency);
      reinforce = Math.max(0, reinforce - repair / efficiency);
      const tech =
        u.kind === 'air'
          ? 'air'
          : u.kind === 'naval'
            ? 'naval'
            : u.brigades.includes('armor')
              ? 'armor'
              : 'infantry';
      const support =
        (u.brigades.includes('artillery') ? level(n, 'artillery') : 0) +
        (u.brigades.includes('motorized') ? level(n, 'mechanization') : 0);
      const gain = Math.min(
        upgrade * 0.1,
        positive(Math.min(100, level(n, tech) * 5 + support * 3) - u.experience),
      );
      u.experience += gain;
      upgrade = Math.max(0, upgrade - gain * 10);
      // Officer shortages limit sustainable organization, without deleting units.
      if (u.kind === 'land' || u.kind === 'hq')
        u.organization = Math.min(u.organization, 30 + 70 * Math.min(1, ratio));
    }
    const l = allocations(
      positive(n.leadership) * (1 + 0.05 * level(n, 'education')),
      n.leadershipBudget,
    );
    n.officers = stock(
      positive(n.officers) + l.officers * (1 + 0.1 * level(n, 'officer_training')),
    );
    let research = l.research * gov.research;
    n.research = n.research.filter((j) => {
      const t = TECHS.find((x) => x.id === j.id);
      if (!t || !requirementMet(n, t)) return true;
      if (level(n, j.id) >= 100) return false;
      const duration = t.days * (1 + 0.15 * level(n, j.id));
      j.progress = clamp(positive(j.progress), 0, duration);
      const spend = Math.min(research, t.cost, positive(duration - j.progress) * t.cost);
      research = Math.max(0, research - spend);
      j.progress += spend / t.cost;
      if (j.progress + 1e-8 < duration) return true;
      n.tech[j.id] = level(n, j.id) + 1;
      w.log.push(n.tag + ': researched ' + t.name);
      return false;
    });
    for (const key of Object.keys(r) as Resource[]) r[key] = stock(r[key]);
  }
}
