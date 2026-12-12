import { type World, warKey } from './types';
import type { StrategyState } from './strategy';

export type PlanColor = number | string;
export interface PlanArrow {
  id: number;
  kind: 'arrow';
  from: number;
  to: number;
  color: PlanColor;
}
export interface PlanMarker {
  id: number;
  kind: 'marker';
  province: number;
  text: string;
  color: PlanColor;
}
export type PlanItem = PlanArrow | PlanMarker;
export interface OperationalPlan {
  id: number;
  name: string;
  color: PlanColor;
  visible: boolean;
  items: PlanItem[];
}
export type Plan = OperationalPlan;
export interface PlansState {
  visible: boolean;
  nextPlanId: number;
  nextItemId: number;
  plans: OperationalPlan[];
}
export type PlanState = PlansState;

// Optional on old saves; only plain JSON-compatible data is persisted.
declare module './types' {
  interface World {
    plans?: PlansState;
  }
}

export function ensurePlans(w: World): PlansState {
  return (w.plans ??= { visible: true, nextPlanId: 1, nextItemId: 1, plans: [] });
}

const defaultColor = 0xffc857;
function validColor(color: PlanColor): boolean {
  return typeof color === 'number'
    ? Number.isInteger(color) && color >= 0 && color <= 0xffffff
    : typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
}

export function createPlan(
  w: World,
  name: string,
  color: PlanColor = defaultColor,
): OperationalPlan | undefined {
  const clean = name.trim();
  if (!clean || !validColor(color)) return undefined;
  const state = ensurePlans(w);
  const plan: OperationalPlan = {
    id: state.nextPlanId++,
    name: clean,
    color,
    visible: true,
    items: [],
  };
  state.plans.push(plan);
  return plan;
}

function hasProvince(w: World, id: number): boolean {
  return Number.isInteger(id) && w.provinces.some((p) => p.id === id);
}

export function addPlanArrow(
  w: World,
  planId: number,
  from: number,
  to: number,
): PlanArrow | undefined {
  const plan = w.plans?.plans.find((p) => p.id === planId);
  if (!plan || from === to || !hasProvince(w, from) || !hasProvince(w, to)) return undefined;
  // Endpoints need not be adjacent or traversable: this is an annotation, not an order.
  const item: PlanArrow = {
    id: ensurePlans(w).nextItemId++,
    kind: 'arrow',
    from,
    to,
    color: plan.color,
  };
  plan.items.push(item);
  return item;
}

export function addPlanMarker(
  w: World,
  planId: number,
  province: number,
  text: string,
  color?: PlanColor,
): PlanMarker | undefined {
  const plan = w.plans?.plans.find((p) => p.id === planId);
  if (!plan || !hasProvince(w, province) || (color !== undefined && !validColor(color)))
    return undefined;
  const item: PlanMarker = {
    id: ensurePlans(w).nextItemId++,
    kind: 'marker',
    province,
    text: text.trim(),
    color: color ?? plan.color,
  };
  plan.items.push(item);
  return item;
}

export function removePlan(w: World, id: number): boolean {
  const state = w.plans;
  if (!state) return false;
  const index = state.plans.findIndex((p) => p.id === id);
  if (index < 0) return false;
  state.plans.splice(index, 1);
  return true;
}

export function removePlanItem(w: World, planId: number, itemId: number): boolean {
  const plan = w.plans?.plans.find((p) => p.id === planId);
  if (!plan) return false;
  const index = plan.items.findIndex((i) => i.id === itemId);
  if (index < 0) return false;
  plan.items.splice(index, 1);
  return true;
}

export function setPlanVisible(w: World, planId: number, visible: boolean): boolean {
  const plan = w.plans?.plans.find((p) => p.id === planId);
  if (!plan) return false;
  plan.visible = visible;
  return true;
}

export function togglePlanVisibility(w: World, planId: number): boolean {
  const plan = w.plans?.plans.find((p) => p.id === planId);
  if (!plan) return false;
  plan.visible = !plan.visible;
  return true;
}

export function setPlansVisible(w: World, visible: boolean): void {
  ensurePlans(w).visible = visible;
}

/**
 * Approximate current intelligence; does not mutate World, persist exploration,
 * consume RNG, or disclose hidden enemy positions without a qualifying network.
 *
 * Friendly-controlled territory is known. Living friendly formations reveal
 * their province plus immediate neighbors, including naval and air formations.
 * A spy network of 5 (or 3 with an active military-intelligence mission) reveals
 * provinces occupied by that wartime enemy's living formations, not its entire
 * territory. Neutral and non-faction countries do not automatically share sight.
 */
export function visibleProvinceIds(w: World, tag: string): Set<number> {
  const visible = new Set<number>();
  const nation = w.nations[tag];
  if (!nation) return visible;
  const provinces = new Map(w.provinces.map((p) => [p.id, p]));
  const wars = new Set(w.wars);
  const hostile = (other: string) => wars.has(warKey(tag, other));
  const faction = nation.faction;
  const sharesFaction = !!faction && faction !== 'none' && faction !== 'neutral';
  const friendly = new Set([tag]);
  if (sharesFaction) {
    for (const other of Object.values(w.nations)) {
      if (other.faction === faction && !hostile(other.tag)) friendly.add(other.tag);
    }
  }
  for (const p of w.provinces) if (friendly.has(p.controller)) visible.add(p.id);

  const militaryTargets = new Set(
    ((w as World & { strategy?: StrategyState }).strategy?.intelligence ?? [])
      .filter((m) => m.tag === tag && m.mission === 'military' && m.priority > 0)
      .map((m) => m.target),
  );
  for (const unit of w.units) {
    const p = provinces.get(unit.province);
    if (!p || !(unit.strength > 0)) continue;
    if (friendly.has(unit.tag)) {
      visible.add(p.id);
      for (const id of p.neighbors) if (provinces.has(id)) visible.add(id);
    } else if (
      hostile(unit.tag) &&
      (nation.spies[unit.tag] ?? 0) >= (militaryTargets.has(unit.tag) ? 3 : 5)
    ) {
      visible.add(p.id);
    }
  }
  return visible;
}
