import { establishment } from './personnel-establishment';
import {
    reservePersonnel,
    reinforcePersonnel,
    dailyRecruitment,
    deployedPersonnel,
    trainingPersonnel,
    targetPersonnel,
    personnel,
    reinforcementPriority,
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
    acquireJobEquipment,
    dailyEquipment,
    dailyProductionLines,
    equipCompletedUnit,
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
// Optional, JSON-serializable nation state; legacy saves need no migration.
type PracticalNation = Nation & { practical?: Record<string, number> };
const practical = (n: Nation, b: BuildItem) =>
    Math.min(20, positive((n as PracticalNation).practical?.[practicalKey(b)] ?? 0));
export function officerRatio(n: Nation, units: readonly Unit[]): number {
    const demand = units.reduce(
        (s, u) => s + (u.tag === n.tag && u.strength > 0 ? Math.max(1, u.brigades.length) * 2 : 0),
        0,
    );
    return demand ? clamp(positive(n.officers) / demand, 0, 1.4) : 1;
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
    if (
        !n ||
        !b ||
        ![25, 50, 75].includes(priority) ||
        buildRestriction(w, tag, item, province, reserve)
    )
        return false;
    if (b.building === 'ic' && n.industry)
        return queueIndustryProject(w, tag, {
            kind: 'expand',
            province,
            sector: 'civilian',
            amount: 1,
        });
    const id = 1 + n.production.reduce((max, j) => Math.max(max, j.id), 0);
    const job = {
        id,
        priority,
        item,
        province,
        progress: 0,
        cost: b.cost,
        days: buildDuration(n, b),
        ...(reserve ? { reserve: true } : {}),
    };
    if (!reservePersonnel(n, job, buildPersonnel(b, reserve))) return false;
    n.production.push(job);
    return true;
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
    const before = n.production.length,
        people = n.resources.manpower;
    for (let k = 0; k < count; k++)
        if (!queueProduction(w, tag, item, province, reserve, priority)) {
            n.production.splice(before);
            n.resources.manpower = people;
            return false;
        }
    if (deploymentHQ !== null)
        for (const j of n.production.slice(before)) j.deploymentHQ = deploymentHQ;
    return true;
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
            organization: 30,
            supply: 0,
            fuel: 0,
            order: [],
            progress: 0,
            parent: null,
            experience: 0,
        };
        equipCompletedUnit(u, j);
        w.units.push(u);
        if (j.deploymentHQ !== undefined && !assignHQ(w, u.id, j.deploymentHQ))
            note(w, n.tag + ': ' + u.name + ' deployed independently; designated HQ unavailable.');
    }
    const knowledge = ((n as PracticalNation).practical ??= {});
    knowledge[practicalKey(b)] = Math.min(20, practical(n, b) + 1);
    note(w, n.tag + ': completed ' + b.name);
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
        dailyEquipment(w, n, units);
        runIndustryProjects(w, n, provinces);
        dailyProductionLines(w, n, units);
        n.production = [...n.production]
            .sort((a, b) => (b.priority ?? 50) - (a.priority ?? 50) || a.id - b.id)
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
                        ? advanceNavalJob(w, n, j, b.brigades ?? [])
                        : acquireJobEquipment(w, n, j, b.brigades ?? []));
                j.progress = clamp(positive(j.progress), 0, j.days);
                if (j.progress < j.days) {
                    const spent = allocateWork(
                        n,
                        'civilian',
                        Math.min(
                            j.cost *
                                (b.building
                                    ? industry(n).civilianPolicy.investment
                                    : industry(n).civilianPolicy.training),
                            (j.days - j.progress) * j.cost,
                        ),
                        b.building
                            ? { metal: 0.5, coal: 0.08, energy: 0.55, money: 0.5 }
                            : { supplies: 0.25, money: 0.12, energy: 0.1 },
                        b.building ? 'construction' : 'training',
                    );
                    j.progress = Math.min(j.days, j.progress + spent / j.cost);
                }
                if (!equipped || j.progress + 1e-8 < j.days) return true;
                complete(w, n, b, p, j);
                return false;
            });
        const ratio = officerRatio(n, units);
        let reinforce = (industry(n).effective.civilian * Math.max(0, n.reinforcementBudget)) / 100;
        for (const u of [...units].sort(
            (a, b) =>
                reinforcementPriority(b, byId) - reinforcementPriority(a, byId) || a.id - b.id,
        )) {
            if (u.strength <= 0) continue;
            const missing = Math.max(0, targetPersonnel(n, u) - personnel(u));
            const amount = Math.min(
                missing,
                n.resources.manpower,
                Math.floor(reinforce * 100),
                Math.ceil(establishment(u.brigades) * 0.02),
            );
            if (amount > 0 && u.supply > 0) {
                const work = allocateWork(
                    n,
                    null,
                    amount,
                    { supplies: 0.005, money: 0.002 },
                    'personnel reinforcement',
                );
                const restored = reinforcePersonnel(
                    n,
                    u,
                    (Math.floor(work) * 100) / establishment(u.brigades),
                );
                reinforce = Math.max(0, reinforce - (restored * establishment(u.brigades)) / 10000);
            }
            if (u.kind === 'land' || u.kind === 'hq')
                u.organization = Math.min(u.organization, 30 + 70 * Math.min(1, ratio));
        }
        const l =
            positive(n.leadership) *
            (1 + 0.05 * level(n, 'education')) *
            leadershipShare(n, 'officers');
        n.officers = stock(positive(n.officers) + l * (1 + 0.1 * level(n, 'officer_training')));
        dailyResearch(w, n);
        finishIndustryDay(n);
    }
}
