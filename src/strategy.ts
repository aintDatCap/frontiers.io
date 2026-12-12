import { reinforcePersonnel, targetPersonnel, personnel, setPersonnel } from './manpower';
import { leadershipShare } from './types';
import { atWar, note, type World, type Resource } from './types';

// Additive campaign approximations, not a reproduction of TFH formulas.
export interface TradeDeal {
  from: string;
  to: string;
  resource: Resource;
  amount: number;
  price: number;
}
export interface Convoy {
  tag: string;
  origin: number;
  dest: number;
  route: number[];
  delivered: number;
}
export interface SpyMission {
  tag: string;
  target: string;
  mission: string;
  priority: number;
}
export interface Leader {
  name: string;
  skill: number;
  traits: string[];
}
export interface StrategyState {
  trades: TradeDeal[];
  diplomaticPoints: Record<string, number>;
  convoys: Convoy[];
  intelligence: SpyMission[];
  mobilized: Record<string, boolean>;
  leaders: Record<number, Leader>;
  weather: Record<number, 'clear' | 'rain' | 'snow' | 'storm'>;
  lastDay: number;
}
export function ensureStrategy(w: World): StrategyState {
  const extended = w as World & { strategy?: StrategyState };
  return (extended.strategy ??= {
    trades: [],
    diplomaticPoints: {},
    convoys: [],
    intelligence: [],
    mobilized: {},
    leaders: {},
    weather: {},
    lastDay: -1,
  });
}
const tradable: Resource[] = ['energy', 'metal', 'rares', 'oil', 'fuel', 'supplies'];
const valid = (n: number) => Number.isFinite(n) && n > 0;
const points = (s: StrategyState, tag: string) => s.diplomaticPoints[tag] ?? 0;
export function tradeOffer(
  w: World,
  from: string,
  to: string,
  resource: Resource,
  amount: number,
  price: number,
): boolean {
  const a = w.nations[from],
    b = w.nations[to];
  if (
    !a ||
    !b ||
    from === to ||
    atWar(w, from, to) ||
    !tradable.includes(resource) ||
    !valid(amount) ||
    !valid(price) ||
    !valid(amount * price)
  )
    return false;
  const s = ensureStrategy(w);
  if (points(s, from) < 1 || a.resources[resource] < amount || b.resources.money < amount * price)
    return false;
  if (s.trades.some((t) => t.from === from && t.to === to && t.resource === resource)) return false;
  s.diplomaticPoints[from] = points(s, from) - 1;
  s.trades.push({ from, to, resource, amount, price });
  return true;
}
function seaRoute(w: World, origin: number, dest: number): number[] | undefined {
  const map = new Map(w.provinces.map((p) => [p.id, p]));
  const queue = [origin],
    prev = new Map<number, number>([[origin, origin]]);
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (id === dest) {
      const path = [id];
      while (path[0] !== origin) path.unshift(prev.get(path[0])!);
      return path.length >= 3 ? path : undefined;
    }
    for (const n of map.get(id)?.neighbors ?? []) {
      if (
        prev.has(n) ||
        !map.has(n) ||
        (n !== dest && map.get(n)!.terrain !== 'sea') ||
        (id === origin && n === dest)
      )
        continue;
      prev.set(n, id);
      queue.push(n);
    }
  }
  return undefined;
}
export function addConvoy(w: World, tag: string, origin: number, dest: number): boolean {
  const a = w.provinces.find((p) => p.id === origin),
    b = w.provinces.find((p) => p.id === dest);
  if (
    !w.nations[tag] ||
    !a ||
    !b ||
    origin === dest ||
    a.controller !== tag ||
    b.controller !== tag ||
    a.port <= 0 ||
    b.port <= 0
  )
    return false;
  const route = seaRoute(w, origin, dest);
  if (!route) return false;
  const s = ensureStrategy(w);
  if (s.convoys.some((c) => c.tag === tag && c.origin === origin && c.dest === dest)) return false;
  s.convoys.push({ tag, origin, dest, route, delivered: 0 });
  return true;
}
export function setSpyMission(w: World, tag: string, target: string, mission: string): boolean {
  if (
    !w.nations[tag] ||
    !w.nations[target] ||
    !['counterintelligence', 'military', 'disrupt', 'support', 'none'].includes(mission)
  )
    return false;
  if (tag === target && !['counterintelligence', 'none'].includes(mission)) return false;
  const s = ensureStrategy(w);
  const old = s.intelligence.find((m) => m.tag === tag && m.target === target);
  if (mission === 'none') {
    s.intelligence = s.intelligence.filter((m) => m !== old);
    return true;
  }
  if (old) old.mission = mission;
  else s.intelligence.push({ tag, target, mission, priority: 1 });
  return true;
}
export function mobilize(w: World, tag: string): boolean {
  const n = w.nations[tag];
  if (!n) return false;
  const s = ensureStrategy(w);
  if (n.laws.mobilization === 'mobilized') return false;
  s.mobilized[tag] = true;
  n.laws.mobilization = 'mobilized';
  note(w, tag + ' mobilized');
  return true;
}
// Deterministic local weather without consuming the combat RNG.
function weatherRoll(id: number, day: number): number {
  let x = Math.imul(id + 1, 0x45d9f3b) ^ Math.imul(day + 1, 0x119de1f3);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
export function dailyStrategy(w: World): void {
  const s = ensureStrategy(w),
    day = Math.floor(w.hour / 24);
  if (s.lastDay === day) return;
  s.lastDay = day;
  for (const n of Object.values(w.nations)) {
    s.mobilized[n.tag] = n.laws.mobilization === 'mobilized';
    s.diplomaticPoints[n.tag] = Math.min(
      100,
      points(s, n.tag) + Math.max(0, n.leadership * leadershipShare(n, 'diplomacy')),
    );
  }
  s.trades = s.trades.filter(
    (t) => !!w.nations[t.from] && !!w.nations[t.to] && !atWar(w, t.from, t.to),
  );
  for (const t of s.trades) {
    const a = w.nations[t.from],
      b = w.nations[t.to],
      cost = t.amount * t.price;
    if (a.resources[t.resource] < t.amount || b.resources.money < cost) continue;
    a.resources[t.resource] -= t.amount;
    b.resources[t.resource] += t.amount;
    b.resources.money -= cost;
    a.resources.money += cost;
  }
  for (const c of s.convoys) {
    c.delivered = 0;
    const a = w.provinces.find((p) => p.id === c.origin),
      b = w.provinces.find((p) => p.id === c.dest);
    if (!a || !b || a.controller !== c.tag || b.controller !== c.tag || a.port <= 0 || b.port <= 0)
      continue;
    const amount = Math.max(0, Math.min(a.supply, a.port * 2, b.port * 2));
    a.supply -= amount;
    b.supply += amount;
    c.delivered = amount;
  }
  for (const n of Object.values(w.nations)) {
    const missions = s.intelligence.filter(
      (m) => m.tag === n.tag && w.nations[m.target] && m.priority > 0,
    );
    const total = missions.reduce((sum, m) => sum + m.priority, 0);
    for (const m of missions) {
      const target = w.nations[m.target],
        gain = (Math.max(0, n.leadership * leadershipShare(n, 'espionage')) * m.priority) / total;
      const spies = (n.spies[m.target] = Math.min(10, (n.spies[m.target] ?? 0) + gain * 0.1));
      if (m.mission === 'disrupt') target.dissent = Math.min(100, target.dissent + spies * 0.002);
      if (m.mission === 'support') target.unity = Math.min(100, target.unity + spies * 0.002);
      if (m.mission === 'counterintelligence') {
        for (const other of Object.values(w.nations))
          if (other.tag !== n.tag)
            other.spies[n.tag] = Math.max(0, (other.spies[n.tag] ?? 0) - spies * 0.01);
      }
    }
  }
  for (const u of w.units) {
    const n = w.nations[u.tag];
    if (!n) continue;
    if (!s.leaders[u.id])
      s.leaders[u.id] = {
        name: 'Commander ' + u.id,
        skill: 1 + Math.floor(weatherRoll(u.id, 0) * 3),
        traits: [],
      };
    if (u.strength <= 0) continue;
    if (n.laws.mobilization === 'mobilized' && u.kind === 'land') reinforcePersonnel(n, u, 1);
    else if (u.reserve && personnel(u) > targetPersonnel(n, u)) {
      const released = Math.min(
        personnel(u) - targetPersonnel(n, u),
        Math.max(1, Math.floor(personnel(u) * 0.02)),
      );
      setPersonnel(u, personnel(u) - released);
      n.resources.manpower += released;
    }
  }
  const month = new Date(Date.UTC(1936, 0, 1) + day * 86400000).getUTCMonth();
  for (const p of w.provinces) {
    const r = weatherRoll(p.id, day);
    s.weather[p.id] =
      r < 0.08
        ? 'storm'
        : r < 0.3
          ? p.terrain !== 'sea' && p.terrain !== 'desert' && (month === 11 || month < 2)
            ? 'snow'
            : 'rain'
          : 'clear';
  }
}
