import type { World, Unit, Province } from './types';
import { atWar } from './types';
import { issueOrder } from './military';
export const STANCES = ['defend', 'prepare', 'attack'] as const;
export type Stance = (typeof STANCES)[number];
export interface Theater {
  hq: number;
  tag: string;
  stance: Stance;
  enabled: boolean;
  objectives: number[];
}
export interface TheaterState {
  commands: Record<number, Theater>;
}
export function ensureTheaters(w: World): TheaterState {
  return ((w as World & { theaters?: TheaterState }).theaters ??= { commands: {} });
}
const ownHQ = (w: World, tag: string, id: number) =>
  w.units.find((u) => u.id === id && u.tag === tag && u.kind === 'hq' && u.strength > 0);
export function configureTheater(
  w: World,
  tag: string,
  hq: number,
  stance: string,
  enabled: boolean,
): boolean {
  if (!ownHQ(w, tag, hq) || !STANCES.includes(stance as Stance)) return false;
  const s = ensureTheaters(w),
    c = (s.commands[hq] ??= { hq, tag, stance: 'defend', enabled: false, objectives: [] });
  c.stance = stance as Stance;
  c.enabled = enabled;
  return true;
}
export function addObjective(w: World, tag: string, hq: number, id: number): boolean {
  if (!ownHQ(w, tag, hq) || !w.provinces.some((p) => p.id === id && p.terrain !== 'sea'))
    return false;
  const s = ensureTheaters(w),
    c = (s.commands[hq] ??= { hq, tag, stance: 'defend', enabled: false, objectives: [] });
  if (c.objectives.includes(id) || c.objectives.length >= 20) return false;
  c.objectives.push(id);
  return true;
}
export function removeObjective(w: World, tag: string, hq: number, id: number): boolean {
  const c = ensureTheaters(w).commands[hq];
  if (!c || c.tag !== tag || !c.objectives.includes(id)) return false;
  c.objectives = c.objectives.filter((x) => x !== id);
  return true;
}
function subordinate(u: Unit, hq: number, units: Map<number, Unit>): boolean {
  let parent = u.parent;
  const seen = new Set([u.id]);
  while (parent !== null && !seen.has(parent)) {
    if (parent === hq) return true;
    seen.add(parent);
    parent = units.get(parent)?.parent ?? null;
  }
  return false;
}
export function dailyTheaters(w: World) {
  const s = ensureTheaters(w),
    units = new Map(w.units.map((u) => [u.id, u])),
    ps = new Map(w.provinces.map((p) => [p.id, p]));
  const used = new Set<number>();
  for (const c of Object.values(s.commands).sort((a, b) => a.hq - b.hq)) {
    if (!ownHQ(w, c.tag, c.hq)) {
      delete s.commands[c.hq];
      continue;
    }
    if (!c.enabled || !c.objectives.length) continue;
    const formations = w.units.filter(
      (u) =>
        u.kind === 'land' &&
        u.tag === c.tag &&
        !used.has(u.id) &&
        !u.order.length &&
        u.strength > 0 &&
        u.organization >= 35 &&
        u.supply >= 35 &&
        subordinate(u, c.hq, units),
    );
    const targets = [
      ...new Map(
        c.objectives
          .flatMap((id) => {
            const p = ps.get(id);
            if (!p) return [];
            if (p.controller === c.tag || (c.stance === 'attack' && atWar(w, c.tag, p.controller)))
              return [p];
            if (c.stance === 'prepare' && atWar(w, c.tag, p.controller))
              return p.neighbors
                .map((id) => ps.get(id))
                .filter((x): x is Province => !!x && x.controller === c.tag && x.terrain !== 'sea');
            return [];
          })
          .map((p) => [p.id, p]),
      ).values(),
    ];
    if (!targets.length) continue;
    const loads = new Map<number, number>();
    for (const t of targets)
      loads.set(
        t.id,
        w.units.filter((u) => u.tag === c.tag && (u.province === t.id || u.order.at(-1) === t.id))
          .length,
      );
    for (const u of formations) {
      const p = ps.get(u.province);
      if (!p) continue;
      const ranked = [...targets].sort(
        (a, b) =>
          (loads.get(a.id) ?? 0) - (loads.get(b.id) ?? 0) ||
          Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(p.x - b.x, p.y - b.y) ||
          a.id - b.id,
      );
      for (const t of ranked.slice(0, 4)) {
        if (t.id === p.id) {
          used.add(u.id);
          break;
        }
        if (issueOrder(w, u.id, t.id)) {
          loads.set(t.id, (loads.get(t.id) ?? 0) + 1);
          used.add(u.id);
          break;
        }
      }
    }
  }
}
