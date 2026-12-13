import type {
    EquipmentModel,
    IndustryState,
    ProductionLine,
    Recipe,
    Sector,
} from './industry-types';
import { MATERIALS } from './industry-types';
import {
    availableEstablishments,
    lineEstablishments,
    previewLineAssignments,
} from './industry-establishments';
import {
    addResource,
    allocateWork,
    availableCapacity,
    industry,
    allocateDockWork,
    allocateLineWork,
    lineEffectiveWork,
} from './industrial-core';
import {
    allocateNavalRefit,
    allocateNavalRepair,
    militaryHull,
    minimumHullPort,
} from './naval-equipment';
import { reserveEquipmentShipment } from './strategy';
import { canReceiveReplacements, replacementReach, reinforcementPriority } from './manpower';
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
    armor_1940: {
        ...base.armor_1936,
        id: 'armor_1940',
        name: 'Improved medium tank',
        work: 1.65,
        recipe: { ...base.armor_1936.recipe, metal: 1.25, rares: 0.3 },
        stats: { ...neutral, attack: 1.18, defense: 1.15, reliability: 1.04 },
        requires: { armor: 3, industry: 2 },
        provenance: 'Improved medium tank capability',
    },
    rifle_1940: {
        ...base.rifle_1936,
        id: 'rifle_1940',
        name: 'Improved infantry equipment',
        work: 0.029,
        recipe: { ...base.rifle_1936.recipe, copper: 0.15 },
        stats: { ...neutral, attack: 1.14, defense: 1.08, reliability: 1.05 },
        requires: { infantry: 3, industry: 2 },
        provenance: 'Improved infantry equipment capability',
    },
    fighter_1940: {
        ...base.fighter_1936,
        id: 'fighter_1940',
        name: 'Improved fighter',
        work: 1.85,
        recipe: { ...base.fighter_1936.recipe, aluminum: 0.95 },
        stats: { ...neutral, attack: 1.18, speed: 1.14, range: 1.1 },
        requires: { air: 3, industry: 2 },
        provenance: 'Improved fighter capability',
    },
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
function returnGear(n: Nation, gear: Gear): void {
    for (const id of sorted(gear))
        put(industry(n).inventory, id, take(gear, id, integer(gear[id])));
}
const controlledDock = (w: World, tag: string) =>
    w.provinces.some((p) => p.controller === tag && p.terrain !== 'sea' && p.port > 0);
export function queueLine(
    w: World,
    tag: string,
    modelId: string,
    count: number,
    locked = true,
): boolean {
    const n = w.nations[tag];
    if (!n?.industry || !Number.isSafeInteger(count) || count <= 0 || typeof locked !== 'boolean')
        return false;
    const s = industry(n),
        m = s.models[modelId];
    if (!m || militaryHull(m) || !allowed(n, m)) return false;
    const assignments = previewLineAssignments(w, n, m.sector, count);
    if (!assignments) return false;
    s.lines.push({
        id: s.nextId++,
        model: modelId,
        assignments,
        efficiency: 0.35,
        experience: 0,
        retool: 0,
        carry: 0,
        produced: 0,
        paused: false,
        locked,
        output: 0,
        bottleneck: '',
    });
    return true;
}
export type LinePatch = { capacity?: number; paused?: boolean; locked?: boolean };
export function updateLine(w: World, tag: string, id: number, patch: LinePatch): boolean {
    const n = w.nations[tag];
    if (!n?.industry) return false;
    const s = industry(n),
        l = s.lines.find((x) => x.id === id);
    if (!l || !s.models[l.model]) return false;
    if (patch.paused !== undefined && typeof patch.paused !== 'boolean') return false;
    if (patch.locked !== undefined && typeof patch.locked !== 'boolean') return false;
    if (patch.capacity !== undefined) {
        const assignments = previewLineAssignments(
            w,
            n,
            s.models[l.model].sector,
            patch.capacity,
            l,
        );
        if (!assignments) return false;
        const previous = lineEstablishments(l);
        if (patch.capacity > previous)
            l.efficiency =
                (l.efficiency * previous + 0.35 * (patch.capacity - previous)) / patch.capacity;
        l.assignments = assignments;
    }
    if (patch.paused !== undefined) l.paused = patch.paused;
    if (patch.locked !== undefined) l.locked = patch.locked;
    else if (patch.capacity !== undefined || patch.paused !== undefined) l.locked = true;
    return true;
}
/** Transfer actual provincial commitments, atomically, within one specialization. */
export function transferLineEstablishments(
    w: World,
    tag: string,
    sourceId: number,
    targetId: number,
    count: number,
): boolean {
    const n = w.nations[tag],
        s = n?.industry;
    const source = s?.lines.find((l) => l.id === sourceId),
        target = s?.lines.find((l) => l.id === targetId);
    if (
        !s ||
        !source ||
        !target ||
        source === target ||
        !Number.isSafeInteger(count) ||
        count <= 0 ||
        count > lineEstablishments(source) ||
        s.models[source.model].sector !== s.models[target.model].sector
    )
        return false;
    const sector = s.models[source.model].sector;
    const moved: Record<number, number> = {};
    let remaining = count;
    for (const [id, q] of Object.entries(source.assignments)) {
        const site = w.provinces.find((p) => p.id === Number(id));
        if (
            !site ||
            site.controller !== tag ||
            !site.industry ||
            site.industry.installed[sector] < q
        )
            return false;
        const take = Math.min(q, remaining);
        if (take) moved[Number(id)] = take;
        remaining -= take;
        if (!remaining) break;
    }
    if (remaining) return false;
    const previous = lineEstablishments(target);
    for (const [id, q] of Object.entries(moved)) {
        source.assignments[Number(id)] -= q;
        if (!source.assignments[Number(id)]) delete source.assignments[Number(id)];
        target.assignments[Number(id)] = (target.assignments[Number(id)] ?? 0) + q;
    }
    target.efficiency = (previous * target.efficiency + count * 0.35) / (previous + count);
    source.locked = target.locked = true;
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
export function switchLine(
    w: World,
    tag: string,
    id: number,
    modelId: string,
    locked = true,
): boolean {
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
    l.retool = Math.max(1, lineEstablishments(l) * (similar ? 3 : 8));
    l.locked = locked;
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
            const free = availableEstablishments(w, n, sector);
            // Keep at least one free site for services when there is room.
            const cap = free > 0 ? Math.max(1, Math.floor(free * 0.8)) : 0;
            if (cap <= 0) continue;
            const weight = (m: EquipmentModel) => Math.max(1, (total[m.family] ?? 0) * m.work);
            const sum = models.reduce((x, m) => x + weight(m), 0);
            const shares = models.map((m) => {
                const exact = (cap * weight(m)) / sum;
                return { m, exact, count: Math.floor(exact) };
            });
            let rest = cap - shares.reduce((a, x) => a + x.count, 0);
            shares.sort(
                (a, b) => b.exact - b.count - (a.exact - a.count) || a.m.id.localeCompare(b.m.id),
            );
            for (const x of shares) {
                if (rest > 0) {
                    x.count++;
                    rest--;
                }
                if (x.count > 0 && queueLine(w, tag, x.m.id, x.count, false)) {
                    const line = s.lines.at(-1);
                    if (line) line.efficiency = 0.55;
                }
            }
        }
    }
}
export function dailyProductionLines(_w: World, n: Nation, _units?: readonly Unit[]): void {
    const s = industry(n);
    for (const l of [...s.lines].sort((a, b) => a.id - b.id)) {
        l.output = 0;
        const m = s.models[l.model];
        if (!m || militaryHull(m) || !allowed(n, m)) {
            l.bottleneck = 'Unavailable design';
            continue;
        }
        const requested = lineEffectiveWork(n, l);
        if (l.paused || lineEstablishments(l) <= 0 || requested <= 0) {
            l.bottleneck = l.paused
                ? 'Paused'
                : lineEstablishments(l) <= 0
                  ? 'No establishments assigned'
                  : 'Establishments unavailable';
            continue;
        }
        if (l.retool > 0) {
            l.retool = Math.max(
                0,
                l.retool -
                    allocateLineWork(
                        n,
                        l,
                        Math.min(requested, l.retool),
                        { energy: 0.3, metal: 0.05 },
                        'Retooling ' + m.id,
                    ),
            );
            l.bottleneck = 'Retooling';
            continue;
        }
        const efficiency = clamp(l.efficiency, 0.15, 1);
        let limit = requested;
        let bottleneck = '';
        for (const [key, rate] of Object.entries(m.recipe)) {
            if (rate <= 0) continue;
            const available =
                Object.entries(n.resources).find(([resource]) => resource === key)?.[1] ?? 0;
            if (available / rate < limit) {
                limit = Math.max(0, available / rate);
                bottleneck = key + ' shortage';
            }
        }
        const actual = allocateLineWork(n, l, requested, m.recipe, 'Equipment ' + m.id);
        const progress = l.carry + (actual * efficiency) / m.work;
        const q = Math.floor(progress + 1e-9);
        l.carry = clamp(progress - q, 0, 1 - 1e-10);
        l.output = q;
        l.produced += q;
        put(s.inventory, m.id, q);
        l.bottleneck =
            actual + 1e-8 < requested ? bottleneck || 'Capacity or material shortage' : '';
        if (actual > 0) {
            l.experience = clamp(l.experience + actual / Math.max(10, m.work * 100), 0, 1);
            l.efficiency = clamp(
                l.efficiency +
                    (0.012 + 0.001 * Math.min(5, n.tech.standardization ?? 0)) *
                        Math.min(1, actual / Math.max(0.001, requested)) *
                        (1 - l.efficiency),
                0.15,
                1,
            );
        } else l.efficiency = Math.max(0.15, l.efficiency - 0.0005);
    }
}
export function equipCompletedUnit(u: Unit, j: ProductionJob): void {
    // Transfer ownership of the exact reservation, including mixed models; a repeat is a no-op.
    const gear = (u.equipment ??= {});
    if (!j.equipment) return;
    for (const id of sorted(j.equipment))
        put(gear, id, take(j.equipment, id, integer(j.equipment[id])));
}
export function refundJobEquipment(n: Nation, j: ProductionJob): void {
    if (!n.industry) return;
    if (j.equipment) returnGear(n, j.equipment);
    const s: IndustryState = n.industry;
    for (const history of Object.values(s.gearAllocation ?? {})) delete history['j:' + j.id];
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
    // New deficits compete in the next shared replacement settlement.
}
/** Specialized training requires each equipment family, not the average stock. */
export function trainingEquipmentFraction(
    n: Nation,
    j: ProductionJob,
    brigades: readonly string[],
): number {
    const required = equipmentRequirements(brigades);
    const held = heldByFamily(j.equipment ?? {}, n);
    return Math.min(
        1,
        ...Object.entries(required).map(([family, count]) => clamp((held[family] ?? 0) / count)),
    );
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
type TrainingEquipmentDemand = {
    job: ProductionJob;
    brigades: readonly string[];
};

// Per-family virtual finish ticks are durable simulation state, not inventory.
// Six ticks per item give Low/Normal/High weights 1:2:3 exactly.
type AllocationHistory = Record<string, Record<string, number>>;
type AllocationRequest = {
    key: string;
    gear: Gear;
    cap: number;
    step: number;
    finish: number;
    grant: number;
};

export function dailyEquipment(
    w: World,
    n: Nation,
    units: readonly Unit[],
    trainees: readonly TrainingEquipmentDemand[] = [],
    reach = replacementReach(w, n),
): void {
    const s: IndustryState = industry(n);
    const byId = new Map(w.units.map((u) => [u.id, u]));
    const provinces = provinceIndex(w);
    repair(
        w,
        n,
        !Object.keys(s.damaged).some(
            (id) => s.damaged[id] > 0 && s.models[id]?.sector === 'shipbuilding',
        ) || controlledDock(w, n.tag),
    );
    const requests = new Map<string, AllocationRequest[]>();
    const add = (
        key: string,
        gear: Gear,
        brigades: readonly string[],
        weight: number,
        fraction: number,
    ) => {
        const held = heldByFamily(gear, n);
        for (const [family, required] of Object.entries(equipmentRequirements(brigades))) {
            const cap = Math.min(
                Math.max(0, required - (held[family] ?? 0)),
                Math.max(1, Math.ceil(required * fraction)),
            );
            if (!cap) continue;
            const list = requests.get(family) ?? [];
            list.push({ key, gear, cap, step: 6 / weight, finish: 0, grant: 0 });
            requests.set(family, list);
        }
    };
    for (const u of units) {
        if (
            u.tag !== n.tag ||
            !u.equipment ||
            !canReceiveReplacements(u, provinces.get(u.province), reach)
        )
            continue;
        add(
            'u:' + u.id,
            u.equipment,
            u.brigades,
            1 + clamp(Math.round(reinforcementPriority(u, byId)), 0, 2),
            clamp(u.supply / 100) * (u.order.length ? 0.025 : 0.1),
        );
    }
    for (const { job, brigades } of trainees) {
        if (!n.production.includes(job) || !reach.has(job.province)) continue;
        // Naval trainees receive only finished hulls from their own dock.
        if (brigades.some((b) => EQUIPMENT_CATALOG[b + '_1936']?.sector === 'shipbuilding'))
            continue;
        add(
            'j:' + job.id,
            (job.equipment ??= {}),
            brigades,
            job.priority === 75 ? 3 : job.priority === 25 ? 1 : 2,
            1,
        );
    }

    const history: AllocationHistory = {};
    for (const [family, list] of requests) {
        const previous = s.gearAllocation?.[family] ?? {};
        // Join at the back of the bounded virtual clock, not ahead of pending requests.
        const stock = eligibleStock(n, family);
        const available = stock.reduce((sum, id) => sum + integer(s.inventory[id]), 0);
        const budget = Math.min(
            available,
            list.reduce((sum, r) => sum + r.cap, 0),
        );
        const validFinish = (v: number) => (Number.isSafeInteger(v) && v >= 0 ? Math.min(v, 6) : 0);
        const join = Object.values(previous).reduce((max, v) => Math.max(max, validFinish(v)), 0);
        let high = 0;
        for (const r of list) {
            const prior = previous[r.key];
            r.finish = prior === undefined ? join : validFinish(prior);
            high = Math.max(high, r.finish + r.step * r.cap);
        }
        // Batch all virtual finish events below a common threshold. This
        // implements weighted fair queuing without looping over every rifle.
        const quota = (r: AllocationRequest, t: number) =>
            Math.min(r.cap, Math.max(0, Math.floor((t - r.finish) / r.step)));
        let low = 0;
        while (low < high) {
            const mid = Math.ceil((low + high) / 2);
            if (list.reduce((sum, r) => sum + quota(r, mid), 0) <= budget) low = mid;
            else high = mid - 1;
        }
        let remaining = budget;
        for (const r of list) {
            r.grant = quota(r, low);
            remaining -= r.grant;
        }
        // At the next tick, ties are deterministic and at most one item per
        // request remains to award.
        list.sort(
            (a, b) =>
                a.finish + a.step * (a.grant + 1) - (b.finish + b.step * (b.grant + 1)) ||
                a.key.localeCompare(b.key),
        );
        for (const r of list) {
            if (remaining > 0 && r.grant < r.cap) {
                r.grant++;
                remaining--;
            }
        }
        let model = 0;
        for (const r of list) {
            let needed = r.grant;
            while (needed > 0 && model < stock.length) {
                const id = stock[model];
                const q = take(s.inventory, id, needed);
                put(r.gear, id, q);
                needed -= q;
                if (!integer(s.inventory[id])) model++;
            }
            r.finish += (r.grant - needed) * r.step;
        }
        const pending = list.filter((r) => r.grant < r.cap);
        const origin = pending.reduce((min, r) => Math.min(min, r.finish), Infinity);
        if (pending.length)
            history[family] = Object.fromEntries(
                list
                    .filter((r) => !r.key.startsWith('j:') || r.grant < r.cap)
                    .map((r) => [r.key, Math.min(6, Math.max(0, r.finish - origin))]),
            );
    }
    s.gearAllocation = history;
    runEquipmentOrders(w, n, reach);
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
        !canReceiveReplacements(u, p, replacementReach(w, n)) ||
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
export function runEquipmentOrders(w: World, n: Nation, reach = replacementReach(w, n)): void {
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
        if (u.order.length || p.controller !== n.tag || !canReceiveReplacements(u, p, reach))
            return true;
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
