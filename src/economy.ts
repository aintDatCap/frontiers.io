import { establishment } from './personnel-establishment';
import {
    reservePersonnel,
    reserveNewPersonnel,
    reinforcePersonnel,
    dailyRecruitment,
    deployedPersonnel,
    trainingPersonnel,
    targetPersonnel,
    personnel,
    setPersonnel,
    reinforcementPriority,
    canReceiveReplacements,
    replacementReach,
    manpowerState,
    unavailableLosses,
} from './manpower';
import { governmentModifiers, occupationModifiers } from './government';
import type { World, Nation, Unit, Province, ProductionJob } from './types';
import { leadershipShare, note } from './types';
import { populationAt } from './population';
import {
    allocateWork,
    beginIndustryDay,
    createSite,
    finishIndustryDay,
    industry,
    queueIndustryProject,
    runCivilianEconomy,
    runEnergyAndFuel,
    runIndustryProjects,
} from './industrial-core';
import {
    dailyEquipment,
    dailyProductionLines,
    equipCompletedUnit,
    trainingEquipmentFraction,
} from './equipment';
import { dailyResearch } from './research-system';
import { settleIndustryTrade } from './strategy';
import { advanceNavalJob, navalJobEligible } from './naval-equipment';
import { ensureCampaign } from './campaign';
import { assignHQ } from './operations';

type Tech = {
    id: string;
    name: string;
    days: number;
    cost: number;
    requires?: Record<string, number>;
};
// Original campaign abstractions, not exact historical game formulas.
export const TECHS: Tech[] = [
    { id: 'industry', name: 'Industrial efficiency', days: 90, cost: 1 },
    { id: 'agriculture', name: 'Agriculture', days: 80, cost: 1 },
    { id: 'infantry', name: 'Infantry weapons', days: 100, cost: 1 },
    { id: 'armor', name: 'Armored warfare', days: 120, cost: 1 },
    { id: 'air', name: 'Aircraft technology', days: 120, cost: 1 },
    { id: 'naval', name: 'Naval technology', days: 140, cost: 1 },
    { id: 'supply', name: 'Supply production', days: 90, cost: 1 },
    { id: 'education', name: 'Education', days: 100, cost: 1 },
    {
        id: 'construction',
        name: 'Construction engineering',
        days: 100,
        cost: 1,
        requires: { industry: 1 },
    },
    {
        id: 'logistics',
        name: 'Logistics organization',
        days: 100,
        cost: 1,
        requires: { supply: 1 },
    },
    { id: 'refining', name: 'Fuel refining', days: 110, cost: 1, requires: { industry: 1 } },
    {
        id: 'artillery',
        name: 'Artillery development',
        days: 100,
        cost: 1,
        requires: { infantry: 1 },
    },
    {
        id: 'mechanization',
        name: 'Motorized equipment',
        days: 110,
        cost: 1,
        requires: { armor: 1 },
    },
    {
        id: 'officer_training',
        name: 'Officer training',
        days: 100,
        cost: 1,
        requires: { education: 1 },
    },
    { id: 'anti_tank', name: 'Anti-tank weapons', days: 95, cost: 1, requires: { infantry: 1 } },
    { id: 'land_doctrine', name: 'Land doctrine', days: 120, cost: 1, requires: { infantry: 1 } },
    { id: 'air_doctrine', name: 'Air doctrine', days: 120, cost: 1, requires: { air: 1 } },
    { id: 'naval_doctrine', name: 'Naval doctrine', days: 120, cost: 1, requires: { naval: 1 } },
    { id: 'medicine', name: 'Field medicine', days: 95, cost: 1, requires: { agriculture: 1 } },
];
type Building = 'ic' | 'infrastructure' | 'port' | 'airbase' | 'fort';
type BuildItem = {
    id: string;
    name: string;
    cost: number;
    days: number;
    kind?: Unit['kind'];
    building?: Building;
    manpower?: number;
    brigades?: string[];
};
export const BUILD_ITEMS: BuildItem[] = [
    {
        id: 'infantry',
        name: 'Infantry division',
        cost: 5,
        days: 60,
        kind: 'land',
        brigades: ['infantry', 'infantry', 'infantry'],
    },
    {
        id: 'armor',
        name: 'Armored division',
        cost: 12,
        days: 100,
        kind: 'land',
        brigades: ['armor', 'motorized'],
    },
    {
        id: 'militia',
        name: 'Militia division',
        cost: 3,
        days: 40,
        kind: 'land',
        brigades: ['militia', 'militia'],
    },
    {
        id: 'motorized',
        name: 'Motorized division',
        cost: 8,
        days: 80,
        kind: 'land',
        brigades: ['motorized', 'motorized', 'artillery'],
    },
    {
        id: 'artillery',
        name: 'Artillery-supported division',
        cost: 7,
        days: 75,
        kind: 'land',
        brigades: ['infantry', 'infantry', 'artillery'],
    },
    {
        id: 'mountain',
        name: 'Mountain division',
        cost: 6,
        days: 70,
        kind: 'land',
        brigades: ['mountain', 'mountain', 'engineer'],
    },
    {
        id: 'marine',
        name: 'Marine division',
        cost: 8,
        days: 80,
        kind: 'land',
        brigades: ['marine', 'marine', 'engineer'],
    },
    {
        id: 'paratrooper',
        name: 'Airborne division',
        cost: 9,
        days: 90,
        kind: 'land',
        brigades: ['paratrooper', 'paratrooper'],
    },
    {
        id: 'mechanized',
        name: 'Mechanized division',
        cost: 11,
        days: 95,
        kind: 'land',
        brigades: ['mechanized', 'mechanized', 'tank_destroyer'],
    },
    {
        id: 'heavy_armor',
        name: 'Heavy armored division',
        cost: 16,
        days: 135,
        kind: 'land',
        brigades: ['heavy_armor', 'motorized', 'engineer'],
    },
    {
        id: 'garrison',
        name: 'Garrison division',
        cost: 3,
        days: 40,
        kind: 'land',
        brigades: ['garrison', 'garrison'],
    },
    {
        id: 'cavalry',
        name: 'Cavalry division',
        cost: 4,
        days: 50,
        kind: 'land',
        brigades: ['cavalry', 'cavalry'],
    },
    { id: 'hq', name: 'Headquarters', cost: 4, days: 30, kind: 'hq', brigades: ['hq'] },
    {
        id: 'fighter',
        name: 'Fighter wing',
        cost: 10,
        days: 90,
        kind: 'air',
        brigades: ['fighter'],
    },
    {
        id: 'bomber',
        name: 'Bomber wing',
        cost: 14,
        days: 120,
        kind: 'air',
        brigades: ['bomber'],
    },
    {
        id: 'transport_plane',
        name: 'Transport aircraft wing',
        cost: 11,
        days: 100,
        kind: 'air',
        brigades: ['transport_plane'],
    },
    {
        id: 'cas',
        name: 'Close air support wing',
        cost: 9,
        days: 85,
        kind: 'air',
        brigades: ['cas'],
    },
    {
        id: 'strategic_bomber',
        name: 'Strategic bomber wing',
        cost: 18,
        days: 150,
        kind: 'air',
        brigades: ['strategic_bomber'],
    },
    {
        id: 'naval_bomber',
        name: 'Naval bomber wing',
        cost: 12,
        days: 105,
        kind: 'air',
        brigades: ['naval_bomber'],
    },
    {
        id: 'transport_ship',
        name: 'Transport flotilla',
        cost: 6,
        days: 85,
        kind: 'naval',
        brigades: ['transport_ship'],
    },
    {
        id: 'carrier',
        name: 'Carrier task group',
        cost: 24,
        days: 300,
        kind: 'naval',
        brigades: ['carrier', 'destroyer'],
    },
    {
        id: 'destroyer',
        name: 'Destroyer flotilla',
        cost: 8,
        days: 120,
        kind: 'naval',
        brigades: ['destroyer'],
    },
    {
        id: 'submarine',
        name: 'Submarine flotilla',
        cost: 6,
        days: 100,
        kind: 'naval',
        brigades: ['submarine'],
    },
    {
        id: 'cruiser',
        name: 'Cruiser squadron',
        cost: 13,
        days: 180,
        kind: 'naval',
        brigades: ['cruiser', 'destroyer'],
    },
    {
        id: 'battleship',
        name: 'Battleship squadron',
        cost: 22,
        days: 280,
        kind: 'naval',
        brigades: ['battleship', 'destroyer'],
    },
    { id: 'ic', name: 'Factory', cost: 5, days: 180, building: 'ic' },
    { id: 'infrastructure', name: 'Infrastructure', cost: 3, days: 90, building: 'infrastructure' },
    { id: 'port', name: 'Naval base', cost: 4, days: 120, building: 'port' },
    { id: 'airbase', name: 'Air base', cost: 4, days: 90, building: 'airbase' },
    { id: 'fort', name: 'Fortification', cost: 4, days: 90, building: 'fort' },
];
for (const b of BUILD_ITEMS) if (b.kind && b.brigades) b.manpower = establishment(b.brigades);
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
const positive = (x: number) => (Number.isFinite(x) ? Math.max(0, x) : 0);
const stockLimit = Number.MAX_SAFE_INTEGER;
const stock = (x: number) => (x === Infinity ? stockLimit : Math.min(stockLimit, positive(x)));
const level = (n: Nation, id: string) => Math.min(100, positive(n.tech[id] ?? 0));
const practicalKey = (b: BuildItem) =>
    b.building
        ? 'construction'
        : b.kind === 'land'
          ? b.brigades?.includes('armor') || b.brigades?.includes('motorized')
              ? 'mechanized'
              : 'infantry'
          : (b.kind ?? 'construction');
// Optional practical experience, initialized by completing a production order.
type PracticalNation = Nation & { practical?: Record<string, number> };
const practical = (n: Nation, b: BuildItem) =>
    Math.min(20, positive((n as PracticalNation).practical?.[practicalKey(b)] ?? 0));
// Initial training calibration: one fifth of the officer establishment can be
// assigned to schools while formation orders exist; the remainder serves units.
// A work unit uses the same normalized instructor demand as the formation catalog.
export function trainingCapacity(n: Nation): number {
    return Math.min(
        positive(n.officers) * 0.2,
        5 + Math.sqrt(Math.max(0, n.industry?.skilled ?? 0) / 100),
    );
}
export function trainingProgressLimit(n: Nation, j: ProductionJob, b: BuildItem): number {
    if (!b.kind) return j.days;
    const gear = trainingEquipmentFraction(n, j, b.brigades ?? []);
    return j.days * (0.5 + 0.5 * gear);
}
export function officerRatio(n: Nation, units: readonly Unit[], instructors = 0): number {
    const demand = units.reduce(
        (s, u) => s + (u.tag === n.tag && u.strength > 0 ? Math.max(1, u.brigades.length) * 2 : 0),
        0,
    );
    return demand ? clamp((positive(n.officers) - instructors) / demand, 0, 1.4) : 1;
}
function eligible(p: Province | undefined, tag: string, b: BuildItem): boolean {
    return (
        !!p &&
        p.owner === tag &&
        p.controller === tag &&
        p.terrain !== 'sea' &&
        (b.kind !== 'naval' || p.port > 0) &&
        (b.kind !== 'air' || p.airbase > 0) &&
        (!b.building ||
            b.building === 'ic' ||
            p[b.building] < (b.building === 'infrastructure' ? 100 : 10))
    );
}
export const buildPersonnel = (item: BuildItem, reserve = false) =>
    Math.round((item.manpower ?? 0) * (reserve && item.kind === 'land' ? 0.6 : 1));
/** Shared, non-mutating legal check for previews and real orders. */
export function buildRestriction(
    w: World,
    tag: string,
    item: string,
    province: number,
    reserve = false,
): string | null {
    return buildRestrictionAt(
        w,
        tag,
        item,
        w.provinces.find((p) => p.id === province),
        reserve,
    );
}
export function buildRestrictionAt(
    w: World,
    tag: string,
    item: string,
    p: Province | undefined,
    reserve = false,
): string | null {
    const n = w.nations[tag];
    const b = BUILD_ITEMS.find((x) => x.id === item);
    if (!n || !b) return 'Unknown formation or project.';
    return resolvedBuildRestriction(w, n, b, tag, p, reserve);
}

function resolvedBuildRestriction(
    w: World,
    n: Nation,
    b: BuildItem,
    tag: string,
    p: Province | undefined,
    reserve: boolean,
): string | null {
    if (reserve && (b.kind !== 'land' || n.laws.mobilization === 'mobilized'))
        return 'Reserve orders require an unmobilized land formation.';
    if (!eligible(p, tag, b)) {
        if (!p || p.owner !== tag || p.controller !== tag || p.terrain === 'sea')
            return 'Select an owned, controlled land province.';
        if (b.kind === 'naval') return 'Select a naval base with shipbuilding capacity.';
        if (b.kind === 'air') return 'Select a province with an air base.';
        return 'This site cannot support further construction of this type.';
    }
    if (b.kind === 'naval' && !navalJobEligible(w, n, p!.id, b.brigades ?? []))
        return 'The shipyard lacks the port size or installed dock capacity for these hulls.';
    return null;
}
export function buildDuration(n: Nation, b: BuildItem): number {
    const discount =
        1 -
        Math.min(
            0.35,
            practical(n, b) * 0.015 + (b.building ? 0.025 * level(n, 'construction') : 0),
        );
    return Math.max(1, Math.ceil(b.days * discount));
}
function enqueueProduction(
    w: World,
    tag: string,
    n: Nation,
    b: BuildItem,
    order: {
        province: number;
        reserve: boolean;
        priority: number;
        count: number;
        deploymentHQ?: number | null;
    },
): boolean {
    const { province, reserve, priority, count, deploymentHQ = null } = order;
    if (
        ![25, 50, 75].includes(priority) ||
        resolvedBuildRestriction(
            w,
            n,
            b,
            tag,
            w.provinces.find((p) => p.id === province),
            reserve,
        )
    )
        return false;
    if (b.building === 'ic' && n.industry)
        return queueIndustryProject(w, tag, {
            kind: 'expand',
            province,
            sector: 'civilian',
            amount: 1,
        });
    let max = n.production.reduce((max, j) => Math.max(max, j.id), 0);
    const jobs: ProductionJob[] = [],
        days = buildDuration(n, b);
    for (let k = 0; k < count; k++) {
        const id = 1 + max;
        max = Math.max(max, id);
        jobs.push({
            id,
            priority,
            item: b.id,
            province,
            progress: 0,
            cost: b.cost,
            days,
            ...(reserve ? { reserve: true } : {}),
        });
    }
    if (!reserveNewPersonnel(n, jobs, buildPersonnel(b, reserve))) return false;
    if (deploymentHQ !== null) for (const j of jobs) j.deploymentHQ = deploymentHQ;
    n.production.push(...jobs);
    return true;
}

export function queueProduction(
    w: World,
    tag: string,
    item: string,
    province: number,
    reserve = false,
    priority = 50,
): boolean {
    const n = w.nations[tag],
        b = BUILD_ITEMS.find((x) => x.id === item);
    return !!n && !!b && enqueueProduction(w, tag, n, b, { province, reserve, priority, count: 1 });
}
/** Atomic batch: personnel is reserved once per actual queued formation. */
export function queueFormationBatch(
    w: World,
    tag: string,
    item: string,
    province: number,
    reserve: boolean,
    count: number,
    priority = 50,
    deploymentHQ: number | null = null,
): boolean {
    const n = w.nations[tag],
        b = BUILD_ITEMS.find((x) => x.id === item);
    if (
        !n ||
        !b?.kind ||
        !Number.isSafeInteger(count) ||
        count < 1 ||
        count > 100 ||
        n.production.length + count > 10000 ||
        n.resources.manpower < buildPersonnel(b, reserve) * count ||
        (deploymentHQ !== null &&
            (!['land', 'hq'].includes(b.kind) ||
                !w.units.some(
                    (u) =>
                        u.id === deploymentHQ && u.kind === 'hq' && u.tag === tag && u.strength > 0,
                )))
    )
        return false;
    return enqueueProduction(w, tag, n, b, { province, reserve, priority, count, deploymentHQ });
}
function complete(w: World, n: Nation, b: BuildItem, p: Province, j: ProductionJob): void {
    if (b.building === 'ic') {
        const site = (p.industry ??= createSite(p, p.id === n.capital));
        site.installed.civilian += 1;
    } else if (b.building) {
        p[b.building] =
            b.building === 'infrastructure'
                ? Math.min(100, p.infrastructure + 10)
                : p[b.building] + 1;
    } else if (b.kind) {
        const id = w.nextUnitId++;
        const u: Unit = {
            id,
            name: b.name + ' ' + id,
            tag: n.tag,
            province: p.id,
            kind: b.kind,
            brigades: [...(b.brigades ?? [])],
            strength: j.reserve ? 60 : 100,
            ...(j.reserve ? { reserve: true } : {}),
            organization: Math.min(30, (30 * j.progress) / j.days),
            supply: 0,
            fuel: 0,
            order: [],
            progress: 0,
            parent: null,
            experience: 20 * clamp(j.progress / j.days, 0, 1),
        };
        setPersonnel(u, j.reservedPersonnel ?? 0);
        equipCompletedUnit(u, j);
        w.units.push(u);
        if (j.deploymentHQ !== undefined && !assignHQ(w, u.id, j.deploymentHQ))
            note(w, n.tag + ': ' + u.name + ' deployed independently; designated HQ unavailable.');
    }
    const knowledge = ((n as PracticalNation).practical ??= {});
    knowledge[practicalKey(b)] = Math.min(20, practical(n, b) + 1);
    note(w, n.tag + ': completed ' + b.name);
}
function availableDeploymentHQ(
    tag: string,
    id: number | undefined,
    byId: ReadonlyMap<number, Unit>,
): boolean {
    const seen = new Set<number>();
    let current = id ?? null;
    while (current !== null) {
        const h = byId.get(current);
        if (!h || h.tag !== tag || h.kind !== 'hq' || h.strength <= 0 || seen.has(current))
            return false;
        seen.add(current);
        current = h.parent;
    }
    return true;
}

/** Pure fallback proposal; never changes the job or its reserved personnel/gear. */
export function trainingRelocationPreview(w: World, tag: string, id: number) {
    const n = w.nations[tag];
    const j = n?.production.find((x) => x.id === id);
    const b = j && BUILD_ITEMS.find((x) => x.id === j.item);
    if (!n || !j || !b?.kind)
        return { reason: 'Unknown formation order.', fallback: null, clearHQ: false };
    const old = w.provinces.find((p) => p.id === j.province);
    const safe = eligible(old, tag, b);
    const clearHQ = !availableDeploymentHQ(
        tag,
        j.deploymentHQ,
        new Map(w.units.map((u) => [u.id, u])),
    );
    if (b.kind === 'naval' && (!safe || !navalJobEligible(w, n, j.province, b.brigades ?? [])))
        return {
            reason: 'Shipyard unavailable. Hull work cannot be relocated; wait for recovery or cancel.',
            fallback: null,
            clearHQ: false,
        };
    if (safe && !clearHQ) return { reason: null, fallback: null, clearHQ: false };
    const next = safe
        ? old
        : w.provinces
              .filter((p) => eligible(p, tag, b))
              .sort(
                  (a, b) =>
                      (old
                          ? Math.hypot(a.x - old.x, a.y - old.y) -
                            Math.hypot(b.x - old.x, b.y - old.y)
                          : 0) ||
                      b.infrastructure - a.infrastructure ||
                      a.id - b.id,
              )[0];
    return {
        reason: !safe ? 'Training site unavailable.' : 'Designated headquarters unavailable.',
        fallback: next?.id ?? null,
        clearHQ,
    };
}

/** Explicit player/AI acceptance of a freshly revalidated fallback. */
export function relocateTraining(w: World, tag: string, id: number, province: number): boolean {
    const preview = trainingRelocationPreview(w, tag, id);
    if (!preview.reason || preview.fallback === null || preview.fallback !== province) return false;
    const j = w.nations[tag].production.find((x) => x.id === id);
    if (!j) return false;
    j.province = province;
    if (preview.clearHQ) delete j.deploymentHQ;
    note(
        w,
        tag +
            ': training fallback accepted at ' +
            (w.provinces.find((p) => p.id === province)?.name ?? province),
    );
    return true;
}

/** Pure eligibility check; the command rechecks it immediately before transfer. */
export function earlyDeploymentRestriction(w: World, tag: string, id: number): string | null {
    const n = w.nations[tag],
        j = n?.production.find((x) => x.id === id);
    const b = j && BUILD_ITEMS.find((x) => x.id === j.item);
    if (!n || !j || !b || b.kind !== 'land') return 'Only land formations can deploy early.';
    if (
        !Number.isFinite(j.days) ||
        j.days <= 0 ||
        !Number.isFinite(j.progress) ||
        j.progress > j.days
    )
        return 'Invalid training progress.';
    if (
        !eligible(
            w.provinces.find((p) => p.id === j.province),
            tag,
            b,
        )
    )
        return 'Deployment site is unavailable.';
    if (!availableDeploymentHQ(tag, j.deploymentHQ, new Map(w.units.map((u) => [u.id, u]))))
        return 'Designated headquarters unavailable; accept a fallback first.';
    if (j.reservedPersonnel !== buildPersonnel(b, j.reserve))
        return 'Required personnel are not reserved.';
    if (j.progress < j.days * 0.6) return 'At least 60% training is required.';
    if (trainingEquipmentFraction(n, j, b.brigades ?? []) < 0.6)
        return 'At least 60% of each required equipment family is needed.';
    return null;
}
export function deployFormationEarly(w: World, tag: string, id: number): boolean {
    if (earlyDeploymentRestriction(w, tag, id)) return false;
    const n = w.nations[tag],
        j = n.production.find((x) => x.id === id)!;
    const b = BUILD_ITEMS.find((x) => x.id === j.item)!;
    const p = w.provinces.find((x) => x.id === j.province)!;
    complete(w, n, b, p, j);
    n.production = n.production.filter((x) => x.id !== id);
    return true;
}
export function dailyEconomy(w: World): void {
    if (Object.values(w.nations).every((n) => industry(n).lastDay === Math.floor(w.hour / 24)))
        return;
    const provinces = new Map(w.provinces.map((p) => [p.id, p]));
    const byId = new Map(w.units.map((u) => [u.id, u]));
    const controlled = new Map<string, Province[]>(),
        formations = new Map<string, Unit[]>();
    for (const p of w.provinces)
        if (p.terrain !== 'sea') {
            const a = controlled.get(p.controller) ?? [];
            a.push(p);
            controlled.set(p.controller, a);
        }
    for (const u of w.units) {
        const a = formations.get(u.tag) ?? [];
        a.push(u);
        formations.set(u.tag, a);
    }
    const governments = new Map(
        Object.values(w.nations).map((n) => {
            const g = governmentModifiers(w, n.tag),
                policy = ensureCampaign(w).policies[n.tag];
            return [
                n.tag,
                {
                    ...g,
                    industry: g.industry * (policy === 'industry' ? 1.05 : 1),
                    supply: g.supply * (policy === 'logistics' ? 1.08 : 1),
                },
            ] as const;
        }),
    );
    const occupation = new Map(
        w.provinces
            .filter((p) => p.terrain !== 'sea')
            .map((p) => [p.id, occupationModifiers(w, p)]),
    );
    const power = beginIndustryDay(w, {
        population: (p) => populationAt(w, p),
        unavailablePeople: (n) =>
            deployedPersonnel(formations.get(n.tag) ?? []) +
            trainingPersonnel(n) +
            unavailableLosses(manpowerState(n)),
        occupation: (p) => occupation.get(p.id)!,
        government: (n) => governments.get(n.tag)!,
    });
    settleIndustryTrade(w);
    for (const n of Object.values(w.nations).sort((a, b) => a.tag.localeCompare(b.tag))) {
        const knowledge = (n as PracticalNation).practical;
        if (knowledge)
            for (const k of Object.keys(knowledge))
                knowledge[k] = Math.max(0, knowledge[k] * 0.9995);
        const units = formations.get(n.tag) ?? [],
            owned = controlled.get(n.tag) ?? [],
            gov = governments.get(n.tag)!;
        const supplyDemand = units.reduce(
            (a, u) => a + (u.strength > 0 ? Math.max(1, u.brigades.length) : 0),
            0,
        );
        runEnergyAndFuel(n, power.get(n.tag)!, supplyDemand);
        runCivilianEconomy(n, supplyDemand, gov);
        dailyRecruitment(w, n, owned, units, (p) => occupation.get(p.id)!.manpower);
        runIndustryProjects(w, n, provinces);
        dailyProductionLines(w, n, units);
        // Player orders remain at their chosen site until a fallback is accepted.
        // AI uses the exact same preview and command, never an independent teleport.
        if (n.tag !== w.player && n.ai) {
            for (const j of n.production) {
                const b = BUILD_ITEMS.find((x) => x.id === j.item);
                if (!b?.kind || b.kind === 'naval') continue;
                if (
                    eligible(provinces.get(j.province), n.tag, b) &&
                    availableDeploymentHQ(n.tag, j.deploymentHQ, byId)
                )
                    continue;
                const proposal = trainingRelocationPreview(w, n.tag, j.id);
                if (proposal.fallback !== null) relocateTraining(w, n.tag, j.id, proposal.fallback);
            }
        }
        // Replacement and training equipment compete in one physical settlement.
        // Reserve personnel before admitting a valid non-naval job to the pool.
        const reach = replacementReach(w, n);
        const trainees = n.production.flatMap((job) => {
            const b = BUILD_ITEMS.find((x) => x.id === job.item);
            if (
                !b?.kind ||
                b.kind === 'naval' ||
                !eligible(provinces.get(job.province), n.tag, b) ||
                !reach.has(job.province) ||
                !Number.isFinite(job.cost) ||
                job.cost <= 0 ||
                !Number.isFinite(job.days) ||
                job.days <= 0 ||
                !reservePersonnel(n, job, buildPersonnel(b, job.reserve))
            )
                return [];
            return [{ job, brigades: b.brigades ?? [] }];
        });
        dailyEquipment(w, n, units, trainees, reach);
        const capacity = trainingCapacity(n);
        let instructorWork = capacity;
        const day = Math.floor(w.hour / 24);
        const jobWeight = (j: ProductionJob) => (j.priority ?? 50) / 50;
        const canTrain = (j: ProductionJob, b: BuildItem) =>
            reach.has(j.province) &&
            eligible(provinces.get(j.province), n.tag, b) &&
            j.reservedPersonnel === buildPersonnel(b, j.reserve) &&
            Number.isFinite(j.cost) &&
            j.cost > 0 &&
            Number.isFinite(j.days) &&
            j.days > 0;
        // Hull construction is independent of instructors but must finish before
        // equipment-dependent training. All jobs see today's actual equipment.
        const jobs = [...n.production].sort((a, b) => a.id - b.id);
        const offset = jobs.length ? day % jobs.length : 0;
        const ordered = [...jobs.slice(offset), ...jobs.slice(0, offset)];
        const navalReady = new Set<number>();
        for (const j of ordered) {
            const b = BUILD_ITEMS.find((x) => x.id === j.item);
            if (b?.kind === 'naval' && canTrain(j, b) && advanceNavalJob(w, n, j, b.brigades ?? []))
                navalReady.add(j.id);
        }
        const training = new Set(
            ordered
                .filter((j) => {
                    const b = BUILD_ITEMS.find((x) => x.id === j.item);
                    return b?.kind && canTrain(j, b) && j.progress < trainingProgressLimit(n, j, b);
                })
                .map((j) => j.id),
        );
        let remainingTrainingWeight = ordered
            .filter((j) => training.has(j.id))
            .reduce((sum, j) => sum + jobWeight(j), 0);
        const weight = (u: Unit) => 1 + reinforcementPriority(u, byId);
        const candidates = units
            .filter((u) => canReceiveReplacements(u, provinces.get(u.province), reach))
            .map((u) => ({
                u,
                cap: Math.min(
                    Math.max(0, targetPersonnel(n, u) - personnel(u)),
                    Math.ceil((establishment(u.brigades) * 0.02 * u.supply) / 100),
                ),
            }))
            .filter((r) => r.cap > 0)
            .sort((a, b) => a.u.id - b.u.id);
        const replacementWeight = candidates.reduce((sum, r) => sum + weight(r.u), 0);
        const share = replacementWeight / Math.max(1, replacementWeight + remainingTrainingWeight);
        const replacementDemand = Math.min(
            Math.floor(n.resources.manpower),
            candidates.reduce((sum, r) => sum + r.cap, 0),
        );
        const baseReplacements = Math.floor(Math.sqrt(Math.max(0, n.industry?.skilled ?? 0)));
        const reservedPeople = Math.max(
            0,
            Math.min(
                replacementDemand,
                Math.floor(capacity * share * 100) + baseReplacements,
                Math.floor((n.resources.supplies * share) / 0.005),
                Math.floor((n.resources.money * share) / 0.002),
            ),
        );
        // Preserve the replacement share of the same instructors and resources.
        const reservedWork = Math.max(0, (reservedPeople - baseReplacements) / 100);
        // Construction must not spend the funds reserved for personnel or
        // advance before the promised training share.
        const formationJobs = ordered.filter((j) => BUILD_ITEMS.find((b) => b.id === j.item)?.kind);
        const constructionJobs = ordered.filter(
            (j) => !BUILD_ITEMS.find((b) => b.id === j.item)?.kind,
        );
        n.production = [...formationJobs, ...constructionJobs]
            .filter((j) => {
                const b = BUILD_ITEMS.find((x) => x.id === j.item),
                    p = provinces.get(j.province);
                if (
                    !b ||
                    !p ||
                    !eligible(p, n.tag, b) ||
                    !Number.isFinite(j.cost) ||
                    j.cost <= 0 ||
                    !Number.isFinite(j.days) ||
                    j.days <= 0
                )
                    return true;
                if (!reservePersonnel(n, j, buildPersonnel(b, j.reserve))) return true;
                const equipped =
                    !b.kind ||
                    (b.kind === 'naval'
                        ? navalReady.has(j.id)
                        : trainingEquipmentFraction(n, j, b.brigades ?? []) >= 1);
                j.progress = clamp(positive(j.progress), 0, j.days);
                if (b.kind) {
                    if (!canTrain(j, b)) return true;
                    const remaining = Math.max(0, trainingProgressLimit(n, j, b) - j.progress);
                    const facility = Math.max(0, Math.min(1, p.infrastructure / 100));
                    const availableTrainingWork = Math.min(
                        Math.max(0, instructorWork - reservedWork),
                        Math.max(0, n.resources.supplies - reservedPeople * 0.005) / 0.25,
                        Math.max(0, n.resources.money - reservedPeople * 0.002) / 0.12,
                    );
                    const quota =
                        training.has(j.id) && remainingTrainingWeight > 0
                            ? (availableTrainingWork * jobWeight(j)) / remainingTrainingWeight
                            : 0;
                    if (training.has(j.id))
                        remainingTrainingWeight = Math.max(
                            0,
                            remainingTrainingWeight - jobWeight(j),
                        );
                    const specialized = j.progress >= j.days * 0.5 - 1e-8;
                    const fueled =
                        specialized &&
                        (b.kind === 'air' ||
                            b.kind === 'naval' ||
                            (b.brigades ?? []).some((x) =>
                                ['armor', 'motorized', 'mechanized'].includes(x),
                            ));
                    const stageLimit = specialized
                        ? remaining
                        : Math.max(0, Math.min(remaining, j.days * 0.5 - j.progress));
                    const spent = allocateWork(
                        n,
                        null,
                        Math.min(quota, j.cost * facility, stageLimit * j.cost),
                        { supplies: 0.25, money: 0.12, ...(fueled ? { fuel: 0.08 } : {}) },
                        'formation training',
                    );
                    instructorWork = Math.max(0, instructorWork - spent);
                    j.progress = Math.min(j.days, j.progress + spent / j.cost);
                } else if (j.progress < j.days) {
                    const spent = allocateWork(
                        n,
                        'civilian',
                        Math.min(
                            j.cost,
                            (j.days - j.progress) * j.cost,
                            Math.max(0, n.resources.money - reservedPeople * 0.002) / 0.5,
                        ),
                        { metal: 0.5, coal: 0.08, energy: 0.55, money: 0.5 },
                        'construction',
                    );
                    j.progress = Math.min(j.days, j.progress + spent / j.cost);
                }
                if (!equipped || j.progress + 1e-8 < j.days) return true;
                if (b.kind && !availableDeploymentHQ(n.tag, j.deploymentHQ, byId)) return true;
                complete(w, n, b, p, j);
                return false;
            })
            .sort((a, b) => a.id - b.id);
        let reinforce = Math.max(
            0,
            Math.min(
                replacementDemand,
                Math.floor(instructorWork * 100) + baseReplacements,
                Math.floor(n.resources.supplies / 0.005 + 1e-8),
                Math.floor(n.resources.money / 0.002 + 1e-8),
            ),
        );
        const budget = reinforce;
        // Satisfy capped small requests first, then divide the remaining integer
        // budget by priority. Rotate rounding ties over the full candidate list.
        let remainingWeight = replacementWeight;
        const grant = (u: Unit, amount: number) => {
            if (amount <= 0) return;
            const work = allocateWork(
                n,
                null,
                amount,
                { supplies: 0.005, money: 0.002 },
                'personnel reinforcement',
            );
            const before = personnel(u);
            reinforcePersonnel(n, u, (Math.floor(work + 1e-8) * 100) / establishment(u.brigades));
            reinforce -= personnel(u) - before;
        };
        const sorted = [...candidates].sort(
            (a, b) => a.cap / weight(a.u) - b.cap / weight(b.u) || a.u.id - b.u.id,
        );
        const satisfied = new Set<number>();
        for (const r of sorted) {
            if (remainingWeight <= 0 || r.cap * remainingWeight > reinforce * weight(r.u)) break;
            grant(r.u, r.cap);
            remainingWeight -= weight(r.u);
            satisfied.add(r.u.id);
        }
        const pending = candidates.filter((r) => !satisfied.has(r.u.id));
        let slot = remainingWeight > 0 ? day % remainingWeight : 0;
        let rotate = 0;
        while (rotate + 1 < pending.length && slot >= weight(pending[rotate].u)) {
            slot -= weight(pending[rotate].u);
            rotate++;
        }
        for (const r of [...pending.slice(rotate), ...pending.slice(0, rotate)]) {
            const amount = Math.min(
                r.cap,
                reinforce,
                Math.ceil((reinforce * weight(r.u)) / remainingWeight),
            );
            grant(r.u, amount);
            remainingWeight -= weight(r.u);
        }
        const replacementInstructorWork = Math.max(
            0,
            (budget - reinforce - baseReplacements) / 100,
        );
        const ratio = officerRatio(n, units, capacity - instructorWork + replacementInstructorWork);
        for (const u of units)
            if (u.strength > 0 && (u.kind === 'land' || u.kind === 'hq'))
                u.organization = Math.min(u.organization, 30 + 70 * Math.min(1, ratio));
        const l =
            positive(n.leadership) *
            (1 + 0.05 * level(n, 'education')) *
            leadershipShare(n, 'officers');
        n.officers = stock(positive(n.officers) + l * (1 + 0.1 * level(n, 'officer_training')));
        dailyResearch(w, n);
        finishIndustryDay(n);
    }
}
