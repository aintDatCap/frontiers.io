import {
    type World,
    type Unit,
    type CommandAuthority,
    warKey,
    atWar,
    carrierReserved,
    clearUnitCommand,
    setUnitCommand,
    holdUnitCommand,
} from './types';
import type { StrategyState } from './strategy';
import { hasMilitaryAccess } from './campaign';
import { movementRouteLegal, previewMove } from './military';
import { belongsToGroup, ownCommandGroup } from './theaters';

export type PlanColor = number | string;
export type PlanStatus =
    'draft' | 'preparing' | 'ready' | 'executing' | 'paused' | 'complete' | 'blocked';
export interface PlanIntent {
    name: string;
    ownerId: number;
    unitIds: number[];
    front: number[];
    objectives: number[];
    stance: 'defend' | 'attack';
    color?: PlanColor;
}
export interface OperationalPlan extends Omit<PlanIntent, 'color'> {
    id: number;
    tag: string;
    color: PlanColor;
    status: PlanStatus;
    reason: string;
}
export interface PlansState {
    nextPlanId: number;
    plans: OperationalPlan[];
}
declare module './types' {
    interface World {
        plans?: PlansState;
    }
}
export function ensurePlans(w: World): PlansState {
    return (w.plans ??= { nextPlanId: 1, plans: [] });
}
const friendly = (w: World, tag: string, other: string) =>
    other === tag ||
    (!!w.nations[other] && !atWar(w, tag, other) && hasMilitaryAccess(w, tag, other));
const owns = (u: Unit, id: number) =>
    u.command?.authority.kind === 'plan' && u.command.authority.planId === id;
const authority = (id: number): CommandAuthority => ({ kind: 'plan', planId: id });
const ready = (u: Unit) => u.organization >= 35 && u.supply >= 35;
const availableForPlan = (u: Unit, id: number) =>
    owns(u, id) || !u.command || u.command.authority.kind === 'ai';
const validColor = (color: PlanColor) =>
    typeof color === 'number'
        ? Number.isInteger(color) && color >= 0 && color <= 0xffffff
        : typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
const provinceIndexes = new WeakMap<World['provinces'], Map<number, World['provinces'][number]>>();
function provinceIndex(w: World) {
    let index = provinceIndexes.get(w.provinces);
    if (!index || index.size !== w.provinces.length) {
        index = new Map(w.provinces.map((p) => [p.id, p]));
        provinceIndexes.set(w.provinces, index);
    }
    return index;
}
function geometryReason(w: World, tag: string, intent: PlanIntent, requireBorder = true): string {
    const ps = provinceIndex(w);
    if (!intent.front.length || new Set(intent.front).size !== intent.front.length)
        return 'Choose a connected friendly front or area';
    const front = new Set(intent.front);
    for (const id of front) {
        const p = ps.get(id);
        if (!p || p.terrain === 'sea' || !friendly(w, tag, p.controller))
            return 'Front no longer friendly';
        if (
            requireBorder &&
            intent.stance === 'attack' &&
            !p.neighbors.some((n) => {
                const q = ps.get(n);
                return q && q.terrain !== 'sea' && !friendly(w, tag, q.controller);
            })
        )
            return 'Offensive front must border non-friendly land';
    }
    const visited = new Set([intent.front[0]]),
        queue = [intent.front[0]];
    for (let i = 0; i < queue.length; i++)
        for (const n of ps.get(queue[i])!.neighbors)
            if (front.has(n) && !visited.has(n)) {
                visited.add(n);
                queue.push(n);
            }
    if (visited.size !== front.size) return 'Front must be contiguous';
    if (
        (intent.stance === 'attack' && !intent.objectives.length) ||
        new Set(intent.objectives).size !== intent.objectives.length ||
        intent.objectives.some((id) => !ps.has(id) || ps.get(id)!.terrain === 'sea')
    )
        return 'Choose legal land objectives';
    return '';
}
export interface PlanPreview {
    valid: boolean;
    reason: string;
    ready: number;
    total: number;
    controlled: number;
    canExecute: boolean;
    executionReason: string;
}
function findPlan(w: World, tag: string, id: number): OperationalPlan | undefined {
    return w.plans?.plans.find((p) => p.id === id && p.tag === tag);
}
function members(
    w: World,
    tag: string,
    intent: PlanIntent,
    byId = new Map(w.units.map((u) => [u.id, u])),
): Unit[] {
    return intent.unitIds.flatMap((id) => {
        const u = byId.get(id);
        return u && u.tag === tag && belongsToGroup(w, u, intent.ownerId, byId) ? [u] : [];
    });
}
function offensiveReason(w: World, tag: string, p: PlanIntent): string {
    if (p.stance !== 'attack') return '';
    const targets = p.objectives.map((id) => provinceIndex(w).get(id));
    return targets.some(
        (q) => !q || (!friendly(w, tag, q.controller) && !atWar(w, tag, q.controller)),
    )
        ? 'Offensive objective requires legal hostility'
        : '';
}
function pendingObjectives(w: World, p: OperationalPlan): number[] {
    return p.objectives.filter((id) => {
        const q = provinceIndex(w).get(id);
        return q && !friendly(w, p.tag, q.controller);
    });
}
/** Pure preview: friendly readiness, public control and legal routes only. */
export function previewPlan(
    w: World,
    tag: string,
    intent: PlanIntent,
    existingId?: number,
): PlanPreview {
    const units = members(w, tag, intent);
    const existing = existingId === undefined ? undefined : findPlan(w, tag, existingId);
    let reason = '';
    if (
        !intent.name.trim() ||
        !['attack', 'defend'].includes(intent.stance) ||
        (intent.color !== undefined && !validColor(intent.color))
    )
        reason = 'Invalid plan';
    else if (
        !ownCommandGroup(w, tag, intent.ownerId) ||
        !intent.unitIds.length ||
        units.length !== intent.unitIds.length ||
        new Set(intent.unitIds).size !== units.length
    )
        reason = 'Select own living formations in the owning group';
    else if (
        w.plans?.plans.some(
            (p) =>
                p.status !== 'complete' &&
                p.id !== existingId &&
                p.unitIds.some((id) => intent.unitIds.includes(id)),
        )
    )
        reason = 'Formation already assigned to another plan';
    else if (units.some((u) => carrierReserved(w, u.id)))
        reason = 'Formation reserved for transport';
    else reason = geometryReason(w, tag, intent, existing?.status !== 'executing');
    const controlled =
        existingId === undefined
            ? units.filter((u) => !u.command || u.command.authority.kind === 'ai')
            : units.filter((u) => owns(u, existingId));
    const count = controlled.filter(
        (u) => ready(u) && intent.front.includes(u.province) && !u.order.length,
    ).length;
    const executionReason =
        reason ||
        offensiveReason(w, tag, intent) ||
        (!controlled.length || count !== controlled.length || existing?.status !== 'ready'
            ? 'Awaiting preparation'
            : intent.stance === 'attack' &&
                !allocations(w, existing, controlled, pendingObjectives(w, existing), false, true)
              ? 'No legal route to objective'
              : '');
    return {
        valid: !reason,
        reason,
        ready: count,
        total: units.length,
        controlled: controlled.length,
        canExecute: !executionReason,
        executionReason,
    };
}
export function createPlan(w: World, tag: string, intent: PlanIntent): OperationalPlan | undefined {
    if (!previewPlan(w, tag, intent).valid) return;
    const state = ensurePlans(w);
    const p: OperationalPlan = {
        ...intent,
        name: intent.name.trim(),
        id: state.nextPlanId++,
        tag,
        unitIds: [...intent.unitIds].sort((a, b) => a - b),
        front: [...intent.front],
        objectives: [...intent.objectives],
        color: intent.color ?? 0xffc857,
        status: 'draft',
        reason: '',
    };
    state.plans.push(p);
    return p;
}
function cancelOwned(w: World, p: OperationalPlan, release: boolean): void {
    for (const u of w.units)
        if (owns(u, p.id)) {
            if (release) clearUnitCommand(u);
            else holdUnitCommand(u, 'complete');
        }
}
function block(w: World, p: OperationalPlan, reason: string): void {
    p.status = 'blocked';
    p.reason = reason;
    cancelOwned(w, p, false);
}
export function removePlan(w: World, tag: string, id: number): boolean {
    const p = findPlan(w, tag, id);
    if (!p || !w.plans) return false;
    cancelOwned(w, p, true);
    w.plans.plans = w.plans.plans.filter((q) => q !== p);
    return true;
}
export function pausePlan(w: World, tag: string, id: number): boolean {
    const p = findPlan(w, tag, id);
    if (!p || !['preparing', 'ready', 'executing', 'blocked'].includes(p.status)) return false;
    cancelOwned(w, p, false);
    p.status = 'paused';
    p.reason = '';
    return true;
}
/** Reassigning or losing a unit/owner invalidates plan authority at the command boundary. */
export function reconcilePlanMembership(w: World): void {
    const plans = w.plans?.plans ?? [];
    const byId = new Map(w.units.map((u) => [u.id, u]));
    const memberships = new Map<number, Set<number>>();
    for (const p of plans) {
        if (p.status === 'complete') continue;
        const eligible = new Set(members(w, p.tag, p, byId).map((u) => u.id));
        memberships.set(p.id, eligible);
        p.unitIds = p.unitIds.filter((id) => eligible.has(id));
        if (!eligible.size || !ownCommandGroup(w, p.tag, p.ownerId))
            block(w, p, 'Owning group or assigned formations unavailable');
    }
    for (const u of w.units) {
        const owner = u.command?.authority;
        if (owner?.kind === 'plan' && !memberships.get(owner.planId)?.has(u.id))
            clearUnitCommand(u);
    }
}
export function updatePlan(w: World, tag: string, id: number, intent: PlanIntent): boolean {
    const p = findPlan(w, tag, id);
    if (
        !p ||
        !['draft', 'paused', 'blocked'].includes(p.status) ||
        !previewPlan(w, tag, intent, id).valid
    )
        return false;
    for (const u of w.units) if (owns(u, id) && !intent.unitIds.includes(u.id)) clearUnitCommand(u);
    p.name = intent.name.trim();
    p.ownerId = intent.ownerId;
    p.unitIds = [...intent.unitIds].sort((a, b) => a - b);
    p.front = [...intent.front];
    p.objectives = [...intent.objectives];
    p.stance = intent.stance;
    p.color = intent.color ?? p.color;
    p.reason = '';
    if (p.status !== 'draft') p.status = 'paused';
    return true;
}
export function replacePlanUnits(w: World, tag: string, id: number, unitIds: number[]): boolean {
    const p = findPlan(w, tag, id);
    return !!p && updatePlan(w, tag, id, { ...p, unitIds });
}
/** Explicitly returns a manually overridden formation to its assigned plan. */
export function returnToPlan(w: World, tag: string, id: number, unitId: number): boolean {
    const p = findPlan(w, tag, id);
    const u = p && members(w, tag, p).find((u) => u.id === unitId);
    if (!p || !u || p.status === 'complete' || carrierReserved(w, unitId)) return false;
    if (owns(u, id)) return true;
    if (u.command?.authority.kind === 'plan') return false;
    setUnitCommand(u, authority(id), { kind: 'hold', reason: 'complete' });
    return true;
}
interface Assignment {
    unit: Unit;
    route: number[];
}
/** Compute the entire allocation before issuing any order. Keep existing destinations to avoid churn. */
function allocations(
    w: World,
    p: OperationalPlan,
    units: Unit[],
    targets: number[],
    friendlyOnly: boolean,
    reset: boolean,
): Assignment[] | undefined {
    const loads = new Map(targets.map((id) => [id, 0]));
    const assignments: Assignment[] = [];
    if (!targets.length) return assignments;
    // At execution, every objective must be reachable by at least one assigned
    // formation; otherwise a seemingly valid plan can never finish.
    if (
        !friendlyOnly &&
        reset &&
        targets.some((target) =>
            units.every((u) => previewMove(w, p.tag, u.id, target) === undefined),
        )
    )
        return;
    if (!reset) {
        for (const u of units) {
            const destination = u.order.at(-1) ?? u.province;
            if (loads.has(destination) && (!u.order.length || ready(u)))
                loads.set(destination, loads.get(destination)! + 1);
        }
    }
    for (const u of units) {
        if (!ready(u)) {
            if (reset || u.order.length) assignments.push({ unit: u, route: [] });
            continue;
        }
        if (!reset && targets.includes(u.order.at(-1) ?? u.province)) continue;
        const routes = targets
            .flatMap((target) => {
                const route = previewMove(w, p.tag, u.id, target, friendlyOnly);
                return route === undefined ? [] : [{ target, route }];
            })
            .sort(
                (a, b) =>
                    loads.get(a.target)! - loads.get(b.target)! ||
                    a.route.length - b.route.length ||
                    a.target - b.target,
            );
        const chosen = routes[0];
        if (!chosen) return;
        assignments.push({ unit: u, route: chosen.route });
        loads.set(chosen.target, loads.get(chosen.target)! + 1);
    }
    return assignments;
}
function commitAssignments(
    p: OperationalPlan,
    assignments: Assignment[],
    friendlyOnly: boolean,
): void {
    for (const { unit, route } of assignments)
        setUnitCommand(
            unit,
            authority(p.id),
            route.length ? { kind: 'move', friendlyOnly } : { kind: 'hold', reason: 'complete' },
            route,
        );
}
function routeStillLegal(w: World, u: Unit, friendlyOnly: boolean): boolean {
    return movementRouteLegal(w, u, u.order, friendlyOnly);
}

/** Save-boundary invariant: only active plans may carry physical movement. */
export function validPlanAuthority(w: World, u: Unit, p: OperationalPlan): boolean {
    if (
        p.tag !== u.tag ||
        p.status === 'complete' ||
        !p.unitIds.includes(u.id) ||
        !ownCommandGroup(w, p.tag, p.ownerId) ||
        !belongsToGroup(w, u, p.ownerId)
    )
        return false;
    const task = u.command?.task;
    if (!task) return false;
    if (task.kind === 'hold') return true;
    if (task.kind !== 'move' || !['preparing', 'executing'].includes(p.status)) return false;
    const offensive = p.status === 'executing' && p.stance === 'attack';
    const targets = offensive ? p.objectives : p.front;
    return (
        task.friendlyOnly === !offensive &&
        targets.includes(u.order.at(-1)!) &&
        routeStillLegal(w, u, !offensive) &&
        (!offensive || !offensiveReason(w, p.tag, p))
    );
}

function advancePlan(w: World, p: OperationalPlan, schedule: boolean): void {
    if (!['preparing', 'ready', 'executing'].includes(p.status)) return;
    const units = members(w, p.tag, p).filter((u) => owns(u, p.id));
    if (!units.length) {
        block(w, p, 'No formations under plan authority');
        return;
    }
    if (
        units.some(
            (u) =>
                u.command?.task.kind === 'hold' &&
                ['invalid', 'retreat'].includes(u.command.task.reason),
        )
    ) {
        block(w, p, 'Route invalid or formation forced to retreat');
        return;
    }
    const attacking = p.status === 'executing' && p.stance === 'attack';
    const geometry = geometryReason(w, p.tag, p, !attacking);
    if (geometry) {
        block(w, p, geometry);
        return;
    }
    if (attacking) {
        const reason = offensiveReason(w, p.tag, p);
        if (reason) {
            block(w, p, reason);
            return;
        }
        const objectives = pendingObjectives(w, p);
        if (!objectives.length) {
            cancelOwned(w, p, true);
            p.status = 'complete';
            p.reason = '';
            return;
        }
        // Stop obsolete objectives immediately; reassignment is bounded by the planning cadence.
        for (const u of units)
            if (u.order.length && !objectives.includes(u.order.at(-1)!))
                holdUnitCommand(u, 'complete');
        if (units.some((u) => !routeStillLegal(w, u, false))) {
            block(w, p, 'No legal route to objective');
            return;
        }
        for (const u of units) if (u.order.length && !ready(u)) holdUnitCommand(u, 'complete');
        if (schedule) {
            const assignments = allocations(w, p, units, objectives, false, false);
            if (!assignments) {
                block(w, p, 'No legal route to objective');
                return;
            }
            commitAssignments(p, assignments, false);
        }
        p.reason = units.some((u) => !ready(u))
            ? 'Some formations lack organization or supply'
            : '';
        return;
    }
    if (units.some((u) => !routeStillLegal(w, u, true))) {
        block(w, p, 'No friendly route to front');
        return;
    }
    if (schedule) {
        const assignments = allocations(w, p, units, p.front, true, false);
        if (!assignments) {
            block(w, p, 'No friendly route to front');
            return;
        }
        commitAssignments(p, assignments, true);
    }
    const positioned = units.every(
        (u) => p.front.includes(u.province) && !u.order.length && ready(u),
    );
    if (p.status !== 'executing') p.status = positioned ? 'ready' : 'preparing';
    p.reason = positioned ? '' : 'Awaiting positioning, organization or supply';
}
export function preparePlan(w: World, tag: string, id: number): boolean {
    const p = findPlan(w, tag, id);
    if (
        !p ||
        !['draft', 'paused', 'blocked', 'ready'].includes(p.status) ||
        !previewPlan(w, tag, p, id).valid
    )
        return false;
    const units = members(w, tag, p);
    const eligible = units.filter((u) => availableForPlan(u, p.id));
    if (!eligible.length) return false;
    const assignments = allocations(w, p, eligible, p.front, true, true);
    if (!assignments) return false;
    commitAssignments(p, assignments, true);
    p.status = 'preparing';
    p.reason = '';
    advancePlan(w, p, false);
    return true;
}
export function executePlan(w: World, tag: string, id: number): boolean {
    const p = findPlan(w, tag, id);
    if (!p || p.status !== 'ready' || offensiveReason(w, tag, p) || geometryReason(w, tag, p))
        return false;
    const units = members(w, tag, p).filter((u) => owns(u, id));
    if (
        !units.length ||
        !units.every((u) => ready(u) && p.front.includes(u.province) && !u.order.length)
    )
        return false;
    const targets = p.stance === 'attack' ? pendingObjectives(w, p) : p.front;
    if (targets.length) {
        const assignments = allocations(
            w,
            p,
            units,
            targets,
            p.stance === 'defend',
            p.stance === 'attack',
        );
        if (!assignments) return false;
        commitAssignments(p, assignments, p.stance === 'defend');
    }
    p.status = 'executing';
    p.reason = '';
    advancePlan(w, p, false);
    return true;
}
/** Revalidate without advancing time or issuing new movement (e.g. after peace). */
export function reconcilePlanOrders(w: World, schedule = false): void {
    reconcilePlanMembership(w);
    for (const p of [...(w.plans?.plans ?? [])].sort((a, b) => a.id - b.id))
        advancePlan(w, p, schedule);
}
/** Call before physical ticks. Reconcile ownership hourly; schedule paths on the daily cadence. */
export function hourlyPlans(w: World): void {
    reconcilePlanOrders(w, w.hour % 24 === 0);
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
