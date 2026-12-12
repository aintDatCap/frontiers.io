import { occupationModifiers } from './government';
import type { OperationsState } from './operations';
import type { CampaignState } from './campaign';
import type { Nation, Province, Unit, World, ProductionJob } from './types';
import { seedPopulation, populationAt } from './population';

// Gameplay personnel establishments, not historical tables of organization.
export const BRIGADE_PERSONNEL: Readonly<Record<string, number>> = {
  infantry: 3000,
  armor: 2000,
  motorized: 3000,
  artillery: 1000,
  militia: 3000,
  mountain: 3000,
  engineer: 1000,
  anti_tank: 1000,
  cavalry: 3000,
  paratrooper: 2500,
  marine: 3000,
  mechanized: 2500,
  light_armor: 1800,
  heavy_armor: 2000,
  garrison: 2500,
  anti_air: 1000,
  rocket_artillery: 1000,
  tank_destroyer: 1000,
  transport_plane: 800,
  cas: 900,
  strategic_bomber: 1800,
  naval_bomber: 1000,
  carrier: 2600,
  transport_ship: 800,
  fighter: 1000,
  bomber: 1400,
  destroyer: 1000,
  cruiser: 1500,
  battleship: 2200,
  submarine: 300,
  hq: 1000,
};
export const CONSCRIPTION: Readonly<Record<string, number>> = {
  volunteer: 0.005,
  'one-year': 0.015,
  'two-year': 0.025,
  'three-year': 0.05,
  service: 0.1,
  emergency: 0.2,
};
export type LossCause = 'combat' | 'attrition' | 'surrender';
export interface PersonnelLosses {
  killed: number;
  wounded: number;
  captured: number;
  missing: number;
  attrition: number;
}
export interface PersonnelSnapshot {
  day: number;
  available: number;
  deployed: number;
  training: number;
  casualties: number;
}
export interface BattlePersonnelLoss {
  province: number;
  kind: Unit['kind'];
  startHour: number;
  lastHour: number;
  count: number;
}
export interface DamageAttribution {
  opponent: string;
  province: number;
  weight: number;
}
export interface ManpowerState {
  losses: PersonnelLosses;
  byKind: Record<Unit['kind'], number>;
  byOpponent?: Record<string, number>;
  byTheater?: Record<string, number>;
  battles?: BattlePersonnelLoss[];
  recovering: { day: number; count: number }[];
  recovered: number;
  killedCarry?: number;
  missingCarry?: number;
  recoveryCarry?: number;
  carry: number;
  lastRecruitment: number;
  lastDay: number;
  history: PersonnelSnapshot[];
}
export const blankManpower = (): ManpowerState => ({
  losses: { killed: 0, wounded: 0, captured: 0, missing: 0, attrition: 0 },
  byKind: { land: 0, air: 0, naval: 0, hq: 0 },
  byOpponent: {},
  byTheater: {},
  battles: [],
  recovering: [],
  recovered: 0,
  carry: 0,
  lastRecruitment: 0,
  lastDay: -1,
  history: [],
});
export const manpowerState = (n: Nation) => (n.manpower ??= blankManpower());
export const establishment = (brigades: readonly string[]) =>
  Math.max(
    1,
    brigades.reduce((sum, id) => sum + (BRIGADE_PERSONNEL[id] ?? 1000), 0),
  );
export const personnel = (u: Unit) =>
  Math.round((establishment(u.brigades) * Math.max(0, Math.min(100, u.strength))) / 100);
export const setPersonnel = (u: Unit, count: number) => {
  u.strength =
    (100 * Math.max(0, Math.min(establishment(u.brigades), Math.round(count)))) /
    establishment(u.brigades);
};
export const targetPersonnel = (n: Nation, u: Unit) =>
  Math.round(
    establishment(u.brigades) * (u.reserve && n.laws.mobilization !== 'mobilized' ? 0.6 : 1),
  );
export const casualties = (s: ManpowerState) =>
  s.losses.killed + s.losses.wounded + s.losses.captured + s.losses.missing;
export const unavailableLosses = (s: ManpowerState) => casualties(s) - s.recovered;
export function formatManpower(value: number): string {
  const n = Math.round(value);
  const scaled = (divisor: number, suffix: string) =>
    (n / divisor).toFixed(1).replace(/\.0$/, '') + suffix;
  return Math.abs(n) >= 999950000
    ? scaled(1e9, 'B')
    : Math.abs(n) >= 999950
      ? scaled(1e6, 'M')
      : Math.abs(n) >= 1000
        ? scaled(1000, 'k')
        : String(n);
}
export function populationTotals(
  w: World,
  n: Nation,
  controlled: readonly Province[] = w.provinces,
  occupation: (p: Province) => number = (p) => occupationModifiers(w, p).manpower,
) {
  let population = 0,
    effective = 0;
  for (const p of controlled) {
    if (p.terrain === 'sea' || p.controller !== n.tag) continue;
    const count = populationAt(w, p);
    population += count;
    effective +=
      count *
      (p.coreTag === n.tag
        ? 1
        : p.owner === n.tag
          ? 0.05
          : Math.min(0.05, Math.max(0, occupation(p))));
  }
  return {
    population,
    recruitable: Math.floor(effective * (CONSCRIPTION[n.laws.conscription] ?? 0.015)),
  };
}
export const trainingPersonnel = (n: Nation) =>
  n.production.reduce((sum, j) => sum + (j.reservedPersonnel ?? 0), 0);
export const deployedPersonnel = (units: readonly Unit[]) =>
  units.reduce((sum, u) => sum + personnel(u), 0);
export function initializeManpower(w: World, legacy = false): void {
  seedPopulation(w);
  const groups = new Map<string, Unit[]>();
  for (const u of w.units) {
    const group = groups.get(u.tag) ?? [];
    group.push(u);
    groups.set(u.tag, group);
    if (
      !legacy &&
      w.provinces.length > 1000 &&
      w.scenario === '1936' &&
      u.kind === 'land' &&
      u.id % 3 === 0
    ) {
      u.reserve = true;
      setPersonnel(u, Math.round(establishment(u.brigades) * 0.6));
    }
  }
  for (const n of Object.values(w.nations)) {
    if (n.manpower) continue;
    n.manpower = blankManpower();
    const available = Math.max(
      0,
      populationTotals(w, n).recruitable - deployedPersonnel(groups.get(n.tag) ?? []),
    );
    n.resources.manpower = legacy
      ? Math.min(available, Math.round(n.resources.manpower * 1000))
      : Math.floor(available * 0.65);
  }
}
export function reservePersonnel(n: Nation, job: ProductionJob, amount: number): boolean {
  if (job.reservedPersonnel !== undefined) return job.reservedPersonnel === amount;
  if (n.resources.manpower < amount) return false;
  n.resources.manpower -= amount;
  job.reservedPersonnel = amount;
  return true;
}
export function cancelProduction(n: Nation, id: number): boolean {
  const job = n.production.find((j) => j.id === id);
  if (!job) return false;
  n.resources.manpower += job.reservedPersonnel ?? 0;
  n.production = n.production.filter((j) => j.id !== id);
  return true;
}
export function reinforcePersonnel(n: Nation, u: Unit, percent: number): number {
  const before = personnel(u);
  const count = Math.max(
    0,
    Math.min(
      targetPersonnel(n, u) - before,
      Math.floor((establishment(u.brigades) * percent) / 100 + 1e-8),
      Math.floor(n.resources.manpower),
    ),
  );
  if (!count) return 0;
  n.resources.manpower -= count;
  setPersonnel(u, before + count);
  return (count * 100) / establishment(u.brigades);
}
export function commandRoot(u: Unit, units: ReadonlyMap<number, Unit>): number {
  let root = u.kind === 'hq' ? u.id : 0,
    parent = u.parent;
  const seen = new Set([u.id]);
  while (parent !== null && !seen.has(parent)) {
    const next = units.get(parent);
    if (!next || next.tag !== u.tag || next.kind !== 'hq') break;
    root = parent;
    seen.add(parent);
    parent = next.parent;
  }
  return root;
}
export function reinforcementPriority(u: Unit, units: ReadonlyMap<number, Unit>): number {
  let next: Unit | undefined = u;
  const seen = new Set<number>();
  while (next && !seen.has(next.id) && next.tag === u.tag) {
    if (next.reinforcementPriority !== undefined) return next.reinforcementPriority;
    seen.add(next.id);
    next = next.parent === null ? undefined : units.get(next.parent);
  }
  return 1;
}
export function recordCombatAttribution(
  w: World,
  u: Unit,
  count: number,
  sources: readonly DamageAttribution[],
): void {
  if (!count || !sources.length) return;
  const n = w.nations[u.tag];
  if (!n) return;
  const state = manpowerState(n),
    opponents = (state.byOpponent ??= {}),
    battles = (state.battles ??= []);
  const total = sources.reduce((sum, s) => sum + s.weight, 0);
  if (total <= 0) return;
  let previous = 0,
    cumulative = 0;
  for (const src of sources) {
    cumulative += src.weight;
    const target = Math.min(count, Math.round((count * cumulative) / total));
    const attributed = target - previous;
    previous = target;
    if (!attributed) continue;
    opponents[src.opponent] = (opponents[src.opponent] ?? 0) + attributed;
    let battle: BattlePersonnelLoss | undefined;
    for (let i = battles.length - 1; i >= 0; i--) {
      const b = battles[i];
      if (b.province === src.province && b.kind === u.kind && w.hour - b.lastHour <= 24) {
        battle = b;
        break;
      }
    }
    if (!battle) {
      battle = {
        province: src.province,
        kind: u.kind,
        startHour: w.hour,
        lastHour: w.hour,
        count: 0,
      };
      battles.push(battle);
    }
    battle.lastHour = w.hour;
    battle.count += attributed;
  }
  if (battles.length > 256) battles.splice(0, battles.length - 256);
}
export function applyPersonnelDamage(
  w: World,
  u: Unit,
  percent: number,
  cause: LossCause,
  theater?: number,
): number {
  if (percent <= 0) return 0;
  const before = personnel(u);
  u.strength = Math.max(0, u.strength - percent);
  if (personnel(u) === 0) u.strength = 0;
  const count = before - personnel(u),
    n = w.nations[u.tag];
  if (count <= 0 || !n) return 0;
  const s = manpowerState(n),
    l = s.losses;
  s.byKind[u.kind] += count;
  const root = String(theater ?? commandRoot(u, new Map(w.units.map((v) => [v.id, v]))));
  const byTheater = (s.byTheater ??= {});
  byTheater[root] = (byTheater[root] ?? 0) + count;
  if (cause === 'surrender') {
    l.captured += count;
    return count;
  }
  const k = count * (cause === 'attrition' ? 0.15 : 0.25) + (s.killedCarry ?? 0);
  const killed = Math.min(count, Math.floor(k));
  s.killedCarry = k - killed;
  const m = (cause === 'combat' ? count * 0.05 : 0) + (s.missingCarry ?? 0);
  const missing = Math.min(count - killed, Math.floor(m));
  s.missingCarry = m - missing;
  const wounded = count - killed - missing;
  l.killed += killed;
  l.missing += missing;
  l.wounded += wounded;
  if (cause === 'attrition') l.attrition += count; // subset, not additive
  const recovery =
    wounded * Math.min(0.85, 0.55 + 0.03 * (n.tech.medicine ?? 0)) + (s.recoveryCarry ?? 0);
  const returning = Math.min(wounded, Math.floor(recovery));
  s.recoveryCarry = recovery - returning;
  if (returning) {
    const day = Math.floor(w.hour / 24) + 30;
    const last = s.recovering.at(-1);
    if (last?.day === day) last.count += returning;
    else s.recovering.push({ day, count: returning });
  }
  return count;
}
export function dailyRecruitment(
  w: World,
  n: Nation,
  controlled: Province[],
  units: Unit[],
  occupation: (p: Province) => number,
): void {
  const s = manpowerState(n),
    day = Math.floor(w.hour / 24);
  if (s.lastDay === day) return;
  s.lastDay = day;
  n.resources.manpower = Math.floor(Math.max(0, n.resources.manpower));
  const before = n.resources.manpower;
  s.recovering = s.recovering.filter((r) => {
    if (r.day > day) return true;
    n.resources.manpower += r.count;
    s.recovered += r.count;
    return false;
  });
  const { recruitable } = populationTotals(w, n, controlled, occupation);
  const deployed = deployedPersonnel(units),
    training = trainingPersonnel(n);
  const headroom = recruitable - deployed - training - unavailableLosses(s) - n.resources.manpower;
  const mobilized = n.laws.mobilization === 'mobilized';
  const rate = recruitable / (mobilized ? 180 : 540);
  const amount = Math.max(0, Math.min(headroom, rate + s.carry));
  const gain = Math.floor(amount);
  s.carry = amount - gain;
  n.resources.manpower += gain;
  // Lower laws release unassigned personnel gradually, never delete deployed people.
  if (headroom < 0)
    n.resources.manpower -= Math.min(n.resources.manpower, Math.ceil(-headroom / 90));
  s.lastRecruitment = n.resources.manpower - before;
  if (!s.history.length || day - s.history[s.history.length - 1].day >= 30) {
    s.history.push({
      day,
      available: n.resources.manpower,
      deployed,
      training,
      casualties: casualties(s),
    });
    if (s.history.length > 180) s.history.shift();
  }
}
export function disbandUnit(w: World, id: number): boolean {
  const u = w.units.find((u) => u.id === id),
    n = u && w.nations[u.tag];
  if (
    !u ||
    !n ||
    u.order.length ||
    !w.provinces.some((p) => p.id === u.province && p.controller === u.tag)
  )
    return false;
  const operations = (w as World & { operations?: OperationsState }).operations;
  if (
    operations &&
    Object.values(operations.missions).some((o) => o.unitId === id || o.carrier === id)
  )
    return false;
  const campaign = (w as World & { campaign?: CampaignState }).campaign;
  if (campaign?.observation) delete campaign.observation.units[id];
  n.resources.manpower += personnel(u);
  w.units = w.units.filter((v) => v.id !== id);
  for (const v of w.units) if (v.parent === id) v.parent = null;
  return true;
}
export function manpowerSummary(w: World, n: Nation) {
  const nationalPopulation = w.provinces.reduce(
    (sum, p) => sum + (p.owner === n.tag ? populationAt(w, p) : 0),
    0,
  );
  const units = w.units.filter((u) => u.tag === n.tag),
    s = n.manpower ?? blankManpower();
  const byKind = { land: 0, air: 0, naval: 0, hq: 0 };
  let replacements = 0;
  for (const u of units) {
    byKind[u.kind] += personnel(u);
    replacements += Math.max(0, targetPersonnel(n, u) - personnel(u));
  }
  return {
    ...populationTotals(w, n),
    nationalPopulation,
    byKind,
    replacements,
    training: trainingPersonnel(n),
    available: n.resources.manpower,
    daily: s.lastRecruitment,
    casualties: casualties(s),
    recovering: s.recovering.reduce((a, b) => a + b.count, 0),
  };
}
