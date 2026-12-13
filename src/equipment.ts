import type {
    EquipmentModel,
    IndustryState,
    ProductionLine,
    ProductionGoal,
    Recipe,
    Sector,
} from './industry-types';
import { MATERIALS, PRODUCTION_GOALS } from './industry-types';
import {
    addResource,
    allocateWork,
    availableCapacity,
    industry,
    allocateDockWork,
} from './industrial-core';
import {
    allocateNavalRefit,
    allocateNavalRepair,
    militaryHull,
    minimumHullPort,
} from './naval-equipment';
import { equipmentDemand, productionGoalNeed } from './industrial-ai';
import { reserveEquipmentShipment } from './strategy';
import { atWar, type Nation, type ProductionJob, type Unit, type World } from './types';

// All quantities are integer equipment items; work/material costs are normalized game units.
// Model stats are multipliers relative to the brigade's original balance profile.
type Gear = Record<string, number>;
type ModelStats = EquipmentModel['stats'];
const neutral: ModelStats = { attack: 1, defense: 1, speed: 1, reliability: 1, range: 1 };
const model = (
    family: string,
    name: string,
    sector: Sector,
    work: number,
    recipe: Recipe,
): EquipmentModel => ({
    id: family + '_1936',
    family,
    name,
    sector,
    work,
    recipe,
    stats: { ...neutral },
    provenance: 'Synthetic starting design (normalized balance)',
});
const starting = [
    model('rifle', 'Infantry equipment', 'armament', 0.025, {
        metal: 0.5,
        copper: 0.12,
        energy: 0.5,
    }),
    model('support', 'Support equipment', 'armament', 0.12, {
        metal: 0.6,
        copper: 0.15,
        rubber: 0.04,
        energy: 0.6,
    }),
    model('artillery', 'Field artillery', 'armament', 0.7, {
        metal: 0.8,
        rares: 0.12,
        energy: 0.7,
    }),
    model('anti_tank', 'Anti-tank gun', 'armament', 0.75, { metal: 0.8, rares: 0.18, energy: 0.7 }),
    model('anti_air', 'Anti-aircraft gun', 'armament', 0.85, {
        metal: 0.75,
        copper: 0.16,
        rares: 0.1,
        energy: 0.7,
    }),
    model('rocket_artillery', 'Rocket launcher', 'armament', 0.9, {
        metal: 0.65,
        oil: 0.12,
        copper: 0.1,
        energy: 0.8,
    }),
    model('truck', 'Motor transport', 'vehicle', 0.35, {
        metal: 0.65,
        rubber: 0.25,
        oil: 0.1,
        energy: 0.75,
    }),
    model('light_armor', 'Light tank', 'vehicle', 0.9, {
        metal: 0.9,
        rares: 0.18,
        rubber: 0.08,
        energy: 0.85,
    }),
    model('armor', 'Medium tank', 'vehicle', 1.4, {
        metal: 1.1,
        rares: 0.25,
        rubber: 0.08,
        energy: 1,
    }),
    model('heavy_armor', 'Heavy tank', 'vehicle', 2.2, {
        metal: 1.4,
        rares: 0.4,
        rubber: 0.08,
        energy: 1.2,
    }),
    model('mechanized', 'Mechanized carrier', 'vehicle', 0.9, {
        metal: 0.8,
        rares: 0.1,
        rubber: 0.2,
        energy: 0.85,
    }),
    model('tank_destroyer', 'Tank destroyer', 'vehicle', 1.2, {
        metal: 1,
        rares: 0.25,
        energy: 0.9,
    }),
    ...[
        ['fighter', 'Fighter', 1.6],
        ['cas', 'Close air support aircraft', 1.8],
        ['bomber', 'Tactical bomber', 2.5],
        ['strategic_bomber', 'Strategic bomber', 4.5],
        ['naval_bomber', 'Naval bomber', 2.8],
        ['transport_plane', 'Transport aircraft', 2.2],
    ].map(([id, name, cost]) =>
        model(String(id), String(name), 'aircraft', Number(cost), {
            aluminum: 0.8,
            copper: 0.18,
            oil: 0.12,
            rubber: 0.12,
            metal: 0.25,
            energy: 1,
        }),
    ),
    ...[
        ['destroyer', 'Destroyer', 65],
        ['cruiser', 'Cruiser', 140],
        ['battleship', 'Battleship', 320],
        ['carrier', 'Aircraft carrier', 350],
        ['submarine', 'Submarine', 55],
        ['transport_ship', 'Transport flotilla', 45],
        ['convoy', 'Merchant convoy', 12],
    ].map(([id, name, cost]) =>
        model(String(id), String(name), 'shipbuilding', Number(cost), {
            metal: 1.5,
            rares: 0.2,
            copper: 0.15,
            oil: 0.06,
            energy: 1.2,
        }),
    ),
];
const base = Object.fromEntries(starting.map((m) => [m.id, m]));
export const EQUIPMENT_CATALOG: Readonly<Record<string, EquipmentModel>> = {
    ...base,
    fighter_mixed: {
        ...base.fighter_1936,
        id: 'fighter_mixed',
        name: 'Mixed-construction fighter',
        work: 2,
        recipe: { aluminum: 0.3, metal: 0.3, copper: 0.2, oil: 0.2, rubber: 0.1, energy: 1.2 },
        stats: { ...neutral, speed: 0.9, reliability: 0.92, range: 0.95 },
        requires: { air: 2 },
        provenance: 'Mixed-material airframe design',
    },
    armor_alloy_saving: {
        ...base.armor_1936,
        id: 'armor_alloy_saving',
        name: 'Alloy-saving medium tank',
        work: 1.7,
        recipe: { metal: 1.3, rares: 0.08, rubber: 0.08, energy: 1.2 },
        stats: { ...neutral, defense: 0.92, reliability: 0.95 },
        requires: { armor: 2 },
        provenance: 'Alloy-saving manufacturing design',
    },
};

export const BRIGADE_EQUIPMENT: Readonly<Record<string, Readonly<Gear>>> = {
    infantry: { rifle: 2400, support: 80 },
    militia: { rifle: 1800 },
    mountain: { rifle: 2200, support: 100 },
    marine: { rifle: 2200, support: 120 },
    paratrooper: { rifle: 2000, support: 100 },
    garrison: { rifle: 1800, support: 50 },
    cavalry: { rifle: 2000, support: 50 },
    motorized: { rifle: 2200, truck: 300, support: 80 },
    mechanized: { rifle: 1800, mechanized: 180, support: 80 },
    armor: { armor: 90, truck: 100, rifle: 500 },
    light_armor: { light_armor: 90, truck: 80, rifle: 500 },
    heavy_armor: { heavy_armor: 70, truck: 120, rifle: 500 },
    tank_destroyer: { tank_destroyer: 45, truck: 50 },
    artillery: { artillery: 48, truck: 60 },
    rocket_artillery: { rocket_artillery: 48, truck: 60 },
    anti_tank: { anti_tank: 48, truck: 40 },
    anti_air: { anti_air: 48, truck: 40 },
    engineer: { rifle: 600, support: 160, truck: 40 },
    hq: { rifle: 350, support: 120, truck: 50 },
    fighter: { fighter: 40 },
    cas: { cas: 40 },
    bomber: { bomber: 40 },
    strategic_bomber: { strategic_bomber: 40 },
    naval_bomber: { naval_bomber: 40 },
    transport_plane: { transport_plane: 40 },
    destroyer: { destroyer: 1 },
    cruiser: { cruiser: 1 },
    battleship: { battleship: 1 },
    carrier: { carrier: 1 },
    submarine: { submarine: 1 },
    transport_ship: { transport_ship: 1 },
};
const integer = (q: number | undefined) =>
    Number.isFinite(q) ? Math.max(0, Math.floor(q ?? 0)) : 0;
const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const put = (gear: Gear, id: string, q: number) => {
    if (q > 0) gear[id] = integer(gear[id]) + q;
};
const take = (gear: Gear, id: string, q: number) => {
    const count = Math.min(integer(gear[id]), integer(q));
    if (count) gear[id] -= count;
    if (gear[id] === 0) delete gear[id];
    return count;
};
const lookup = (id: string, n?: Nation) => n?.industry?.models[id] ?? EQUIPMENT_CATALOG[id];
const familyOf = (id: string, n?: Nation) => lookup(id, n)?.family ?? id;
const sorted = (g: Gear) => Object.keys(g).sort();
const provinceIndexes = new WeakMap<World['provinces'], Map<number, World['provinces'][number]>>();
function provinceIndex(w: World) {
    let index = provinceIndexes.get(w.provinces);
    if (!index || index.size !== w.provinces.length) {
        index = new Map(w.provinces.map((p) => [p.id, p]));
        provinceIndexes.set(w.provinces, index);
    }
    return index;
}
export function equipmentRequirements(brigades: readonly string[]): Gear {
    const out: Gear = {};
    for (const brigade of brigades)
        for (const [family, q] of Object.entries(BRIGADE_EQUIPMENT[brigade] ?? { rifle: 1000 }))
            put(out, family, q);
    return out;
}
function heldByFamily(gear: Gear, n?: Nation): Gear {
    const held: Gear = {};
    for (const [id, q] of Object.entries(gear)) put(held, familyOf(id, n), integer(q));
    return held;
}
const allowed = (n: Nation, m: EquipmentModel) =>
    Object.entries(m.requires ?? {}).every(([id, level]) => (n.tech[id] ?? 0) >= level);
const score = (m: EquipmentModel) =>
    (m.stats.attack + m.stats.defense + m.stats.speed + m.stats.reliability + m.stats.range) / 5;
function eligibleStock(n: Nation, family: string): string[] {
    const s = industry(n);
    return sorted(s.inventory)
        .filter((id) => integer(s.inventory[id]) > 0 && s.models[id]?.family === family)
        .sort((a, b) => score(s.models[b]) - score(s.models[a]) || a.localeCompare(b));
}
function fill(n: Nation, gear: Gear, requirements: Gear, fraction = 1): boolean {
    const s = industry(n),
        held = heldByFamily(gear, n);
    let complete = true;
    for (const [family, count] of Object.entries(requirements)) {
        let need = Math.max(0, count - (held[family] ?? 0));
        if (!need) continue;
        let quota = Math.min(need, Math.max(1, Math.ceil(count * fraction)));
        for (const id of eligibleStock(n, family)) {
            const q = take(s.inventory, id, quota);
            put(gear, id, q);
            quota -= q;
            need -= q;
            if (!quota) break;
        }
        if (need) complete = false;
    }
    return complete;
}
function returnGear(n: Nation, gear: Gear): void {
    for (const id of sorted(gear))
        put(industry(n).inventory, id, take(gear, id, integer(gear[id])));
}
const targetValid = (q: number | null) => q === null || (Number.isSafeInteger(q) && q >= 0);
const controlledDock = (w: World, tag: string) =>
    w.provinces.some((p) => p.controller === tag && p.terrain !== 'sea' && p.port > 0);
export function queueLine(
    w: World,
    tag: string,
    modelId: string,
    capacity: number,
    target: number | null = null,
    goal: ProductionGoal = target !== null ? 'fixed-order' : 'continuous',
): boolean {
    const n = w.nations[tag];
    if (
        !n ||
        !Number.isFinite(capacity) ||
        capacity <= 0 ||
        !targetValid(target) ||
        !PRODUCTION_GOALS.includes(goal) ||
        (goal === 'fixed-order') !== (target !== null)
    )
        return false;
    const s = industry(n),
        m = s.models[modelId];
    if (
        !m ||
        militaryHull(m) ||
        !allowed(n, m) ||
        (m.sector === 'shipbuilding' && !controlledDock(w, tag))
    )
        return false;
    if (capacity > Math.max(s.installed[m.sector], s.effective[m.sector])) return false;
    s.lines.push({
        id: s.nextId++,
        model: modelId,
        goal,
        capacity,
        priority: 50,
        efficiency: 0.35,
        experience: 0,
        retool: 0,
        carry: 0,
        produced: 0,
        target,
        paused: false,
        locked: false,
        output: 0,
        bottleneck: '',
    });
    return true;
}
type LinePatch = Partial<
    Pick<ProductionLine, 'capacity' | 'priority' | 'target' | 'goal' | 'paused' | 'locked'>
>;
export function updateLine(w: World, tag: string, id: number, patch: LinePatch): boolean {
    const n = w.nations[tag];
    if (!n) return false;
    const s = industry(n),
        l = s.lines.find((x) => x.id === id);
    if (!l) return false;
    const m = s.models[l.model];
    if (!m) return false;
    if (
        patch.capacity !== undefined &&
        (!Number.isFinite(patch.capacity) ||
            patch.capacity < 0 ||
            patch.capacity > Math.max(s.installed[m.sector], s.effective[m.sector]))
    )
        return false;
    if (
        patch.priority !== undefined &&
        (!Number.isFinite(patch.priority) || patch.priority < 0 || patch.priority > 100)
    )
        return false;
    if (
        patch.target !== undefined &&
        (!targetValid(patch.target) || (patch.target !== null && patch.target < l.produced))
    )
        return false;
    const target = patch.target === undefined ? l.target : patch.target;
    const goal =
        patch.goal ??
        (patch.target !== undefined ? (target !== null ? 'fixed-order' : 'continuous') : l.goal);
    if (!PRODUCTION_GOALS.includes(goal) || (goal === 'fixed-order') !== (target !== null))
        return false;
    if (patch.paused !== undefined && typeof patch.paused !== 'boolean') return false;
    if (patch.locked !== undefined && typeof patch.locked !== 'boolean') return false;
    if (patch.capacity !== undefined) {
        if (patch.capacity > l.capacity)
            l.efficiency =
                (l.efficiency * l.capacity + 0.35 * (patch.capacity - l.capacity)) / patch.capacity;
        l.capacity = patch.capacity;
    }
    if (patch.priority !== undefined) l.priority = patch.priority;
    if (patch.target !== undefined) l.target = patch.target;
    l.goal = goal;
    if (patch.paused !== undefined) l.paused = patch.paused;
    if (patch.locked !== undefined) l.locked = patch.locked;
    return true;
}
export function cancelLine(w: World, tag: string, id: number): boolean {
    const n = w.nations[tag];
    if (!n) return false;
    const s = industry(n),
        i = s.lines.findIndex((l) => l.id === id);
    if (i < 0) return false;
    s.lines.splice(i, 1); // unfinished work is scrapped, not refunded
    return true;
}
export function switchLine(w: World, tag: string, id: number, modelId: string): boolean {
    const n = w.nations[tag];
    if (!n) return false;
    const s = industry(n),
        l = s.lines.find((x) => x.id === id),
        m = s.models[modelId];
    const old = l && s.models[l.model];
    if (
        !l ||
        !old ||
        !m ||
        old.sector !== m.sector ||
        militaryHull(m) ||
        !allowed(n, m) ||
        (m.sector === 'shipbuilding' && !controlledDock(w, tag))
    )
        return false;
    if (old.id === m.id) return true;
    const similar = old.family === m.family;
    l.model = m.id;
    l.efficiency = Math.max(0.15, l.efficiency * (similar ? 0.75 : 0.4));
    l.experience *= similar ? 0.7 : 0.25;
    l.retool = Math.max(1, l.capacity * (similar ? 3 : 8));
    // A switched line retains only the unfilled portion of its quantity contract.
    if (l.target !== null) l.target = Math.max(0, l.target - l.produced);
    l.carry = 0;
    l.produced = 0;
    l.output = 0;
    l.bottleneck = 'Retooling';
    return true;
}
export function initializeEquipment(w: World): void {
    const fresh = new Set<string>(),
        demand = new Map<string, Gear>();
    for (const n of Object.values(w.nations)) {
        const s = industry(n);
        if (!s.models.rifle_1936) fresh.add(n.tag);
        for (const m of Object.values(EQUIPMENT_CATALOG)) s.models[m.id] ??= structuredClone(m);
    }
    for (const u of w.units) {
        const n = w.nations[u.tag];
        if (!n) continue;
        const requirements = equipmentRequirements(u.brigades);
        const total = demand.get(u.tag) ?? {};
        demand.set(u.tag, total);
        for (const [family, q] of Object.entries(requirements)) put(total, family, q);
        if (u.equipment !== undefined) continue;
        u.equipment = {};
        if (!fresh.has(u.tag)) continue;
        const fraction = clamp(u.strength / 100);
        for (const [family, q] of Object.entries(requirements)) {
            // Reserve formations may hold less gear initially; their eventual gear target is full.
            const count = u.kind === 'naval' && fraction > 0 ? q : Math.round(q * fraction);
            put(u.equipment, family + '_1936', count);
        }
    }
    for (const tag of fresh) {
        const n = w.nations[tag],
            s = industry(n),
            total = demand.get(tag) ?? {};
        const bySector = new Map<Sector, EquipmentModel[]>();
        for (const m of starting) {
            // A one-time finite starting spare stock; no free spare hulls.
            if (m.sector !== 'shipbuilding')
                put(s.inventory, m.id, Math.floor((total[m.family] ?? 0) * 0.025));
            if (
                !militaryHull(m) &&
                ((total[m.family] ?? 0) > 0 || m.family === 'rifle' || m.family === 'convoy')
            ) {
                const list = bySector.get(m.sector) ?? [];
                list.push(m);
                bySector.set(m.sector, list);
            }
        }
        for (const [sector, models] of bySector) {
            const cap = Math.max(s.installed[sector], s.effective[sector]) * 0.8;
            if (cap <= 0) continue;
            const weight = (m: EquipmentModel) => Math.max(1, (total[m.family] ?? 0) * m.work);
            const sum = models.reduce((x, m) => x + weight(m), 0);
            for (const m of models) {
                if (
                    queueLine(
                        w,
                        tag,
                        m.id,
                        (cap * weight(m)) / sum,
                        null,
                        m.family === 'convoy' ? 'continuous' : 'meet-demand',
                    )
                ) {
                    const line = s.lines.at(-1);
                    if (line) line.efficiency = 0.55;
                }
            }
        }
    }
}
export function dailyProductionLines(
    w: World,
    n: Nation,
    units = w.units.filter((u) => u.tag === n.tag),
): void {
    const s = industry(n),
        demand = equipmentDemand(n, units, n.ai && n.tag !== w.player),
        familyStock = { ...demand.stock },
        dock =
            !s.lines.some((l) => s.models[l.model]?.sector === 'shipbuilding') ||
            controlledDock(w, n.tag);
    for (const l of [...s.lines].sort((a, b) => b.priority - a.priority || a.id - b.id)) {
        l.output = 0;
        const m = s.models[l.model];
        if (!m || militaryHull(m) || !allowed(n, m)) {
            l.bottleneck = 'Unavailable design';
            continue;
        }
        const needed = productionGoalNeed(l, m, demand, familyStock[m.family] ?? 0);
        if (l.paused || l.capacity <= 0 || needed <= 0 || (m.sector === 'shipbuilding' && !dock)) {
            l.bottleneck = l.paused
                ? 'Paused'
                : needed <= 0
                  ? 'Target reached'
                  : !dock && m.sector === 'shipbuilding'
                    ? 'No controlled port'
                    : 'Idle';
            l.efficiency = Math.max(0.15, l.efficiency - 0.001);
            l.experience = Math.max(0, l.experience - 0.001);
            continue;
        }
        if (l.retool > 0) {
            l.retool = Math.max(
                0,
                l.retool -
                    allocateWork(
                        n,
                        m.sector,
                        Math.min(l.capacity, l.retool),
                        { energy: 0.3, metal: 0.05 },
                        'Retooling ' + m.id,
                    ),
            );
            l.bottleneck = 'Retooling';
            continue;
        }
        const efficiency = clamp(l.efficiency, 0.15, 1);
        const requested = Math.min(
            l.capacity,
            (Math.max(0, needed - l.carry) * m.work) / efficiency,
        );
        let limit = Math.min(requested, availableCapacity(n, m.sector));
        let bottleneck = limit < requested ? 'Sector capacity' : '';
        for (const [key, rate] of Object.entries(m.recipe)) {
            if (rate <= 0) continue;
            const available =
                Object.entries(n.resources).find(([resource]) => resource === key)?.[1] ?? 0;
            if (available / rate < limit) {
                limit = Math.max(0, available / rate);
                bottleneck = key + ' shortage';
            }
        }
        const actual = allocateWork(n, m.sector, requested, m.recipe, 'Equipment ' + m.id);
        const progress = l.carry + (actual * efficiency) / m.work;
        const q = Math.min(needed, Math.floor(progress + 1e-9));
        l.carry = clamp(progress - q, 0, 1 - 1e-10);
        l.output = q;
        l.produced += q;
        put(s.inventory, m.id, q);
        familyStock[m.family] = (familyStock[m.family] ?? 0) + q;
        l.bottleneck =
            actual + 1e-8 < requested ? bottleneck || 'Capacity or material shortage' : '';
        if (actual > 0) {
            l.experience = clamp(l.experience + actual / Math.max(10, m.work * 100), 0, 1);
            l.efficiency = clamp(
                l.efficiency +
                    (0.012 + 0.001 * Math.min(5, n.tech.standardization ?? 0)) *
                        Math.min(1, actual / Math.max(0.001, l.capacity)) *
                        (1 - l.efficiency),
                0.15,
                1,
            );
        } else l.efficiency = Math.max(0.15, l.efficiency - 0.0005);
    }
}
export function acquireJobEquipment(
    w: World,
    n: Nation,
    j: ProductionJob,
    brigades: readonly string[],
): boolean {
    const requirements = equipmentRequirements(brigades);
    const naval = brigades.some((b) => EQUIPMENT_CATALOG[b + '_1936']?.sector === 'shipbuilding');
    if (
        naval &&
        !w.provinces.some(
            (p) =>
                p.id === j.province && p.controller === n.tag && p.port > 0 && p.terrain !== 'sea',
        )
    )
        return false;
    return fill(n, (j.equipment ??= {}), requirements);
}
export function equipCompletedUnit(u: Unit, j: ProductionJob): void {
    // Transfer ownership of the exact reservation, including mixed models; a repeat is a no-op.
    const gear = (u.equipment ??= {});
    if (!j.equipment) return;
    for (const id of sorted(j.equipment))
        put(gear, id, take(j.equipment, id, integer(j.equipment[id])));
}
export function refundJobEquipment(n: Nation, j: ProductionJob): void {
    if (j.equipment && n.industry) returnGear(n, j.equipment);
}
export function refundUnitEquipment(n: Nation, u: Unit): void {
    if (u.equipment && n.industry) returnGear(n, u.equipment);
}
export function reconcileUnitEquipment(n: Nation, u: Unit): void {
    if (!n.industry || !u.equipment) return;
    const needed = equipmentRequirements(u.brigades),
        remaining = { ...needed };
    for (const id of sorted(u.equipment)) {
        const family = familyOf(id, n),
            keep = Math.min(integer(u.equipment[id]), remaining[family] ?? 0);
        remaining[family] = (remaining[family] ?? 0) - keep;
        put(n.industry.inventory, id, take(u.equipment, id, integer(u.equipment[id]) - keep));
    }
    fill(n, u.equipment, needed);
}
export function equipmentReadiness(u: Unit, n?: Nation): number {
    const requirements = equipmentRequirements(u.brigades),
        held = heldByFamily(u.equipment ?? {}, n);
    const families = Object.keys(requirements);
    // Weight families equally so hundreds of rifles cannot mask missing armor/aircraft.
    return families.length
        ? families.reduce((sum, f) => sum + clamp((held[f] ?? 0) / requirements[f]), 0) /
              families.length
        : 1;
}
export function equipmentStats(u: Unit, n?: Nation): ModelStats {
    if (!u.equipment) return { ...neutral };
    const perFamily = new Map<string, { stats: ModelStats; count: number }>();
    for (const [id, q] of Object.entries(u.equipment)) {
        const m = lookup(id, n);
        if (!m || q <= 0) continue;
        let f = perFamily.get(m.family);
        if (!f) {
            f = { stats: { attack: 0, defense: 0, speed: 0, reliability: 0, range: 0 }, count: 0 };
            perFamily.set(m.family, f);
        }
        for (const key of Object.keys(neutral) as (keyof ModelStats)[])
            f.stats[key] += clamp(m.stats[key], 0.25, 2) * q;
        f.count += q;
    }
    const out = { ...neutral };
    if (!perFamily.size) return out;
    for (const key of Object.keys(neutral) as (keyof ModelStats)[])
        out[key] =
            [...perFamily.values()].reduce((sum, f) => sum + f.stats[key] / f.count, 0) /
            perFamily.size;
    return out;
}
type LossUnit = Unit & { equipmentLossCarry?: Gear };
type RepairState = IndustryState & {
    repairCarry?: Gear;
    capturedFromEnemy?: Gear;
    lostToCapture?: Gear;
};
/** Readiness for one required family, e.g. armor or anti-tank weapons. */
export function equipmentFamilyReadiness(u: Unit, family: string, n?: Nation): number {
    const required = equipmentRequirements(u.brigades)[family];
    if (!required) return 1;
    return clamp((heldByFamily(u.equipment ?? {}, n)[family] ?? 0) / required);
}
export function applyEquipmentDamage(
    w: World,
    u: Unit,
    percent: number,
    cause: 'combat' | 'attrition' | 'surrender',
    captor?: string,
): void {
    const n = w.nations[u.tag],
        gear = u.equipment;
    if (!n?.industry || !gear || !Number.isFinite(percent) || percent <= 0) return;
    const s: RepairState = n.industry,
        lossUnit: LossUnit = u,
        carries = (lossUnit.equipmentLossCarry ??= {});
    const enemy = captor && atWar(w, u.tag, captor) ? w.nations[captor] : undefined;
    const captured: RepairState | undefined = enemy?.industry;
    const terminal = cause === 'surrender' || percent >= u.strength;
    const friendly = u.supply > 0 && provinceIndex(w).get(u.province)?.controller === u.tag;
    for (const id of sorted(gear)) {
        const m = lookup(id, n),
            q = integer(gear[id]);
        const severity = cause === 'attrition' ? 0.45 : m?.sector === 'aircraft' ? 1.3 : 0.9;
        const fraction = clamp(
            ((percent / Math.max(1, u.strength)) * severity) / (m?.stats.reliability ?? 1),
        );
        const progress = q * fraction + (carries[id] ?? 0);
        const removed = terminal ? q : Math.min(q, Math.floor(progress));
        carries[id] = removed >= q ? 0 : clamp(progress - removed, 0, 1 - 1e-10);
        take(gear, id, removed);
        const damaged = !terminal && friendly ? Math.floor(removed * 0.4) : 0;
        // Only compatible known designs can be recovered by a documented captor.
        const seized =
            cause === 'surrender' &&
            captured?.models[id] &&
            m &&
            captured.models[id].family === m.family &&
            captured.models[id].work === m.work &&
            JSON.stringify(captured.models[id].recipe) === JSON.stringify(m.recipe) &&
            JSON.stringify(captured.models[id].stats) === JSON.stringify(m.stats)
                ? Math.floor(removed * 0.25)
                : 0;
        if (captured && seized > 0) {
            put(captured.damaged, id, seized);
            put((captured.capturedFromEnemy ??= {}), id, seized);
            put((s.lostToCapture ??= {}), id, seized);
        }
        put(s.damaged, id, damaged);
        put(s.losses, id, removed - damaged - seized);
    }
}
function repair(w: World, n: Nation, dock: boolean): void {
    const s: RepairState = industry(n),
        carries = (s.repairCarry ??= {});
    for (const id of sorted(s.damaged)) {
        const m = s.models[id],
            q = Math.max(
                0,
                integer(s.damaged[id]) -
                    s.maintenance
                        .filter((j) => j.kind === 'recycle' && j.model === id)
                        .reduce((a, j) => a + j.amount, 0),
            );
        if (!m || !q || (m.sector === 'shipbuilding' && !dock)) continue;
        const cost = Math.max(0.01, m.work * 0.3);
        const requested = Math.min(
            (q - (carries[id] ?? 0)) * cost,
            Math.max(0, s.effective[m.sector]) * 0.15,
        );
        const actual =
            m.sector === 'shipbuilding'
                ? allocateNavalRepair(w, n, m, requested)
                : allocateWork(n, m.sector, requested, m.recipe, 'Repair ' + id);
        const progress = (carries[id] ?? 0) + actual / cost;
        const fixed = Math.min(q, Math.floor(progress + 1e-9));
        carries[id] = fixed >= q ? 0 : clamp(progress - fixed, 0, 1 - 1e-10);
        take(s.damaged, id, fixed);
        put(s.inventory, id, fixed);
        put(s.recovered, id, fixed);
    }
}
export function recycleEquipment(n: Nation, modelId: string, amount: number): boolean {
    const s: RepairState = industry(n),
        m = s.models[modelId];
    if (!m || !Number.isSafeInteger(amount) || amount <= 0 || amount > integer(s.damaged[modelId]))
        return false;
    const work = Math.max(0.01, m.work * amount * 0.04);
    if (
        availableCapacity(n, 'civilian') < work ||
        n.resources.energy < work * 0.1 ||
        allocateWork(n, 'civilian', work, { energy: 0.1 }, 'Recycling ' + modelId) + 1e-8 < work
    )
        return false;
    take(s.damaged, modelId, amount);
    if (!s.damaged[modelId] && s.repairCarry) delete s.repairCarry[modelId];
    put(s.losses, modelId, amount);
    for (const key of MATERIALS) {
        const recovered =
            (m.recipe[key] ?? 0) *
            m.work *
            amount *
            (0.2 + 0.025 * clamp(n.tech.recycling ?? 0, 0, 4));
        if (recovered > 0) addResource(n, key, recovered, 'Recycling ' + modelId);
    }
    return true;
}
export function dailyEquipment(w: World, n: Nation, units: readonly Unit[]): void {
    const s = industry(n);
    const byId = new Map(w.units.map((u) => [u.id, u]));
    const provinces = provinceIndex(w);
    const priority = (u: Unit): number => {
        const seen = new Set<number>();
        let current: Unit | undefined = u;
        while (current && !seen.has(current.id) && current.tag === u.tag) {
            if (current.reinforcementPriority !== undefined) return current.reinforcementPriority;
            seen.add(current.id);
            current = current.parent === null ? undefined : byId.get(current.parent);
        }
        return 1;
    };
    runEquipmentOrders(w, n);
    repair(
        w,
        n,
        !Object.keys(s.damaged).some(
            (id) => s.damaged[id] > 0 && s.models[id]?.sector === 'shipbuilding',
        ) || controlledDock(w, n.tag),
    );
    for (const u of [...units]
        .filter((u) => u.tag === n.tag)
        .sort((a, b) => priority(b) - priority(a) || a.id - b.id)) {
        if (u.strength <= 0 || u.supply <= 0 || !u.equipment) continue;
        const p = provinces.get(u.province);
        if (!p || (u.kind === 'naval' && (p.controller !== n.tag || p.port <= 0))) continue;
        fill(
            n,
            u.equipment,
            equipmentRequirements(u.brigades),
            clamp(u.supply / 100) * (u.order.length ? 0.025 : 0.1),
        );
    }
}
export function refitUnit(w: World, id: number, modelId: string, amount: number): boolean {
    const u = w.units.find((v) => v.id === id),
        n = u && w.nations[u.tag];
    if (
        !u ||
        !n?.industry ||
        !u.equipment ||
        u.order.length ||
        !Number.isSafeInteger(amount) ||
        amount <= 0
    )
        return false;
    const s = n.industry,
        m = s.models[modelId],
        p = w.provinces.find((v) => v.id === u.province);
    if (
        !m ||
        !p ||
        p.controller !== n.tag ||
        u.supply <= 0 ||
        (m.sector === 'shipbuilding' && p.port <= 0) ||
        integer(s.inventory[modelId]) < amount
    )
        return false;
    const old = sorted(u.equipment).filter(
        (key) => key !== modelId && familyOf(key, n) === m.family,
    );
    if (old.reduce((sum, key) => sum + integer(u.equipment?.[key]), 0) < amount) return false;
    // Both designs already consumed their production work. Refit additionally consumes appropriate sector work and supplies.
    const cost = amount * Math.max(0.01, m.work * 0.05);
    if (availableCapacity(n, m.sector) < cost || n.resources.supplies < cost) return false;
    if (
        m.sector === 'shipbuilding'
            ? !allocateNavalRefit(w, n, p.id, m, amount)
            : allocateWork(n, m.sector, cost, { supplies: 1 }, 'Refit ' + modelId) + 1e-8 < cost
    )
        return false;
    let left = amount;
    for (const key of old) {
        const q = take(u.equipment, key, left);
        put(s.inventory, key, q);
        left -= q;
    }
    put(u.equipment, modelId, take(s.inventory, modelId, amount));
    u.organization = Math.max(0, u.organization - 10);
    return true;
}
export function procureEquipment(
    w: World,
    buyerTag: string,
    sellerTag: string,
    modelId: string,
    quantity: number,
): boolean {
    const buyer = w.nations[buyerTag],
        seller = w.nations[sellerTag];
    if (
        !buyer?.industry ||
        !seller?.industry ||
        buyer === seller ||
        atWar(w, buyerTag, sellerTag) ||
        !Number.isSafeInteger(quantity) ||
        quantity <= 0
    )
        return false;
    const bs = buyer.industry,
        ss = seller.industry,
        m = ss.models[modelId];
    const own = bs.models[modelId];
    if (
        !m ||
        !own ||
        own.family !== m.family ||
        own.work !== m.work ||
        JSON.stringify(own.recipe) !== JSON.stringify(m.recipe) ||
        JSON.stringify(own.stats) !== JSON.stringify(m.stats) ||
        integer(ss.inventory[modelId]) < quantity
    )
        return false;
    const price = Math.max(0.01, m.work * 0.5),
        cost = price * quantity;
    if (buyer.resources.money < cost) return false;
    if (!reserveEquipmentShipment(w, sellerTag, buyerTag, quantity * m.work * 0.05)) return false;
    if (
        allocateWork(buyer, null, cost, { money: 1 }, 'Equipment purchase ' + modelId) + 1e-8 <
        cost
    )
        return false;
    // Procurement does not grant a production license for an unknown design.
    put(bs.inventory, modelId, take(ss.inventory, modelId, quantity));
    addResource(seller, 'money', cost, 'Equipment sale ' + modelId);
    return true;
}

export function queueRecycle(n: Nation, model: string, amount: number): boolean {
    const s = industry(n);
    if (
        !s.models[model] ||
        !Number.isSafeInteger(amount) ||
        amount <= 0 ||
        s.maintenance.length >= 128
    )
        return false;
    const reserved = s.maintenance
        .filter((j) => j.kind === 'recycle' && j.model === model)
        .reduce((a, j) => a + j.amount, 0);
    if (amount + reserved > integer(s.damaged[model])) return false;
    s.maintenance.push({ id: s.nextId++, kind: 'recycle', model, amount, progress: 0 });
    return true;
}
export function queueRefit(w: World, id: number, model: string, amount: number): boolean {
    const u = w.units.find((u) => u.id === id),
        n = u && w.nations[u.tag];
    if (!u || !n?.industry || !Number.isSafeInteger(amount) || amount <= 0) return false;
    const s = industry(n),
        m = s.models[model];
    if (
        !m ||
        !allowed(n, m) ||
        s.maintenance.length >= 128 ||
        s.maintenance.some((j) => j.unit === id)
    )
        return false;
    const held = Object.entries(u.equipment ?? {})
        .filter(([key]) => key !== model && s.models[key]?.family === m.family)
        .reduce((a, [, q]) => a + q, 0);
    if (held < amount) return false;
    if (!militaryHull(m) && integer(s.inventory[model]) < amount) return false;
    s.maintenance.push({ id: s.nextId++, kind: 'refit', unit: id, model, amount, progress: 0 });
    return true;
}
export function cancelEquipmentOrder(n: Nation, id: number): boolean {
    const s = industry(n),
        i = s.maintenance.findIndex((j) => j.id === id);
    if (i < 0) return false;
    s.maintenance.splice(i, 1);
    return true;
}
export function runEquipmentOrders(w: World, n: Nation): void {
    const s = industry(n);
    s.maintenance = s.maintenance.filter((j) => {
        const m = s.models[j.model];
        if (!m) return false;
        if (j.kind === 'recycle') {
            j.amount = Math.min(j.amount, integer(s.damaged[j.model]));
            const cost = Math.max(0.01, m.work * 0.04),
                q = Math.min(
                    j.amount,
                    Math.floor(availableCapacity(n, 'civilian') / cost),
                    Math.floor(n.resources.energy / (cost * 0.1)),
                );
            if (q > 0 && recycleEquipment(n, j.model, q)) j.amount -= q;
            return j.amount > 0;
        }
        const u = w.units.find((u) => u.id === j.unit && u.tag === n.tag),
            p = u && provinceIndex(w).get(u.province);
        if (!u || !u.equipment || !p) return false;
        if (u.order.length || u.supply <= 0 || p.controller !== n.tag) return true;
        const old = sorted(u.equipment).find(
            (key) =>
                key !== m.id &&
                s.models[key]?.family === m.family &&
                integer(u.equipment?.[key]) > 0,
        );
        if (!old) return false;
        if (militaryHull(m)) {
            if (p.port < minimumHullPort(m.family)) return true;
            const cost = m.work * 0.25,
                actual = allocateDockWork(
                    n,
                    p.id,
                    Math.min(cost - j.progress, p.port),
                    { energy: 0.5, metal: 0.15, supplies: 0.15, money: 0.1 },
                    'Hull refit ' + j.id,
                );
            j.progress += actual;
            if (j.progress + 1e-8 >= cost) {
                take(u.equipment, old, 1);
                put(u.equipment, m.id, 1);
                j.amount--;
                j.progress = 0;
                u.organization = Math.max(0, u.organization - 10);
            }
        } else {
            const cost = Math.max(0.01, m.work * 0.05),
                q = Math.min(
                    j.amount,
                    integer(s.inventory[m.id]),
                    Math.floor(availableCapacity(n, m.sector) / cost),
                    Math.floor(Math.max(0, n.resources.supplies) / cost),
                );
            if (q > 0 && refitUnit(w, u.id, m.id, q)) j.amount -= q;
        }
        return j.amount > 0;
    });
}
