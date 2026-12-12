import {
  applyPersonnelDamage,
  recordCombatAttribution,
  establishment,
  personnel,
  setPersonnel,
} from './manpower';
import { atWar, note, type World, type Unit, type Province } from './types';
import { BRIGADES } from './military';
import { ensureStrategy } from './strategy';

export const MISSIONS = [
  { id: 'air_superiority', name: 'Air superiority', kind: 'air' },
  { id: 'bombing', name: 'Bombing', kind: 'air' },
  { id: 'logistical_bombing', name: 'Logistical bombing', kind: 'air' },
  { id: 'strategic_bombing', name: 'Strategic bombing', kind: 'air' },
  { id: 'air_interception', name: 'Air interception', kind: 'air' },
  { id: 'naval_patrol', name: 'Naval patrol', kind: 'naval' },
  { id: 'convoy_raid', name: 'Convoy raid', kind: 'naval' },
  { id: 'amphibious_landing', name: 'Amphibious landing', kind: 'land' },
  { id: 'airborne_assault', name: 'Airborne assault', kind: 'land' },
  { id: 'strategic_redeployment', name: 'Strategic redeployment', kind: 'land' },
] as const;
export type Mission = (typeof MISSIONS)[number]['id'];
export interface Operation {
  unitId: number;
  target: number;
  mission: Mission;
  remaining: number;
  origin?: number;
  route?: number[];
  carrier?: number;
}
export interface OperationsState {
  missions: Record<number, Operation>;
  airControl: Record<number, number>;
  navalControl: Record<number, number>;
}
export function ensureOperations(w: World): OperationsState {
  const extended = w as World & { operations?: OperationsState };
  return (extended.operations ??= { missions: {}, airControl: {}, navalControl: {} });
}
const friendly = (w: World, u: Unit, p: Province) =>
  p.controller === u.tag ||
  (!atWar(w, u.tag, p.controller) &&
    !!w.nations[u.tag]?.faction &&
    w.nations[u.tag]?.faction === w.nations[p.controller]?.faction);
const coast = (w: World, p: Province) =>
  p.terrain !== 'sea' &&
  p.neighbors.some((id) => w.provinces.some((q) => q.id === id && q.terrain === 'sea'));
const clamp = (v: number) => Math.max(0, Math.min(100, v));
// Coordinates are longitude/latitude; ranges and all combat coefficients are
// original balance approximations, not historical aircraft or ship specifications.
export function missionDistance(a: Province, b: Province): number {
  const rad = Math.PI / 180,
    dy = (b.y - a.y) * rad,
    dx = (b.x - a.x) * rad;
  const h =
    Math.sin(dy / 2) ** 2 + Math.cos(a.y * rad) * Math.cos(b.y * rad) * Math.sin(dx / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}
const airRange = (w: World, u: Unit) =>
  Math.min(
    ...u.brigades.map((b) =>
      ['bomber', 'strategic_bomber', 'naval_bomber'].includes(b)
        ? 1600
        : ['transport', 'transport_plane'].includes(b)
          ? 1200
          : 900,
    ),
    1600,
  ) *
  (1 + 0.05 * Math.min(10, Math.max(0, w.nations[u.tag]?.tech.air ?? 0)));
const ready = (u: Unit) => u.strength > 0 && u.organization > 0 && u.supply > 0 && u.fuel > 0;
const airBase = (w: World, u: Unit, p: Province) =>
  p.airbase > 0 && friendly(w, u, p) && p.terrain !== 'sea';
const navalMission = (m: Mission) => m === 'naval_patrol' || m === 'convoy_raid';
const assault = (m: Mission) => m === 'amphibious_landing' || m === 'airborne_assault';
const transportCount = (u: Unit) =>
  u.brigades.filter((b) =>
    u.kind === 'air'
      ? b === 'transport' || b === 'transport_plane'
      : b === 'transport_ship' || b === 'transport',
  ).length;
const capacity = (u: Unit) => Math.floor((transportCount(u) * 3 * u.strength) / 100);
const reserved = (w: World, id: number, except: number) =>
  Object.values(ensureOperations(w).missions).some((o) => o.unitId !== except && o.carrier === id);
const eligibleCarrier = (w: World, u: Unit, v: Unit, p: Province, m: Mission) =>
  v.id !== u.id &&
  v.tag === u.tag &&
  v.province === u.province &&
  v.kind === (m === 'airborne_assault' ? 'air' : 'naval') &&
  ready(v) &&
  !v.order.length &&
  !ensureOperations(w).missions[v.id] &&
  !reserved(w, v.id, u.id) &&
  capacity(v) >= Math.max(1, u.brigades.length) &&
  (m !== 'airborne_assault' ||
    missionDistance(
      w.provinces.find((q) => q.id === u.province)!,
      p,
    ) <= airRange(w, v));
// Route contains only sea zones between its two endpoints. Naval missions
// may start at a friendly port or at sea; landing routes must cross water.
function waterRoute(w: World, origin: number, target: number): number[] | undefined {
  const ps = new Map(w.provinces.map((p) => [p.id, p]));
  const queue = [origin],
    prev = new Map<number, number>([[origin, origin]]);
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (id === target) {
      const path = [id];
      while (path[0] !== origin) path.unshift(prev.get(path[0])!);
      return path;
    }
    for (const n of [...(ps.get(id)?.neighbors ?? [])].sort((a, b) => a - b)) {
      if (
        prev.has(n) ||
        !ps.has(n) ||
        (ps.get(n)!.terrain !== 'sea' && (n !== target || id === origin))
      )
        continue;
      prev.set(n, id);
      queue.push(n);
    }
  }
}
// Naval radius is a simplified distance from a usable friendly port;
// a sea deployment must still be within reach of its logistical network.
const navalRange = (w: World, u: Unit) =>
  4500 * (1 + 0.05 * Math.min(10, Math.max(0, w.nations[u.tag]?.tech.naval ?? 0)));
const navalReach = (w: World, u: Unit, p: Province) =>
  w.provinces.some(
    (q) => q.port > 0 && friendly(w, u, q) && missionDistance(q, p) <= navalRange(w, u),
  );
const routeLength = (w: World, path: number[]) => {
  const ps = new Map(w.provinces.map((q) => [q.id, q]));
  return path
    .slice(1)
    .reduce((sum, id, i) => sum + missionDistance(ps.get(path[i])!, ps.get(id)!), 0);
};
const rangeOK = (w: World, u: Unit, p: Province) => {
  const a = w.provinces.find((q) => q.id === u.province);
  return !!a && airBase(w, u, a) && missionDistance(a, p) <= airRange(w, u);
};
const airMission = (m: Mission) =>
  m === 'air_superiority' ||
  m === 'air_interception' ||
  m === 'bombing' ||
  m === 'logistical_bombing' ||
  m === 'strategic_bombing';
const airCombat = (u: Unit) => u.brigades.includes('fighter');
const bombing = (u: Unit) =>
  u.brigades.some((b) => ['bomber', 'cas', 'strategic_bomber', 'naval_bomber'].includes(b));
const strength = (u: Unit) =>
  (((u.strength / 100) * u.organization) / 100) * Math.max(1, u.brigades.length);
const enemyConvoys = (w: World, u: Unit, sea: number) =>
  ensureStrategy(w).convoys.filter(
    (c) =>
      atWar(w, u.tag, c.tag) &&
      c.route.includes(sea) &&
      w.provinces.some((p) => p.id === c.origin && p.controller === c.tag && p.port > 0) &&
      w.provinces.some((p) => p.id === c.dest && p.controller === c.tag && p.port > 0),
  );
function valid(w: World, u: Unit, p: Province, m: Mission): boolean {
  const origin = w.provinces.find((q) => q.id === u.province);
  if (!origin || u.strength <= 0 || u.organization <= 0) return false;
  switch (m) {
    case 'air_superiority':
      return (
        u.kind === 'air' &&
        airCombat(u) &&
        p.terrain !== 'sea' &&
        atWar(w, u.tag, p.controller) &&
        rangeOK(w, u, p)
      );
    case 'air_interception':
      return (
        u.kind === 'air' &&
        airCombat(u) &&
        p.terrain !== 'sea' &&
        (friendly(w, u, p) || atWar(w, u.tag, p.controller)) &&
        rangeOK(w, u, p)
      );
    case 'bombing':
    case 'logistical_bombing':
    case 'strategic_bombing':
      return (
        u.kind === 'air' &&
        bombing(u) &&
        p.terrain !== 'sea' &&
        atWar(w, u.tag, p.controller) &&
        rangeOK(w, u, p)
      );
    case 'naval_patrol':
    case 'convoy_raid':
      return u.kind === 'naval' && p.terrain === 'sea';
    case 'amphibious_landing':
      return (
        u.kind === 'land' &&
        origin.port > 0 &&
        friendly(w, u, origin) &&
        coast(w, p) &&
        atWar(w, u.tag, p.controller) &&
        !!waterRoute(w, origin.id, p.id)
      );
    case 'airborne_assault':
      return (
        u.kind === 'land' &&
        airBase(w, u, origin) &&
        p.terrain !== 'sea' &&
        u.brigades.length > 0 &&
        u.brigades.every((b) => b === 'paratrooper') &&
        atWar(w, u.tag, p.controller)
      );
    case 'strategic_redeployment':
      return (
        (u.kind === 'land' || u.kind === 'hq') &&
        p.terrain !== 'sea' &&
        friendly(w, u, p) &&
        friendly(w, u, origin)
      );
  }
}
export function orderMission(w: World, unitId: number, target: number, mission: string): boolean {
  const m = MISSIONS.find((x) => x.id === mission),
    u = w.units.find((x) => x.id === unitId),
    p = w.provinces.find((x) => x.id === target);
  if (!m || !u || !p || !valid(w, u, p, m.id) || reserved(w, unitId, unitId)) return false;
  if (m.id !== 'strategic_redeployment' && !ready(u)) return false;
  let route: number[] | undefined, carrier: Unit | undefined;
  if (assault(m.id)) {
    carrier = [...w.units]
      .sort((a, b) => a.id - b.id)
      .find((v) => eligibleCarrier(w, u, v, p, m.id));
    if (!carrier) return false;
    if (m.id === 'amphibious_landing') {
      route = waterRoute(w, u.province, p.id);
      if (!route || routeLength(w, route) > navalRange(w, carrier)) return false;
    }
  }
  if (navalMission(m.id)) {
    const origin = w.provinces.find((q) => q.id === u.province)!;
    if (origin.terrain !== 'sea' && (!origin.port || !friendly(w, u, origin))) return false;
    route = waterRoute(w, origin.id, p.id);
    if (
      !route ||
      !navalReach(w, u, p) ||
      routeLength(w, route) > navalRange(w, u) ||
      (m.id === 'convoy_raid' && !enemyConvoys(w, u, p.id).length)
    )
      return false;
  }
  if (m.id === 'strategic_redeployment') {
    // Restrict redeployment to a connected friendly land network.
    const prev = new Map<number, number>([[u.province, u.province]]),
      queue = [u.province];
    for (let i = 0; i < queue.length && !prev.has(target); i++)
      for (const id of [...(w.provinces.find((q) => q.id === queue[i])?.neighbors ?? [])].sort(
        (a, b) => a - b,
      )) {
        const q = w.provinces.find((x) => x.id === id);
        if (q && !prev.has(id) && q.terrain !== 'sea' && friendly(w, u, q)) {
          prev.set(id, queue[i]);
          queue.push(id);
        }
      }
    if (!prev.has(target)) return false;
    const path: number[] = [];
    for (let id = target; id !== u.province; id = prev.get(id)!) path.unshift(id);
    u.order = path;
    u.progress = 0;
  } else if (m.id === 'naval_patrol' || m.id === 'convoy_raid') {
    u.order = route!.slice(1);
    u.progress = 0;
  } else {
    u.order = [];
    u.progress = 0;
  }
  ensureOperations(w).missions[unitId] = {
    unitId,
    target,
    mission: m.id,
    remaining:
      m.id === 'amphibious_landing'
        ? 48 + 6 * Math.max(0, (route?.length ?? 3) - 3)
        : m.id === 'airborne_assault'
          ? 12
          : 24,
    origin: u.province,
    ...(route ? { route } : {}),
    ...(carrier ? { carrier: carrier.id } : {}),
  };
  return true;
}
export function changeBrigades(w: World, unitId: number, brigades: string[]): boolean {
  const u = w.units.find((x) => x.id === unitId),
    p = w.provinces.find((x) => x.id === u?.province);
  if (
    !u ||
    !p ||
    u.kind !== 'land' ||
    !friendly(w, u, p) ||
    u.order.length ||
    ensureOperations(w).missions[unitId] ||
    brigades.length < 1 ||
    brigades.length > 5 ||
    !brigades.every((id) => BRIGADES.some((b) => b.id === id && b.kind === 'land'))
  )
    return false;
  const n = w.nations[u.tag];
  if (!n) return false;
  const before = personnel(u);
  const target = Math.round((establishment(brigades) * u.strength) / 100);
  const added = target - before;
  if (n.resources.manpower < Math.max(0, added)) return false;
  n.resources.manpower -= added;
  u.brigades = [...brigades];
  setPersonnel(u, target);
  u.organization = clamp(u.organization - 20);
  return true;
}
export function assignHQ(w: World, unitId: number, parentId: number | null): boolean {
  const u = w.units.find((x) => x.id === unitId);
  if (!u) return false;
  if (parentId === null) {
    u.parent = null;
    return true;
  }
  if (u.kind !== 'land' && u.kind !== 'hq') return false;
  const seen = new Set([unitId]);
  let id: number | null = parentId;
  while (id !== null) {
    if (seen.has(id)) return false;
    seen.add(id);
    const h = w.units.find((x) => x.id === id);
    if (!h || h.kind !== 'hq' || h.tag !== u.tag || h.strength <= 0) return false;
    id = h.parent;
  }
  u.parent = parentId;
  return true;
}
export function hourlyOperations(w: World): void {
  const s = ensureOperations(w);
  s.airControl = {};
  s.navalControl = {};
  for (const u of w.units)
    if (
      u.parent !== null &&
      !w.units.some(
        (h) => h.id === u.parent && h.kind === 'hq' && h.tag === u.tag && h.strength > 0,
      )
    )
      u.parent = null;
  // Snapshot interceptors before processing sorties, so mission order cannot
  // determine whether coverage exists. Fighters intercept over their target.
  const interceptors = Object.values(s.missions)
    .filter((o) => o.mission === 'air_interception' || o.mission === 'air_superiority')
    .map((o) => ({ o, u: w.units.find((u) => u.id === o.unitId) }))
    .filter(({ o, u }) => {
      const p = w.provinces.find((p) => p.id === o.target);
      return !!u && !!p && ready(u) && valid(w, u, p, o.mission);
    });
  for (const op of Object.values(s.missions).sort((a, b) => a.unitId - b.unitId)) {
    const u = w.units.find((x) => x.id === op.unitId),
      p = w.provinces.find((x) => x.id === op.target);
    const done = () => {
      delete s.missions[op.unitId];
    };
    if (
      !u ||
      !p ||
      !valid(w, u, p, op.mission) ||
      (!navalMission(op.mission) &&
        op.mission !== 'strategic_redeployment' &&
        op.origin !== undefined &&
        u.province !== op.origin)
    ) {
      done();
      continue;
    }
    if (op.mission === 'strategic_redeployment') {
      if (u.province === p.id) {
        u.organization = clamp(u.organization - 15);
        done();
      } else if (!u.order.length) done();
      else if (
        u.order.some((id) => {
          const q = w.provinces.find((x) => x.id === id);
          return !q || !friendly(w, u, q);
        })
      ) {
        u.order = [];
        u.progress = 0;
        done();
      } else u.progress = Math.min(100, u.progress + 8);
      continue;
    }
    if (navalMission(op.mission)) {
      if (
        !ready(u) ||
        !navalReach(w, u, p) ||
        (op.mission === 'convoy_raid' && !enemyConvoys(w, u, p.id).length)
      ) {
        u.order = [];
        u.progress = 0;
        done();
        continue;
      }
      if (u.province !== p.id) {
        if (!u.order.length || u.order[u.order.length - 1] !== p.id) done();
        continue;
      }
    }
    if (!ready(u)) {
      done();
      continue;
    }
    let carrier: Unit | undefined;
    if (assault(op.mission)) {
      carrier = w.units.find((v) => v.id === op.carrier);
      if (!carrier || !eligibleCarrier(w, u, carrier, p, op.mission)) {
        done();
        continue;
      }
      if (op.mission === 'amphibious_landing') {
        const route = waterRoute(w, u.province, p.id);
        if (
          !route ||
          !op.route ||
          routeLength(w, route) > navalRange(w, carrier) ||
          route.join(',') !== op.route.join(',')
        ) {
          done();
          continue;
        }
        // A hostile surface force can prevent an unescorted landing.
        const hostile = w.units
          .filter(
            (v) =>
              v.kind === 'naval' &&
              ready(v) &&
              atWar(w, u.tag, v.tag) &&
              route.includes(v.province),
          )
          .reduce((sum, v) => sum + strength(v), 0);
        const escort = w.units
          .filter(
            (v) =>
              v.kind === 'naval' &&
              v.id !== carrier!.id &&
              v.tag === u.tag &&
              ready(v) &&
              route.includes(v.province),
          )
          .reduce((sum, v) => sum + strength(v), 0);
        if (hostile > escort) {
          done();
          continue;
        }
      }
      carrier.fuel = clamp(carrier.fuel - 0.5);
      carrier.supply = clamp(carrier.supply - 0.2);
    }
    let power = strength(u);
    if (airMission(op.mission) || op.mission === 'airborne_assault') {
      for (const { o, u: v } of interceptors) {
        if (!v || v.id === u.id || o.target !== p.id || !atWar(w, u.tag, v.tag) || !ready(v))
          continue;
        const victim = carrier ?? u,
          defense = strength(v);
        victim.organization = clamp(victim.organization - defense * 0.3);
        const losses = applyPersonnelDamage(w, victim, defense * 0.04, 'combat');
        recordCombatAttribution(w, victim, losses, [
          { opponent: v.tag, province: p.id, weight: 1 },
        ]);
        power *= 1 / (1 + defense * 0.5);
      }
    }
    u.fuel = clamp(u.fuel - 0.25);
    u.supply = clamp(u.supply - 0.1);
    const enemies = w.units.filter(
      (v) => v.province === p.id && v.strength > 0 && atWar(w, u.tag, v.tag),
    );
    switch (op.mission) {
      case 'air_interception':
      case 'air_superiority':
        s.airControl[p.id] = (s.airControl[p.id] ?? 0) + power;
        for (const v of enemies.filter((v) => v.kind === 'air'))
          v.organization = clamp(v.organization - power * 0.2);
        break;
      case 'bombing':
        for (const v of enemies.filter((v) => v.kind === 'land' || v.kind === 'hq'))
          v.organization = clamp(v.organization - power * 0.1);
        p.supply = clamp(p.supply - power * 0.1);
        break;
      case 'logistical_bombing':
        p.infrastructure = clamp(p.infrastructure - power * 0.12);
        p.supply = clamp(p.supply - power * 0.35);
        break;
      case 'strategic_bombing': {
        // IC is a province value; the ordinary economy recalculates national IC.
        const lost = Math.min(Math.max(0, p.ic), power * 0.05);
        p.ic -= lost;
        const n = w.nations[p.controller];
        if (n) n.unity = clamp(n.unity - lost * 0.1);
        break;
      }
      case 'naval_patrol':
        s.navalControl[p.id] = (s.navalControl[p.id] ?? 0) + power;
        for (const v of enemies.filter((v) => v.kind === 'naval'))
          v.organization = clamp(v.organization - power * 0.1);
        break;
      case 'convoy_raid': {
        // Interdict only cargo actually delivered by an active enemy convoy.
        // This models loss after delivery; no unrelated coastal stockpile damage.
        const convoys = enemyConvoys(w, u, p.id);
        for (const c of convoys) {
          const dest = w.provinces.find((q) => q.id === c.dest)!;
          const escort = w.units
            .filter((v) => v.tag === c.tag && v.kind === 'naval' && v.province === p.id && ready(v))
            .reduce((sum, v) => sum + strength(v), 0);
          const loss = Math.max(
            0,
            Math.min(c.delivered, dest.supply, (power * 0.2) / (1 + escort)),
          );
          c.delivered -= loss;
          dest.supply -= loss;
        }
        break;
      }
      case 'airborne_assault':
      case 'amphibious_landing':
        if (
          op.remaining === 1 &&
          carrier &&
          ready(carrier) &&
          !enemies.some((v) => v.kind === 'land' || v.kind === 'hq')
        ) {
          u.province = p.id;
          p.controller = u.tag;
          u.organization = clamp(u.organization - 20);
          note(
            w,
            u.name +
              ' completed ' +
              (op.mission === 'airborne_assault' ? 'airborne assault' : 'landing') +
              ' at ' +
              p.name,
          );
        }
        break;
    }
    if (--op.remaining <= 0) done();
  }
}
