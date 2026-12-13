import type { EquipmentModel, Recipe } from './industry-types';
import { allocateDockWork, availableCapacity, industry } from './industrial-core';
import { equipmentRequirements } from './equipment';
import type { Nation, ProductionJob, Province, World } from './types';

/** A military hull is commissioned at a specific shipyard, not manufactured for stock. */
export const militaryHull = (m: EquipmentModel): boolean =>
    m.sector === 'shipbuilding' && m.family !== 'convoy';

// Original game balance: port levels are abstract size classes, not historical dimensions.
export const minimumHullPort = (family: string): number =>
    family === 'carrier' || family === 'battleship' ? 3 : family === 'cruiser' ? 2 : 1;

export function dockRemaining(n: Nation, province: number): number {
    const state = industry(n);
    const dock = state.docks?.[province];
    return dock ? Math.max(0, dock.effective - dock.used) : 0;
}
const provinceIndexes = new WeakMap<Province[], Map<number, Province>>();
function provinceAt(w: World, id: number): Province | undefined {
    let index = provinceIndexes.get(w.provinces);
    if (!index || index.size !== w.provinces.length) {
        index = new Map(w.provinces.map((p) => [p.id, p]));
        provinceIndexes.set(w.provinces, index);
    }
    return index.get(id);
}

export function navalJobEligible(
    w: World,
    n: Nation,
    province: number,
    brigades: readonly string[],
): boolean {
    const p = provinceAt(w, province);
    if (!p || p.controller !== n.tag || p.terrain === 'sea' || !n.industry || !brigades.length)
        return false;
    const requirements = equipmentRequirements(brigades);
    return (
        Object.keys(requirements).every((family) => {
            const m = n.industry?.models[family + '_1936'];
            return !!m && militaryHull(m) && p.port >= minimumHullPort(family);
        }) &&
        ((p.industry?.installed.shipbuilding ?? 0) > 0 ||
            (n.industry.docks?.[province]?.effective ?? 0) > 0)
    );
}

/** Persisted on the parent-owned ProductionJob interface. */
export type NavalJob = ProductionJob;

// Work and resources are normalized. Phase-specific rates make the actual
// shortage meaningful: structural metal, fitting-out alloys/electrical inputs,
// then commissioning fuel, supplies and funds.
const hullPhases = [
    { end: 0.45, metal: 1.4, rares: 0.8, copper: 0.5, oil: 0.6, money: 0.12, supplies: 0 },
    { end: 0.8, metal: 0.8, rares: 1.3, copper: 1.3, oil: 1, money: 0.2, supplies: 0.04 },
    { end: 1, metal: 0.5, rares: 0.8, copper: 1.4, oil: 1.9, money: 0.25, supplies: 0.15 },
];
function hullRecipe(m: EquipmentModel, phase: (typeof hullPhases)[number]): Recipe {
    return {
        ...m.recipe,
        metal: (m.recipe.metal ?? 0) * phase.metal,
        rares: (m.recipe.rares ?? 0) * phase.rares,
        copper: (m.recipe.copper ?? 0) * phase.copper,
        oil: (m.recipe.oil ?? 0) * phase.oil,
        money: (m.recipe.money ?? 0) + phase.money,
        supplies: (m.recipe.supplies ?? 0) + phase.supplies,
    };
}
const unlocked = (n: Nation, m: EquipmentModel) =>
    Object.entries(m.requires ?? {}).every(([id, level]) => (n.tech[id] ?? 0) >= level);

/**
 * Advance an actual hull order at its original dock. The caller reserves crew
 * and pays for separate training; this returns true only for finished hulls.
 * A family may select a compatible researched model via hullModels before work starts.
 * Legacy already-reserved completed gear is credited, but warehouse stock is never consumed.
 */
export function advanceNavalJob(
    w: World,
    n: Nation,
    j: NavalJob,
    brigades: readonly string[],
): boolean {
    if (!navalJobEligible(w, n, j.province, brigades)) return false;
    if (j.hullProvince !== undefined && j.hullProvince !== j.province) return false;
    const s = industry(n);
    const p = provinceAt(w, j.province);
    if (!p) return false;
    const requirements = equipmentRequirements(brigades);
    const gear = j.equipment ?? {};
    const held: Record<string, number> = {};
    for (const [id, quantity] of Object.entries(gear)) {
        const m = s.models[id];
        if (
            !m ||
            !militaryHull(m) ||
            !requirements[m.family] ||
            !Number.isSafeInteger(quantity) ||
            quantity < 0
        )
            return false;
        held[m.family] = (held[m.family] ?? 0) + quantity;
    }
    const selections: Record<string, string> = {};
    for (const [family, count] of Object.entries(requirements)) {
        const selected =
            j.hullModels?.[family] ??
            Object.keys(gear)
                .sort()
                .find((id) => s.models[id]?.family === family) ??
            family + '_1936';
        const m = s.models[selected];
        const progress = j.hullProgress?.[family] ?? 0;
        if (
            !m ||
            !militaryHull(m) ||
            m.family !== family ||
            !unlocked(n, m) ||
            !Number.isFinite(m.work) ||
            m.work <= 0 ||
            !Number.isFinite(progress) ||
            progress < 0 ||
            progress >= m.work ||
            (held[family] ?? 0) > count ||
            ((held[family] ?? 0) === count && progress !== 0)
        )
            return false;
        selections[family] = selected;
    }
    if (
        Object.keys(j.hullModels ?? {}).some((f) => !requirements[f]) ||
        Object.keys(j.hullProgress ?? {}).some((f) => !requirements[f])
    )
        return false;
    j.hullProvince = j.province;
    j.hullModels = selections;
    j.hullProgress ??= {};
    j.equipment = gear;
    // One order uses at most one slip's daily throughput. Local effective dock
    // capacity is also globally debited by the shared core.
    let quota = Math.min(Math.max(0, p.port), dockRemaining(n, p.id));
    for (const [family, count] of Object.entries(requirements)) {
        const m = s.models[selections[family]];
        let completed = held[family] ?? 0;
        let progress = j.hullProgress[family] ?? 0;
        while (completed < count && quota > 1e-8) {
            const phase =
                hullPhases.find((x) => progress < m.work * x.end - 1e-8) ??
                hullPhases[hullPhases.length - 1];
            const requested = Math.min(quota, Math.max(0, m.work * phase.end - progress));
            if (requested <= 1e-8) break;
            const actual = allocateDockWork(
                n,
                p.id,
                requested,
                hullRecipe(m, phase),
                'Hull ' + j.id + ' ' + m.id,
            );
            if (actual <= 0) break;
            progress += actual;
            quota -= actual;
            if (progress >= m.work - 1e-8) {
                gear[m.id] = (gear[m.id] ?? 0) + 1;
                completed++;
                progress = 0;
            }
            if (actual + 1e-8 < requested) break;
        }
        j.hullProgress[family] = progress;
        held[family] = completed;
    }
    return Object.entries(requirements).every(([family, count]) => (held[family] ?? 0) === count);
}

/** Local dock work for a completed fleet's refit. Requires the actual dock and funds/supplies. */
export function allocateNavalRefit(
    w: World,
    n: Nation,
    province: number,
    m: EquipmentModel,
    amount: number,
): boolean {
    const p = provinceAt(w, province);
    if (
        !p ||
        p.controller !== n.tag ||
        p.terrain === 'sea' ||
        p.port < minimumHullPort(m.family) ||
        !militaryHull(m) ||
        !Number.isSafeInteger(amount) ||
        amount <= 0
    )
        return false;
    const cost = amount * Math.max(0.01, m.work * 0.05);
    if (
        dockRemaining(n, province) < cost ||
        availableCapacity(n, 'shipbuilding') < cost ||
        n.resources.supplies < cost
    )
        return false;
    return allocateDockWork(n, province, cost, { supplies: 1 }, 'Refit ' + m.id) + 1e-8 >= cost;
}

/** Repair already-recovered hulls using actual suitable, controlled docks.
 * National damaged stock is a pool of salvageable hulls, not new construction.
 * Existing repair carry remains with the equipment subsystem.
 */
export function allocateNavalRepair(
    w: World,
    n: Nation,
    m: EquipmentModel,
    requested: number,
): number {
    if (m.sector !== 'shipbuilding' || !Number.isFinite(requested) || requested <= 0) return 0;
    let actual = 0;
    for (const id of Object.keys(industry(n).docks ?? {})
        .map(Number)
        .sort((a, b) => a - b)) {
        const p = provinceAt(w, id);
        if (
            !p ||
            p.controller !== n.tag ||
            p.terrain === 'sea' ||
            p.port < minimumHullPort(m.family)
        )
            continue;
        const demand = Math.min(requested - actual, dockRemaining(n, id));
        if (demand <= 0) continue;
        actual += allocateDockWork(n, id, demand, m.recipe, 'Repair ' + m.id);
        if (actual >= requested - 1e-8) break;
    }
    return actual;
}
