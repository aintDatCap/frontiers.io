import { convoyDeliveredCapacity, landSupplyPaths } from './logistics-network';
import {
    applyPersonnelDamage,
    commandRoot,
    recordCombatAttribution,
    type DamageAttribution,
} from './manpower';
import { releaseSiteCommitments } from './industry-establishments';
import { hasMilitaryAccess } from './campaign';
import { equipmentFamilyReadiness, equipmentReadiness, equipmentStats } from './equipment';
import {
    type World,
    type Unit,
    type Province,
    type CommandAuthority,
    activeOperations,
    carrierReserved,
    clearUnitCommand,
    holdUnitCommand,
    setUnitCommand,
} from './types';
import { ensureStrategy, type StrategyState } from './strategy';

// Original game balance values; not real-world combat estimates.
export const BRIGADES = [
    {
        id: 'infantry',
        name: 'Infantry',
        kind: 'land',
        width: 1,
        attack: 3,
        defense: 4,
        armor: 0,
        piercing: 2,
        group: 'infantry',
    },
    {
        id: 'armor',
        name: 'Armor',
        kind: 'land',
        width: 2,
        attack: 6,
        defense: 5,
        armor: 7,
        piercing: 7,
        group: 'armor',
    },
    {
        id: 'motorized',
        name: 'Motorized',
        kind: 'land',
        width: 1,
        attack: 3.5,
        defense: 3,
        armor: 0,
        piercing: 2,
        group: 'infantry',
    },
    {
        id: 'artillery',
        name: 'Artillery',
        kind: 'land',
        width: 0,
        attack: 4.5,
        defense: 2,
        armor: 0,
        piercing: 2,
        group: 'artillery',
    },
    {
        id: 'militia',
        name: 'Militia',
        kind: 'land',
        width: 1,
        attack: 1.5,
        defense: 2,
        armor: 0,
        piercing: 1,
        group: 'infantry',
    },
    {
        id: 'mountain',
        name: 'Mountain Infantry',
        kind: 'land',
        width: 1,
        attack: 3,
        defense: 4,
        armor: 0,
        piercing: 2,
        group: 'infantry',
    },
    {
        id: 'engineer',
        name: 'Engineer',
        kind: 'land',
        width: 0,
        attack: 1,
        defense: 3,
        armor: 0,
        piercing: 1,
        group: 'support',
    },
    {
        id: 'anti_tank',
        name: 'Anti-Tank',
        kind: 'land',
        width: 0,
        attack: 2,
        defense: 3,
        armor: 0,
        piercing: 8,
        group: 'anti_tank',
    },
    {
        id: 'cavalry',
        name: 'Cavalry',
        kind: 'land',
        width: 1,
        attack: 2.5,
        defense: 2.5,
        armor: 0,
        piercing: 1,
        group: 'mobile',
    },
    {
        id: 'paratrooper',
        name: 'Paratrooper',
        kind: 'land',
        width: 1,
        attack: 3,
        defense: 3,
        armor: 0,
        piercing: 2,
        group: 'infantry',
    },
    {
        id: 'marine',
        name: 'Marine',
        kind: 'land',
        width: 1,
        attack: 3.5,
        defense: 3.5,
        armor: 0,
        piercing: 2,
        group: 'infantry',
    },
    {
        id: 'mechanized',
        name: 'Mechanized Infantry',
        kind: 'land',
        width: 1,
        attack: 5,
        defense: 4,
        armor: 2,
        piercing: 4,
        group: 'infantry',
    },
    {
        id: 'light_armor',
        name: 'Light Armor',
        kind: 'land',
        width: 2,
        attack: 4.5,
        defense: 3,
        armor: 4,
        piercing: 4,
        group: 'armor',
    },
    {
        id: 'heavy_armor',
        name: 'Heavy Armor',
        kind: 'land',
        width: 2,
        attack: 8,
        defense: 7,
        armor: 11,
        piercing: 10,
        group: 'armor',
    },
    {
        id: 'garrison',
        name: 'Garrison',
        kind: 'land',
        width: 1,
        attack: 1.5,
        defense: 5,
        armor: 0,
        piercing: 1,
        group: 'infantry',
    },
    {
        id: 'anti_air',
        name: 'Anti-Air',
        kind: 'land',
        width: 0,
        attack: 1,
        defense: 2,
        armor: 0,
        piercing: 3,
        group: 'support',
    },
    {
        id: 'rocket_artillery',
        name: 'Rocket Artillery',
        kind: 'land',
        width: 0,
        attack: 5,
        defense: 2,
        armor: 0,
        piercing: 2,
        group: 'artillery',
    },
    {
        id: 'tank_destroyer',
        name: 'Tank Destroyer',
        kind: 'land',
        width: 0,
        attack: 3,
        defense: 4,
        armor: 3,
        piercing: 9,
        group: 'anti_tank',
    },
    {
        id: 'transport_plane',
        name: 'Transport Aircraft',
        kind: 'air',
        width: 0,
        attack: 0,
        defense: 1,
        armor: 0,
        piercing: 0,
        group: 'air',
    },
    {
        id: 'cas',
        name: 'Close Air Support',
        kind: 'air',
        width: 0,
        attack: 5,
        defense: 2,
        armor: 0,
        piercing: 0,
        group: 'air',
    },
    {
        id: 'strategic_bomber',
        name: 'Strategic Bomber',
        kind: 'air',
        width: 0,
        attack: 7,
        defense: 2,
        armor: 0,
        piercing: 0,
        group: 'air',
    },
    {
        id: 'naval_bomber',
        name: 'Naval Bomber',
        kind: 'air',
        width: 0,
        attack: 5,
        defense: 2,
        armor: 0,
        piercing: 0,
        group: 'air',
    },
    {
        id: 'carrier',
        name: 'Aircraft Carrier',
        kind: 'naval',
        width: 0,
        attack: 7,
        defense: 5,
        armor: 0,
        piercing: 0,
        group: 'naval',
    },
    {
        id: 'transport_ship',
        name: 'Transport Flotilla',
        kind: 'naval',
        width: 0,
        attack: 0,
        defense: 1,
        armor: 0,
        piercing: 0,
        group: 'naval',
    },
    {
        id: 'fighter',
        name: 'Fighter',
        kind: 'air',
        width: 0,
        attack: 4,
        defense: 4,
        armor: 0,
        piercing: 0,
        group: 'air',
    },
    {
        id: 'bomber',
        name: 'Bomber',
        kind: 'air',
        width: 0,
        attack: 5,
        defense: 2,
        armor: 0,
        piercing: 0,
        group: 'air',
    },
    {
        id: 'destroyer',
        name: 'Destroyer',
        kind: 'naval',
        width: 0,
        attack: 3,
        defense: 3,
        armor: 0,
        piercing: 0,
        group: 'naval',
    },
    {
        id: 'cruiser',
        name: 'Cruiser',
        kind: 'naval',
        width: 0,
        attack: 5,
        defense: 5,
        armor: 0,
        piercing: 0,
        group: 'naval',
    },
    {
        id: 'battleship',
        name: 'Battleship',
        kind: 'naval',
        width: 0,
        attack: 8,
        defense: 7,
        armor: 0,
        piercing: 0,
        group: 'naval',
    },
    {
        id: 'submarine',
        name: 'Submarine',
        kind: 'naval',
        width: 0,
        attack: 4,
        defense: 2,
        armor: 0,
        piercing: 0,
        group: 'naval',
    },
    {
        id: 'hq',
        name: 'Headquarters',
        kind: 'hq',
        width: 0,
        attack: 0.5,
        defense: 1,
        armor: 0,
        piercing: 0,
        group: 'support',
    },
] as const;
const brigades = new Map<string, (typeof BRIGADES)[number]>(BRIGADES.map((b) => [b.id, b]));
const clamp = (n: number) => Math.max(0, Math.min(100, n));
const hostile = (w: World, a: string, b: string) =>
    a !== b && w.wars.includes([a, b].sort().join(':'));
const friendly = (w: World, a: string, b: string) =>
    a === b || (!!w.nations[b] && hasMilitaryAccess(w, a, b));
const land = (u: Unit) => u.kind === 'land' || u.kind === 'hq';
const domain = (u: Unit) => (land(u) ? 'land' : (u.kind as 'air' | 'naval'));
// Province objects are stable during a campaign; replacement of the array (load/new
// world) creates a fresh index. Changes to controllers/infrastructure remain visible.
const maps = new WeakMap<Province[], Map<number, Province>>();
const map = (w: World) => {
    let index = maps.get(w.provinces);
    if (!index || index.size !== w.provinces.length) {
        index = new Map(w.provinces.map((p) => [p.id, p]));
        maps.set(w.provinces, index);
    }
    return index;
};
function allowed(w: World, u: Unit, p: Province, final: boolean): boolean {
    if (land(u))
        return (
            p.terrain !== 'sea' &&
            (friendly(w, u.tag, p.controller) || hostile(w, u.tag, p.controller))
        );
    if (u.kind === 'naval')
        return p.terrain === 'sea' || (p.port > 0 && friendly(w, u.tag, p.controller));
    return !final || (p.airbase > 0 && friendly(w, u.tag, p.controller));
}
/** Pure route preview; no hidden enemy formations participate in feasibility. */
export function previewMove(
    w: World,
    tag: string,
    unitId: number,
    target: number,
    friendlyOnly = false,
): number[] | undefined {
    const u = w.units.find((x) => x.id === unitId && x.tag === tag && x.strength > 0),
        ps = map(w);
    if (!u || !ps.has(target) || !ps.has(u.province) || carrierReserved(w, unitId)) return;
    if (target === u.province) return [];
    const legal = (p: Province, final: boolean) =>
        allowed(w, u, p, final) && (!friendlyOnly || friendly(w, u.tag, p.controller));
    if (!legal(ps.get(target)!, true)) return;
    const prev = new Map<number, number>([[u.province, u.province]]),
        q = [u.province];
    for (let i = 0; i < q.length && !prev.has(target); i++) {
        for (const n of [...ps.get(q[i])!.neighbors].sort((a, b) => a - b)) {
            const p = ps.get(n);
            if (!p || prev.has(n) || !legal(p, n === target)) continue;
            prev.set(n, q[i]);
            q.push(n);
        }
    }
    if (!prev.has(target)) return;
    const route: number[] = [];
    for (let n = target; n !== u.province; n = prev.get(n)!) route.push(n);
    return route.reverse();
}
export interface MovePreview {
    orders: { unitId: number; route: number[] }[];
    rejected: number[];
}
export function previewOrders(
    w: World,
    tag: string,
    unitIds: readonly number[],
    target: number,
): MovePreview {
    const orders: MovePreview['orders'] = [],
        rejected: number[] = [];
    for (const id of new Set(unitIds)) {
        const route = previewMove(w, tag, id, target);
        if (route === undefined) rejected.push(id);
        else orders.push({ unitId: id, route });
    }
    return { orders, rejected };
}
/** Revalidate the actual queued route without replacing progress or authority. */
export function movementRouteLegal(
    w: World,
    u: Unit,
    route: readonly number[],
    friendlyOnly = false,
): boolean {
    const ps = map(w);
    let previous = ps.get(u.province);
    if (!previous) return false;
    const seen = new Set([u.province]);
    for (let i = 0; i < route.length; i++) {
        const p = ps.get(route[i]);
        if (
            !p ||
            seen.has(p.id) ||
            !previous.neighbors.includes(p.id) ||
            !allowed(w, u, p, i === route.length - 1) ||
            (friendlyOnly && !friendly(w, u.tag, p.controller))
        )
            return false;
        seen.add(p.id);
        previous = p;
    }
    return true;
}
export function reconcileMovementOrders(w: World): void {
    for (const u of w.units) {
        const task = u.command?.task;
        if (task?.kind === 'move' && !movementRouteLegal(w, u, u.order, task.friendlyOnly))
            holdUnitCommand(u, 'invalid');
    }
}
/** Route producers (including AI) share the same legality and authority boundary. */
export function issueMovementRoute(
    w: World,
    tag: string,
    unitId: number,
    route: readonly number[],
    authority: CommandAuthority,
    friendlyOnly = false,
): boolean {
    const u = w.units.find((x) => x.id === unitId && x.tag === tag && x.strength > 0);
    const ps = map(w);
    if (!u || carrierReserved(w, unitId) || !ps.has(u.province)) return false;
    if (
        authority.kind !== 'manual' &&
        u.command &&
        (u.command.authority.kind === 'manual' ||
            (u.command.authority.kind === 'plan' &&
                (authority.kind !== 'plan' || authority.planId !== u.command.authority.planId)))
    )
        return false;
    if (!movementRouteLegal(w, u, route, friendlyOnly)) return false;
    setUnitCommand(
        u,
        authority,
        route.length ? { kind: 'move', friendlyOnly } : { kind: 'hold', reason: 'complete' },
        route,
    );
    return true;
}
export function issueOrders(
    w: World,
    tag: string,
    unitIds: readonly number[],
    target: number,
): boolean {
    const preview = previewOrders(w, tag, unitIds, target);
    if (!preview.orders.length || preview.rejected.length) return false;
    for (const { unitId, route } of preview.orders) {
        const u = w.units.find((x) => x.id === unitId)!;
        setUnitCommand(
            u,
            { kind: 'manual' },
            route.length
                ? { kind: 'move', friendlyOnly: false }
                : { kind: 'hold', reason: 'manual' },
            route,
        );
    }
    return true;
}
export function issueOrder(w: World, unitId: number, target: number, tag = w.player): boolean {
    return issueOrders(w, tag, [unitId], target);
}
export function haltUnits(w: World, tag: string, unitIds: readonly number[]): boolean {
    const units = [...new Set(unitIds)].map((id) =>
        w.units.find((u) => u.id === id && u.tag === tag && u.strength > 0),
    );
    if (!units.length || units.some((u) => !u || carrierReserved(w, u.id))) return false;
    for (const u of units)
        if (u) setUnitCommand(u, { kind: 'manual' }, { kind: 'hold', reason: 'manual' });
    return true;
}
const terrain: Record<Province['terrain'], number> = {
    plains: 1,
    forest: 0.75,
    mountain: 0.45,
    urban: 0.65,
    desert: 0.8,
    jungle: 0.5,
    marsh: 0.5,
    sea: 1,
};
const motorized = (u: Unit) =>
    u.brigades.some(
        (b) =>
            b.includes('armor') ||
            b === 'motorized' ||
            b === 'mechanized' ||
            b === 'tank_destroyer',
    );
const stop = (u: Unit) => holdUnitCommand(u, 'invalid');
const level = (w: World, u: Unit, key: string) =>
    Math.min(20, Math.max(0, w.nations[u.tag]?.tech[key] ?? 0));
function command(u: Unit, ps: Map<number, Province>, units: Map<number, Unit>): number {
    const seen = new Set([u.id]);
    let parent = u.parent,
        bonus = 1;
    while (parent !== null && seen.size <= 5) {
        const h = units.get(parent);
        if (
            !h ||
            seen.has(h.id) ||
            h.kind !== 'hq' ||
            h.tag !== u.tag ||
            h.organization <= 0 ||
            h.strength <= 0
        )
            break;
        seen.add(h.id);
        const p = ps.get(u.province);
        if (p && (p.id === h.province || p.neighbors.includes(h.province))) bonus += 0.05;
        parent = h.parent;
    }
    return bonus;
}
interface Stats {
    width: number;
    attack: number;
    defense: number;
    armor: number;
    piercing: number;
    combinedArms: number;
}
function stats(w: World, u: Unit): Stats {
    let width = 0,
        attack = 0,
        defense = 0,
        armor = 0,
        piercing = 0;
    const groups = new Set<string>();
    for (const id of u.brigades) {
        const b = brigades.get(id);
        if (!b) {
            width += land(u) ? 1 : 0;
            attack += 2;
            defense += 2;
            continue;
        }
        const tech =
            b.kind === 'air'
                ? 'air'
                : b.kind === 'naval'
                  ? 'naval'
                  : b.group === 'armor'
                    ? 'armor'
                    : b.group === 'artillery'
                      ? 'artillery'
                      : b.group === 'anti_tank'
                        ? 'anti_tank'
                        : id === 'motorized' || id === 'mechanized'
                          ? 'mechanization'
                          : 'infantry';
        const bonus = 1 + 0.05 * level(w, u, tech);
        width += b.width;
        attack += b.attack * bonus;
        defense += b.defense * bonus;
        const primary =
            b.group === 'armor' ||
            b.group === 'artillery' ||
            b.group === 'anti_tank' ||
            id === 'mechanized' ||
            id === 'anti_air'
                ? id
                : 'rifle';
        const gearReady = equipmentFamilyReadiness(u, primary, w.nations[u.tag]);
        armor = Math.max(armor, b.armor ? (b.armor + 0.35 * level(w, u, 'armor')) * gearReady : 0);
        piercing = Math.max(
            piercing,
            b.piercing ? (b.piercing + 0.25 * level(w, u, tech)) * gearReady : 0,
        );
        groups.add(b.group);
    }
    const gear = equipmentStats(u, w.nations[u.tag]);
    return {
        width: land(u) ? Math.max(1, width) : 0,
        attack: (Math.max(0.5, attack) / 3) * gear.attack,
        defense: (Math.max(0.5, defense) / 3) * gear.defense,
        armor,
        piercing,
        combinedArms: groups.has('infantry')
            ? Math.min(0.2, Math.max(0, groups.size - 1) * 0.05)
            : 0,
    };
}
function effectiveness(
    w: World,
    u: Unit,
    s: Stats,
    p: Province,
    strategy: StrategyState,
    ps: Map<number, Province>,
    units: Map<number, Unit>,
    attacking: boolean,
): number {
    const weather = strategy.weather[p.id] ?? 'clear';
    const weatherFactor =
        weather === 'storm' ? 0.65 : weather === 'snow' ? 0.8 : weather === 'rain' ? 0.9 : 1;
    let terrainFactor = 1;
    if (land(u) && attacking) {
        terrainFactor = terrain[p.terrain];
        if (p.terrain === 'mountain' && u.brigades.includes('mountain'))
            terrainFactor = Math.max(0.8, terrainFactor);
        if ((p.terrain === 'marsh' || p.terrain === 'jungle') && u.brigades.includes('marine'))
            terrainFactor = Math.max(0.8, terrainFactor);
        if (u.brigades.includes('engineer')) terrainFactor = Math.min(1, terrainFactor + 0.12);
    }
    const skill = Math.min(10, Math.max(0, strategy.leaders[u.id]?.skill ?? 0));
    return (
        (((((attacking ? s.attack : s.defense) * clamp(u.strength)) / 100) *
            clamp(u.organization)) /
            100) *
        (0.25 + (0.75 * clamp(u.supply)) / 100) *
        (motorized(u) || !land(u) ? 0.25 + (0.75 * clamp(u.fuel)) / 100 : 1) *
        equipmentReadiness(u, w.nations[u.tag]) *
        command(u, ps, units) *
        (1 + clamp(u.experience) / 200) *
        (1 + 0.04 * skill + 0.025 * level(w, u, 'officer_training')) *
        (1 + s.combinedArms) *
        (1 +
            0.03 *
                level(
                    w,
                    u,
                    land(u)
                        ? 'land_doctrine'
                        : u.kind === 'air'
                          ? 'air_doctrine'
                          : 'naval_doctrine',
                )) *
        weatherFactor *
        terrainFactor *
        (land(u) && !attacking ? 1 + Math.max(0, p.fort) * 0.1 : 1)
    );
}
export interface BattleDetail {
    target: number;
    kind: 'land' | 'air' | 'naval';
    attackers: number[];
    defenders: number[];
    directions: number;
    width: number;
    attackerWidth: number;
    defenderWidth: number;
    attackerFront: number[];
    defenderFront: number[];
    attackerReserves: number[];
    defenderReserves: number[];
    reserveCount: number;
    attackerStacking: number;
    defenderStacking: number;
}
type BattleWorld = World & { battles?: BattleDetail[] };
export function battleDetails(w: World): BattleDetail[] {
    return (w as BattleWorld).battles ?? [];
}
function front(us: Unit[], width: number, profiles: Map<number, Stats>) {
    let used = 0;
    const active: Unit[] = [],
        reserve: Unit[] = [];
    for (const u of us) {
        const size = profiles.get(u.id)!.width;
        if (width === 0 || used + size <= width || !active.length) {
            active.push(u);
            used += size;
        } else reserve.push(u);
    }
    return { active, reserve, used };
}
function stacking(count: number, limit: number) {
    return Math.max(0.25, 1 - Math.max(0, count - limit) * 0.05);
}
function indexUnits(us: Unit[]) {
    const at = new Map<number, Unit[]>();
    for (const u of us) {
        const group = at.get(u.province) ?? [];
        group.push(u);
        at.set(u.province, group);
    }
    return at;
}
function retreat(
    w: World,
    u: Unit,
    p: Province,
    ps: Map<number, Province>,
    at: Map<number, Unit[]>,
): void {
    const dest = [...p.neighbors]
        .sort((a, b) => a - b)
        .map((n) => ps.get(n))
        .find(
            (n) =>
                n &&
                ((u.kind === 'naval' && n.terrain === 'sea') || friendly(w, u.tag, n.controller)) &&
                allowed(w, u, n, true) &&
                !(at.get(n.id) ?? []).some(
                    (v) =>
                        v.province === n.id &&
                        hostile(w, u.tag, v.tag) &&
                        v.strength > 0 &&
                        domain(u) === domain(v),
                ),
        );
    holdUnitCommand(u, 'retreat');
    if (dest) {
        u.province = dest.id;
        u.organization = 10;
        const group = at.get(dest.id) ?? [];
        group.push(u);
        at.set(dest.id, group);
        w.log.push(u.name + ' retreated to ' + dest.name);
    } else {
        const captor =
            hostile(w, u.tag, p.controller) && w.nations[p.controller]
                ? p.controller
                : [p.id, ...p.neighbors]
                      .flatMap((id) =>
                          (at.get(id) ?? []).filter(
                              (v) =>
                                  v.province === id &&
                                  v.strength > 0 &&
                                  domain(v) === domain(u) &&
                                  hostile(w, u.tag, v.tag) &&
                                  (id === p.id || v.order[0] === p.id),
                          ),
                      )
                      .sort((a, b) => a.id - b.id)[0]?.tag;
        applyPersonnelDamage(w, u, 100, 'surrender', undefined, captor);
        w.log.push(u.name + ' surrendered');
    }
}
export function hourlyMilitary(w: World): void {
    const ps = map(w),
        strategy = ensureStrategy(w);
    const ordered = [...w.units].sort((a, b) => a.id - b.id).filter((u) => u.strength > 0);
    const at = indexUnits(ordered),
        units = new Map(ordered.map((u) => [u.id, u]));
    const ready = new Map<number, Unit[]>(),
        stationary: Unit[] = [];
    // Phase 1: advance movement without changing province occupancy.
    for (const u of ordered) {
        const p = ps.get(u.province);
        if (!p) continue;
        if (u.organization <= 0) {
            retreat(w, u, p, ps, at);
            continue;
        }
        if (u.order.length && (!u.command || u.command.task.kind === 'hold')) clearUnitCommand(u);
        const target = u.order[0];
        if (target === undefined) {
            stationary.push(u);
            continue;
        }
        const dest = ps.get(target);
        if (
            !dest ||
            !p.neighbors.includes(target) ||
            !allowed(w, u, dest, u.order.length === 1) ||
            (u.command?.task.kind === 'move' &&
                u.command.task.friendlyOnly &&
                !friendly(w, u.tag, dest.controller))
        ) {
            stop(u);
            continue;
        }
        const speed =
            u.kind === 'air'
                ? 35
                : u.kind === 'naval'
                  ? 15
                  : 8 * terrain[dest.terrain] * (0.3 + (0.7 * clamp(dest.infrastructure)) / 100);
        u.progress = Math.min(
            100,
            u.progress +
                speed *
                    equipmentStats(u, w.nations[u.tag]).speed *
                    (0.25 + 0.75 * equipmentReadiness(u, w.nations[u.tag])) *
                    (0.25 + (0.75 * clamp(u.supply)) / 100) *
                    (land(u) && !motorized(u) ? 1 : 0.25 + (0.75 * clamp(u.fuel)) / 100),
        );
        if (u.progress >= 100) {
            const group = ready.get(target) ?? [];
            group.push(u);
            ready.set(target, group);
        }
    }
    const profiles = new Map<number, Stats>();
    const profile = (u: Unit) => {
        let s = profiles.get(u.id);
        if (!s) {
            s = stats(w, u);
            profiles.set(u.id, s);
        }
        return s;
    };
    const attribution = new Map<number, Map<string, DamageAttribution>>();
    const damage = new Map<number, number>(),
        pinned = new Set<number>(),
        defending = new Set<number>(),
        engaged = new Set<number>();
    const battles: BattleDetail[] = [];
    // Phase 2: resolve every target against the same pre-damage state. A hostile
    // third party waits rather than sharing a side with its enemy.
    for (const [target, arrivals] of [...ready].sort((a, b) => a[0] - b[0])) {
        const p = ps.get(target)!;
        for (const kind of ['land', 'air', 'naval'] as const) {
            const candidates = arrivals.filter((u) => domain(u) === kind && u.strength > 0);
            if (!candidates.length) continue;
            const attackers: Unit[] = [];
            for (const u of candidates)
                if (attackers.every((v) => !hostile(w, u.tag, v.tag))) attackers.push(u);
            const defenders = (at.get(target) ?? [])
                .filter(
                    (v) =>
                        v.province === target &&
                        v.strength > 0 &&
                        v.organization > 0 &&
                        domain(v) === kind &&
                        attackers.some((u) => hostile(w, u.tag, v.tag)),
                )
                .sort((a, b) => a.id - b.id);
            if (!defenders.length) continue;
            // Only units hostile to the opposing side contribute firepower.
            const attacking = attackers.filter((u) =>
                defenders.some((v) => hostile(w, u.tag, v.tag)),
            );
            for (const u of [...attacking, ...defenders]) {
                profile(u);
                engaged.add(u.id);
            }
            for (const v of defenders) {
                pinned.add(v.id);
                defending.add(v.id);
            }
            const directions = new Set(attacking.map((u) => u.province)).size;
            const width = kind === 'land' ? 10 + 5 * Math.max(0, directions - 1) : 0;
            const af = front(attacking, width, profiles),
                df = front(defenders, width, profiles);
            const as = stacking(af.active.length, kind === 'land' ? 4 + 3 * (directions - 1) : 6),
                ds = stacking(df.active.length, kind === 'land' ? 4 + 3 * (directions - 1) : 6);
            function fire(from: Unit[], to: Unit[], factor: number, attack: boolean) {
                for (const u of from) {
                    const opponents = to.filter((v) => hostile(w, u.tag, v.tag));
                    if (!opponents.length) continue;
                    const s = profile(u),
                        power =
                            (effectiveness(w, u, s, p, strategy, ps, units, attack) * factor) /
                            opponents.length;
                    for (const v of opponents) {
                        const armor = profile(v).armor;
                        const hit = power * (armor > 0 && s.piercing < armor ? 0.55 : 1);
                        damage.set(v.id, (damage.get(v.id) ?? 0) + hit);
                        if (hit > 0) {
                            const sources =
                                attribution.get(v.id) ?? new Map<string, DamageAttribution>();
                            const key = u.tag + ':' + target;
                            const existing = sources.get(key);
                            if (existing) existing.weight += hit;
                            else
                                sources.set(key, {
                                    opponent: u.tag,
                                    province: target,
                                    weight: hit,
                                });
                            attribution.set(v.id, sources);
                        }
                    }
                }
            }
            fire(af.active, df.active, as, true);
            fire(df.active, af.active, ds, false);
            battles.push({
                target,
                kind,
                attackers: attacking.map((u) => u.id),
                defenders: defenders.map((u) => u.id),
                directions,
                width,
                attackerWidth: af.used,
                defenderWidth: df.used,
                attackerFront: af.active.map((u) => u.id),
                defenderFront: df.active.map((u) => u.id),
                attackerReserves: af.reserve.map((u) => u.id),
                defenderReserves: df.reserve.map((u) => u.id),
                reserveCount: af.reserve.length + df.reserve.length,
                attackerStacking: as,
                defenderStacking: ds,
            });
        }
    }
    // Phase 3: apply accumulated damage simultaneously, then deterministic retreats.
    for (const u of ordered) {
        const hit = damage.get(u.id) ?? 0;
        if (hit > 0) {
            const count = applyPersonnelDamage(w, u, hit * 0.3, 'combat', commandRoot(u, units));
            recordCombatAttribution(w, u, count, [...(attribution.get(u.id)?.values() ?? [])]);
        }
        if (engaged.has(u.id) && u.strength > 0) u.experience = clamp(u.experience + 0.025);
        u.organization = clamp(u.organization - hit * 1.5);
    }
    for (const u of ordered) {
        if (u.strength <= 0) {
            stop(u);
            continue;
        }
        if (u.organization <= 0 && engaged.has(u.id)) {
            const p = ps.get(u.province);
            if (p && defending.has(u.id)) retreat(w, u, p, ps, at);
            else {
                stop(u);
                u.organization = 10;
            }
        }
    }
    // Operations run immediately before this tick. Do not erase their damage
    // by granting normal resting recovery to formations under an active mission.
    const pressure = new Map<number, Unit[]>();
    for (const m of activeOperations(w)) {
        const source = units.get(m.unitId);
        if (
            m.mission !== 'bombing' ||
            m.remaining <= 0 ||
            !source ||
            source.strength <= 0 ||
            source.fuel <= 0
        )
            continue;
        const group = pressure.get(m.target) ?? [];
        group.push(source);
        pressure.set(m.target, group);
    }
    for (const u of stationary)
        if (
            u.strength > 0 &&
            !engaged.has(u.id) &&
            !(land(u) && (pressure.get(u.province) ?? []).some((v) => hostile(w, u.tag, v.tag)))
        )
            u.organization = clamp(u.organization + (u.supply / 100) * 0.25);
    // Phase 4: commit successful moves. Recheck occupancy and control because a
    // previously empty destination can receive mutually hostile arrivals.
    for (const [target, arrivals] of [...ready].sort((a, b) => a[0] - b[0])) {
        const dest = ps.get(target)!;
        for (const u of arrivals) {
            if (
                u.strength <= 0 ||
                u.organization <= 0 ||
                pinned.has(u.id) ||
                u.order[0] !== target ||
                u.progress < 100
            )
                continue;
            if (
                !allowed(w, u, dest, u.order.length === 1) ||
                (u.command?.task.kind === 'move' &&
                    u.command.task.friendlyOnly &&
                    !friendly(w, u.tag, dest.controller))
            ) {
                stop(u);
                continue;
            }
            const group = at.get(target) ?? [];
            if (
                group.some(
                    (v) =>
                        v.province === target &&
                        v.strength > 0 &&
                        hostile(w, u.tag, v.tag) &&
                        domain(u) === domain(v),
                )
            )
                continue;
            u.province = target;
            u.order.shift();
            u.progress = 0;
            if (!u.order.length && u.command?.task.kind === 'move') holdUnitCommand(u, 'complete');
            group.push(u);
            at.set(target, group);
            if (land(u) && hostile(w, u.tag, dest.controller)) {
                releaseSiteCommitments(w, dest, dest.controller);
                dest.controller = u.tag;
                w.log.push(u.tag + ' captured ' + dest.name);
            }
        }
    }
    (w as BattleWorld).battles = battles.filter(
        (b) =>
            b.attackers.some((id) => {
                const u = units.get(id);
                return !!u && u.strength > 0 && u.order[0] === b.target;
            }) &&
            b.defenders.some((id) => {
                const u = units.get(id);
                return !!u && u.strength > 0 && u.province === b.target;
            }),
    );
    w.units = w.units.filter((u) => u.strength > 0);
    // A formation cannot retain a destroyed headquarters at a save boundary.
    for (const u of w.units)
        if (u.parent !== null && (units.get(u.parent)?.strength ?? 0) <= 0) u.parent = null;
}
export function dailySupply(w: World): void {
    const byId = new Map(w.units.map((u) => [u.id, u]));
    const ps = map(w),
        reach = new Map<string, Set<number>>(),
        seaReach = new Map<string, Set<number>>();
    const strategy = ensureStrategy(w);
    const convoys = new Map<string, StrategyState['convoys']>();
    type Convoy = StrategyState['convoys'][number];
    const paths = new Map<string, Map<number, Convoy[]>>();
    const transit = new Map<string, Map<number, Convoy[]>>();
    const budgets = new Map<Convoy, number>();
    for (const c of strategy.convoys) {
        const group = convoys.get(c.tag) ?? [];
        group.push(c);
        budgets.set(c, convoyDeliveredCapacity(c));
        convoys.set(c.tag, group);
    }
    for (const p of w.provinces) p.supply = 0;
    for (const n of Object.values(w.nations)) {
        const path = landSupplyPaths(w, n, ps, convoys.get(n.tag) ?? []);
        const seen = new Set(path.keys());
        paths.set(n.tag, path);
        reach.set(n.tag, seen);
        for (const id of seen) {
            const p = ps.get(id)!;
            p.supply = Math.max(p.supply, clamp(p.infrastructure));
        }
        // Bounded sea transit range from every connected friendly port.
        const seas = new Set<number>(),
            queue: { id: number; distance: number }[] = [];
        const seaPaths = new Map<number, Convoy[]>();
        transit.set(n.tag, seaPaths);
        const maxRange = 12 + Math.min(8, Math.max(0, n.tech.naval ?? 0));
        const addSea = (id: number, distance: number, via: Convoy[]) => {
            if (!seas.has(id) && ps.get(id)?.terrain === 'sea') {
                seas.add(id);
                seaPaths.set(id, via);
                queue.push({ id, distance });
            }
        };
        for (const id of seen) {
            const p = ps.get(id)!;
            if (p.port > 0)
                for (const neighbor of p.neighbors) addSea(neighbor, 1, path.get(id) ?? []);
        }
        for (let i = 0; i < queue.length; i++) {
            const { id, distance } = queue[i];
            if (distance < maxRange)
                for (const neighbor of ps.get(id)!.neighbors)
                    addSea(neighbor, distance + 1, seaPaths.get(id) ?? []);
        }
        seaReach.set(n.tag, seas);
    }
    for (const u of [...w.units].sort((a, b) => a.id - b.id)) {
        if (u.strength <= 0) continue;
        const n = w.nations[u.tag],
            p = ps.get(u.province);
        const connected = !!(
            p &&
            (reach.get(u.tag)?.has(p.id) || (u.kind === 'naval' && seaReach.get(u.tag)?.has(p.id)))
        );
        const demand = Math.max(1, u.brigades.length);
        const via = paths.get(u.tag)?.get(u.province) ?? transit.get(u.tag)?.get(u.province) ?? [];
        const available = () => via.reduce((a, c) => Math.min(a, budgets.get(c) ?? 0), Infinity);
        const debit = (amount: number) => {
            for (const c of via) budgets.set(c, Math.max(0, (budgets.get(c) ?? 0) - amount));
        };
        const supplied =
            connected && n ? Math.min(demand, Math.max(0, n.resources.supplies), available()) : 0;
        debit(supplied);
        if (n) n.resources.supplies -= supplied;
        u.supply = clamp(u.supply - 15 + (30 * supplied) / demand);
        if (!land(u) || motorized(u)) {
            const fuel =
                connected && n ? Math.min(demand, Math.max(0, n.resources.fuel), available()) : 0;
            debit(fuel);
            if (n) n.resources.fuel -= fuel;
            u.fuel = clamp(u.fuel - 10 + (20 * fuel) / demand);
        }
        if (u.supply === 0) {
            u.organization = clamp(u.organization - 5);
            applyPersonnelDamage(w, u, 1, 'attrition', commandRoot(u, byId));
        }
    }
}
