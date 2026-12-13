import { reserveEquipmentShipment } from './strategy';
import { TECHS } from './economy';
import { governmentModifiers } from './government';
import { addResource, allocateWork, industry } from './industrial-core';
import {
    MATERIALS,
    SECTORS,
    type EquipmentModel,
    type Recipe,
    type Sector,
} from './industry-types';
import { atWar, leadershipShare, note, type Nation, type World } from './types';

export const DISCIPLINES = [
    'physics',
    'engineering',
    'chemistry',
    'electronics',
    'medicine',
    'military',
] as const;
export type Discipline = (typeof DISCIPLINES)[number];
export const RESEARCH_DOMAINS = [
    'land',
    'air',
    'naval',
    'industry',
    'electronics',
    'logistics',
    'science',
] as const;
export type ResearchDomain = (typeof RESEARCH_DOMAINS)[number];
export type ResearchPriority = 'low' | 'normal' | 'high';
export type ResearchInvestment = 'limited' | 'standard' | 'high';
export type ResearchAdoption = 'keep' | 'review' | 'accept';
const priorityWeight: Record<ResearchPriority, number> = { low: 1, normal: 2, high: 4 };
const investmentShare: Record<ResearchInvestment, number> = {
    limited: 0.4,
    standard: 0.7,
    high: 1,
};
export function researchDomain(id: string): ResearchDomain {
    if (id.startsWith('science:') || DISCIPLINES.some((d) => d === id)) return 'science';
    if (['air', 'air_doctrine', 'mixed_airframe'].includes(id)) return 'air';
    if (['naval', 'naval_doctrine'].includes(id)) return 'naval';
    if (
        [
            'infantry',
            'armor',
            'artillery',
            'anti_tank',
            'mechanization',
            'land_doctrine',
            'officer_training',
        ].includes(id)
    )
        return 'land';
    if (['supply', 'logistics'].includes(id)) return 'logistics';
    if (id === 'electrical_substitution') return 'electronics';
    if (['education', 'medicine'].includes(id)) return 'science';
    return 'industry';
}
export type Phase = 'theory' | 'applied' | 'prototype' | 'industrialization';
const PHASES: Phase[] = ['theory', 'applied', 'prototype', 'industrialization'];
type Technology = {
    id: string;
    name: string;
    days: number;
    cost: number;
    requires?: Record<string, number>;
};
export const RESEARCH_TECHS: Technology[] = [
    {
        id: 'extraction',
        name: 'Extraction engineering',
        days: 100,
        cost: 1,
        requires: { industry: 1 },
    },
    {
        id: 'energy_efficiency',
        name: 'Energy efficiency',
        days: 100,
        cost: 1,
        requires: { industry: 1 },
    },
    { id: 'recycling', name: 'Industrial recycling', days: 95, cost: 1, requires: { industry: 1 } },
    {
        id: 'material_efficiency',
        name: 'Alloy-saving metallurgy',
        days: 115,
        cost: 1,
        requires: { industry: 1 },
    },
    {
        id: 'standardization',
        name: 'Precision and standardization',
        days: 110,
        cost: 1,
        requires: { industry: 1 },
    },
    {
        id: 'synthetic_rubber',
        name: 'Synthetic rubber',
        days: 125,
        cost: 1,
        requires: { refining: 1 },
    },
    { id: 'synthetic_fuel', name: 'Synthetic fuel', days: 130, cost: 1, requires: { refining: 1 } },
    {
        id: 'mixed_airframe',
        name: 'Mixed-material airframes',
        days: 115,
        cost: 1,
        requires: { air: 1 },
    },
    {
        id: 'electrical_substitution',
        name: 'Electrical conductor substitution',
        days: 95,
        cost: 1,
        requires: { industry: 1 },
    },
];
// TECHS is accessed only at call time, allowing economy.ts to import this module.
export function researchCatalog(): Technology[] {
    return [...TECHS, ...RESEARCH_TECHS.filter((t) => !TECHS.some((old) => old.id === t.id))];
}
const tech = (id: string) =>
    TECHS.find((t) => t.id === id) ?? RESEARCH_TECHS.find((t) => t.id === id);
const bound = (x: number, max = 1) => Math.min(max, Math.max(0, Number.isFinite(x) ? x : 0));
const finite = (x: unknown, max = Number.MAX_SAFE_INTEGER): x is number =>
    typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= max;
const owns = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);
const findNation = (w: World, tag: string) =>
    typeof tag === 'string' && owns(w.nations, tag) ? w.nations[tag] : undefined;
const exactKeys = (o: object, keys: readonly string[]) =>
    !!o &&
    typeof o === 'object' &&
    !Array.isArray(o) &&
    Object.keys(o).length === keys.length &&
    keys.every((key) => owns(o, key));
const prerequisite = (n: Nation, t: { requires?: Record<string, number> }) =>
    Object.entries(t.requires ?? {}).every(([id, value]) => (n.tech[id] ?? 0) >= value);
const discipline = (id: string): Discipline => {
    if (id.includes('doctrine') || id === 'officer_training') return 'military';
    if (id === 'medicine') return 'medicine';
    if (
        [
            'refining',
            'synthetic_fuel',
            'synthetic_rubber',
            'material_efficiency',
            'recycling',
        ].includes(id)
    )
        return 'chemistry';
    if (id === 'electrical_substitution') return 'electronics';
    if (id === 'education' || id === 'energy_efficiency') return 'physics';
    return 'engineering';
};
const sectorFor = (id: string): Sector | null => {
    if (['air', 'mixed_airframe'].includes(id)) return 'aircraft';
    if (id === 'naval') return 'shipbuilding';
    if (['armor', 'mechanization'].includes(id)) return 'vehicle';
    if (['infantry', 'artillery', 'anti_tank'].includes(id)) return 'armament';
    if (
        RESEARCH_TECHS.some((t) => t.id === id) ||
        ['industry', 'construction', 'supply', 'refining'].includes(id)
    )
        return 'civilian';
    return null;
};
export const EXPERIENCE_KINDS = [
    'production',
    'testing',
    'repair',
    'field',
    'operational',
] as const;
export type ExperienceKind = (typeof EXPERIENCE_KINDS)[number];
export type PracticalExperience = Record<ExperienceKind, number>;
const emptyExperience = (): PracticalExperience => ({
    production: 0,
    testing: 0,
    repair: 0,
    field: 0,
    operational: 0,
});
interface ActivitySnapshot {
    province: number;
    progress: number;
    mission?: string;
    remaining?: number;
}
export interface Organization {
    id: Sector;
    name: string;
    sector: Sector;
    practical: number;
    experience: Record<'production' | 'testing' | 'repair' | 'field' | 'operational', number>;
}
interface ProjectBase {
    id: number;
    phase: Phase;
    progress: number;
    priority: number;
    paused: boolean;
    lastWork: number;
    publicWork: number;
    privateWork: number;
    bottleneck: string;
}
export interface DesignOptions {
    firepower: number;
    protection: number;
    mobility: number;
    reliability: number;
    range: number;
    substitution: 'none' | 'mixed_airframe' | 'electrical_substitution' | 'material_efficiency';
}
export const DEFAULT_DESIGN: DesignOptions = {
    firepower: 0,
    protection: 0,
    mobility: 0,
    reliability: 0,
    range: 0,
    substitution: 'none',
};
export type ResearchProject = ProjectBase &
    (
        | { kind: 'science'; discipline: Discipline; target: number }
        | { kind: 'technology'; technology: string; target: number }
        | {
              kind: 'design';
              base: string;
              model: EquipmentModel;
              commissioned: boolean;
              difficulty: number;
          }
    );
export interface ResearchOffer {
    model: EquipmentModel;
    base: string;
    status: 'pending' | 'adopted' | 'declined';
    fee: number;
}
export interface ResearchState {
    nextId: number;
    publicShare: number;
    investment: ResearchInvestment;
    automation: boolean;
    adoption: ResearchAdoption;
    adoptionCostCap: number;
    priorities: Record<ResearchDomain, ResearchPriority>;
    goals: { id: string; target: number }[];
    autoExcluded: string[];
    knowledge: Record<Discipline, number>;
    organizations: Organization[];
    activity: Record<number, ActivitySnapshot>;
    recoveredBaseline: Record<string, number>;
    fieldBaseline: Record<string, number>;
    projects: ResearchProject[];
    offers: ResearchOffer[];
    licenses: Record<string, { seller: string; source: string; price: number }>;
    capacity: number;
    budget: number;
    publicWork: number;
    privateWork: number;
    spent: number;
    lastDay: number;
}
declare module './types' {
    interface Nation {
        researchSystem?: ResearchState;
    }
}
function fieldTotals(n: Nation): Record<string, number> {
    const i = n.industry;
    return i
        ? Object.fromEntries(
              Object.keys(i.models).map((id) => [
                  id,
                  (i.losses[id] ?? 0) + (i.damaged[id] ?? 0) + (i.recovered[id] ?? 0),
              ]),
          )
        : {};
}
export function researchState(n: Nation): ResearchState {
    const s: ResearchState = (n.researchSystem ??= {
        nextId: 1,
        publicShare: n.tag === 'SOV' ? 100 : n.tag === 'USA' ? 20 : n.tag === 'GER' ? 45 : 50,
        investment: 'standard',
        automation: true,
        adoption: 'review',
        adoptionCostCap: 10,
        priorities: {
            land: 'normal',
            air: 'normal',
            naval: 'normal',
            industry: 'normal',
            electronics: 'normal',
            logistics: 'normal',
            science: 'normal',
        },
        goals: [],
        autoExcluded: [],
        knowledge: {
            physics: 0,
            engineering: 0,
            chemistry: 0,
            electronics: 0,
            medicine: 0,
            military: 0,
        },
        organizations: SECTORS.map((sector) => ({
            id: sector,
            sector,
            name: n.tag + ' ' + sector + ' experience',
            practical: 0,
            experience: emptyExperience(),
        })),
        activity: {},
        recoveredBaseline: { ...n.industry?.recovered },
        fieldBaseline: fieldTotals(n),
        projects: [],
        offers: [],
        licenses: {},
        capacity: 0,
        budget: 0,
        publicWork: 0,
        privateWork: 0,
        spent: 0,
        lastDay: -1,
    });
    return s;
}
export function initializeResearch(w: World): void {
    for (const n of Object.values(w.nations)) researchState(n);
}
export function setResearchPolicy(
    w: World,
    tag: string,
    policy: Partial<
        Pick<
            ResearchState,
            'publicShare' | 'investment' | 'automation' | 'adoption' | 'adoptionCostCap'
        >
    >,
): boolean {
    const n = findNation(w, tag);
    if (!n || !policy || typeof policy !== 'object' || Array.isArray(policy)) return false;
    const keys = Object.keys(policy);
    if (
        keys.some(
            (k) =>
                ![
                    'publicShare',
                    'investment',
                    'automation',
                    'adoption',
                    'adoptionCostCap',
                ].includes(k),
        )
    )
        return false;
    if (
        owns(policy, 'publicShare') &&
        (!Number.isInteger(policy.publicShare) || !finite(policy.publicShare, 100))
    )
        return false;
    if (
        owns(policy, 'investment') &&
        !['limited', 'standard', 'high'].includes(policy.investment ?? '')
    )
        return false;
    if (owns(policy, 'automation') && typeof policy.automation !== 'boolean') return false;
    if (owns(policy, 'adoption') && !['keep', 'review', 'accept'].includes(policy.adoption ?? ''))
        return false;
    if (owns(policy, 'adoptionCostCap') && !finite(policy.adoptionCostCap)) return false;
    Object.assign(researchState(n), policy);
    return true;
}
export function setResearchPriority(
    w: World,
    tag: string,
    domain: ResearchDomain,
    priority: ResearchPriority,
): boolean {
    const n = findNation(w, tag);
    if (!n || !RESEARCH_DOMAINS.includes(domain) || !['low', 'normal', 'high'].includes(priority))
        return false;
    researchState(n).priorities[domain] = priority;
    return true;
}
function base(s: ResearchState): ProjectBase {
    return {
        id: s.nextId++,
        phase: 'theory',
        progress: 0,
        priority: 1,
        paused: false,
        lastWork: 0,
        publicWork: 0,
        privateWork: 0,
        bottleneck: '',
    };
}
function startTechnology(n: Nation, id: string, priority = 1): boolean {
    const t = tech(id),
        s = researchState(n);
    if (
        !t ||
        !prerequisite(n, t) ||
        (n.tech[id] ?? 0) >= 100 ||
        s.projects.length >= 100 ||
        s.projects.some((p) => p.kind === 'technology' && p.technology === id)
    )
        return false;
    s.projects.push({
        ...base(s),
        kind: 'technology',
        technology: id,
        target: (n.tech[id] ?? 0) + 1,
        priority,
    });
    return true;
}
function startScience(n: Nation, d: Discipline, priority = 1): boolean {
    const s = researchState(n);
    if (
        s.knowledge[d] >= 20 ||
        s.projects.length >= 100 ||
        s.projects.some((p) => p.kind === 'science' && p.discipline === d)
    )
        return false;
    s.projects.push({
        ...base(s),
        kind: 'science',
        discipline: d,
        target: Math.min(20, s.knowledge[d] + 1),
        priority,
    });
    return true;
}
// The explicit science namespace disambiguates field medicine from fundamental medicine.
function scienceDiscipline(id: string): Discipline | undefined {
    const name = id.startsWith('science:') ? id.slice(8) : tech(id) ? '' : id;
    return DISCIPLINES.find((d) => d === name);
}
function goalModel(n: Nation, id: string): EquipmentModel | undefined {
    const models = n.industry?.models ?? {};
    return !id.includes('-design-') && !id.includes('-license-') && owns(models, id)
        ? models[id]
        : undefined;
}
function goalValue(n: Nation, id: string): number {
    const d = scienceDiscipline(id);
    if (d) return n.researchSystem?.knowledge[d] ?? 0;
    if (tech(id)) return n.tech[id] ?? 0;
    return n.researchSystem?.offers.filter((o) => o.base === id).length ?? 0;
}
function goalLimit(n: Nation, id: string): number {
    return scienceDiscipline(id) ? 20 : tech(id) ? 100 : goalModel(n, id) ? 100 : 0;
}
// Depth-first prerequisite expansion is deterministic and refuses cycles or invalid catalog edges.
function goalPath(
    n: Nation,
    id: string,
    target: number,
    visiting = new Set<string>(),
): string[] | null {
    if (scienceDiscipline(id)) return goalValue(n, id) >= target ? [] : [id];
    const t = tech(id) ?? goalModel(n, id);
    if (!t || visiting.has(id)) return null;
    if (goalValue(n, id) >= target) return [];
    visiting.add(id);
    const path: string[] = [];
    for (const [req, level] of Object.entries(t.requires ?? {})) {
        if (!tech(req) || !Number.isInteger(level) || !finite(level, 100)) return null;
        const children = goalPath(n, req, level, visiting);
        if (!children) return null;
        path.push(...children);
    }
    visiting.delete(id);
    return [...new Set([...path, id])];
}
export function researchGoalPath(n: Nation, id: string): string[] | null {
    const d = scienceDiscipline(id);
    if (d) id = 'science:' + d;
    const limit = goalLimit(n, id);
    if (!limit) return null;
    const target =
        n.researchSystem?.goals.find((g) => g.id === id)?.target ??
        Math.min(limit, goalValue(n, id) + 1);
    return goalPath(n, id, target);
}
function advanceGoals(w: World, n: Nation, s: ResearchState): void {
    s.goals = s.goals.filter((g) => goalValue(n, g.id) + 1e-8 < g.target);
    for (const goal of s.goals) {
        for (const id of goalPath(n, goal.id, goal.target) ?? []) {
            const d = scienceDiscipline(id);
            if (d) startScience(n, d, 2);
            else if (tech(id)) startTechnology(n, id, 2);
            else commissionDesign(w, n.tag, id, { ...DEFAULT_DESIGN, reliability: 0.25 });
        }
    }
}
export function queueResearchGoal(w: World, tag: string, id: string): boolean {
    const n = findNation(w, tag);
    if (!n || typeof id !== 'string') return false;
    const d = scienceDiscipline(id);
    if (d) id = 'science:' + d;
    const max = goalLimit(n, id);
    if (!max) return false;
    const s = researchState(n),
        current = goalValue(n, id);
    const target = Math.min(max, current + 1);
    const path = goalPath(n, id, target);
    if (current >= max || s.goals.length >= 100 || s.goals.some((g) => g.id === id) || !path)
        return false;
    s.autoExcluded = s.autoExcluded.filter((key) => !path.includes(key));
    s.goals.push({ id, target });
    advanceGoals(w, n, s);
    return true;
}
export function configureResearchProject(
    w: World,
    tag: string,
    id: number,
    priority: number,
    paused: boolean,
): boolean {
    const n = findNation(w, tag);
    if (!n || !finite(priority, 10) || typeof paused !== 'boolean') return false;
    const p = researchState(n).projects.find((item) => item.id === id);
    if (!p) return false;
    Object.assign(p, { priority, paused });
    return true;
}
export function cancelResearchProject(w: World, tag: string, id: number): boolean {
    const n = findNation(w, tag);
    if (!n) return false;
    const s = researchState(n),
        p = s.projects.find((item) => item.id === id);
    if (!p) return false;
    s.projects = s.projects.filter((item) => item.id !== id);
    const key =
        p.kind === 'science'
            ? 'science:' + p.discipline
            : p.kind === 'technology'
              ? p.technology
              : p.base;
    s.goals = s.goals.filter((g) => !(goalPath(n, g.id, g.target) ?? []).includes(key));
    if (!s.autoExcluded.includes(key)) s.autoExcluded.push(key);
    return true;
}
function designValid(o: DesignOptions): boolean {
    return (
        !!o &&
        [o.firepower, o.protection, o.mobility, o.reliability, o.range].every((v) =>
            finite(v, 1),
        ) &&
        ['none', 'mixed_airframe', 'electrical_substitution', 'material_efficiency'].includes(
            o.substitution,
        )
    );
}
export function previewDesign(
    n: Nation,
    modelId: string,
    options: DesignOptions,
): { model: EquipmentModel; difficulty: number } | null {
    // A variant is derived from a catalog design, not recursively stacked bonuses.
    if (typeof modelId !== 'string') return null;
    const original = goalModel(n, modelId);
    if (!original || !designValid(options) || !prerequisite(n, original)) return null;
    const { firepower, protection, mobility, reliability, range, substitution } = options;
    const sum = firepower + protection + mobility + reliability + range;
    const competence =
        n.tech[
            original.sector === 'aircraft'
                ? 'air'
                : original.sector === 'shipbuilding'
                  ? 'naval'
                  : original.sector === 'vehicle'
                    ? 'armor'
                    : 'infantry'
        ] ?? 0;
    if (sum > Math.min(3, 1.5 + 0.25 * competence) || (sum === 0 && substitution === 'none'))
        return null;
    const recipe = { ...original.recipe };
    const stats = { ...original.stats };
    stats.attack *= 1 + firepower * 0.2;
    stats.defense *= 1 + protection * 0.2;
    stats.speed *= (1 + mobility * 0.2) / (1 + protection * 0.1);
    stats.range *= 1 + range * 0.2;
    stats.reliability *= (1 + reliability * 0.15) / (1 + (firepower + mobility) * 0.08);
    for (const key of MATERIALS) if (recipe[key]) recipe[key] *= 1 + sum * 0.08;
    let extra = 0;
    if (substitution !== 'none') {
        if ((n.tech[substitution] ?? 0) < 1) return null;
        if (substitution === 'mixed_airframe') {
            if (original.sector !== 'aircraft' || !(recipe.aluminum && recipe.aluminum > 0))
                return null;
            const saved = recipe.aluminum * 0.4;
            recipe.aluminum -= saved;
            recipe.metal = (recipe.metal ?? 0) + saved * 0.5;
            recipe.energy = (recipe.energy ?? 0) + saved * 0.3;
            stats.speed *= 0.93;
            extra = 0.15;
        } else if (substitution === 'electrical_substitution') {
            if (
                !['aircraft', 'vehicle', 'shipbuilding'].includes(original.sector) ||
                !(recipe.copper && recipe.copper > 0)
            )
                return null;
            const saved = recipe.copper * 0.3;
            recipe.copper -= saved;
            recipe.aluminum = (recipe.aluminum ?? 0) + saved * 1.2;
            stats.reliability *= 0.98;
            extra = 0.1;
        } else {
            if (!(recipe.rares && recipe.rares > 0)) return null;
            const saved = recipe.rares * 0.35;
            recipe.rares -= saved;
            recipe.energy = (recipe.energy ?? 0) + saved;
            extra = 0.18;
        }
    }
    return {
        model: {
            ...original,
            recipe,
            stats,
            work: original.work * (1 + 0.15 * sum + extra),
            requires: {
                ...original.requires,
                ...(substitution !== 'none' ? { [substitution]: 1 } : {}),
            },
            provenance: 'Domestic development: ' + original.id,
        },
        difficulty: 1 + sum * 0.4 + extra * 2,
    };
}
export function commissionDesign(
    w: World,
    tag: string,
    modelId: string,
    options: DesignOptions,
    commissioned = true,
): number | null {
    const n = findNation(w, tag);
    if (!n || typeof commissioned !== 'boolean') return null;
    const s = researchState(n),
        result = previewDesign(n, modelId, options);
    if (
        !result ||
        s.projects.length >= 100 ||
        s.offers.length >= 100 ||
        s.projects.some((p) => p.kind === 'design' && p.base === modelId)
    )
        return null;
    if (commissioned) s.autoExcluded = s.autoExcluded.filter((id) => id !== modelId);
    const b = base(s);
    result.model.id = tag + '-design-' + b.id;
    result.model.name += ' ' + b.id;
    s.projects.push({
        ...b,
        kind: 'design',
        base: modelId,
        model: result.model,
        commissioned,
        difficulty: result.difficulty,
        priority: commissioned ? 3 : 1,
    });
    return b.id;
}
export function phaseRequirements(p: ResearchProject): {
    work: number;
    sector: Sector | null;
    recipe: Recipe;
} {
    const t = p.kind === 'technology' ? tech(p.technology) : undefined;
    const scale =
        p.kind === 'science'
            ? 45 * (1 + p.target * 0.12)
            : p.kind === 'design'
              ? 75 * p.difficulty
              : (t?.days ?? 100) * (1 + (p.target - 1) * 0.15);
    const sector =
        p.kind === 'design'
            ? p.model.sector
            : p.kind === 'technology'
              ? sectorFor(p.technology)
              : null;
    const recipe: Recipe = { money: 0.12 * (t?.cost ?? 1) };
    if (p.phase === 'theory') return { work: scale * 0.4, sector: null, recipe };
    if (p.phase === 'applied') {
        if (sector) recipe.energy = 0.05;
        return { work: scale * 0.25, sector: null, recipe };
    }
    if (p.kind === 'design') {
        for (const key of MATERIALS)
            if (p.model.recipe[key]) recipe[key] = (p.model.recipe[key] ?? 0) * 0.15;
        recipe.energy = 0.15 + (p.model.recipe.energy ?? 0) * 0.15;
    } else if (sector) {
        recipe.energy = 0.15;
        recipe.metal = 0.12;
        if (sector === 'aircraft') recipe.aluminum = 0.15;
        if (sector === 'vehicle') recipe.rubber = 0.05;
        if (sector === 'shipbuilding') recipe.rares = 0.05;
        if (p.kind === 'technology' && p.technology === 'synthetic_fuel') recipe.coal = 0.15;
        if (p.kind === 'technology' && p.technology === 'synthetic_rubber') recipe.oil = 0.1;
    }
    recipe.money = 0.2;
    return { work: scale * (p.phase === 'prototype' ? 0.2 : 0.15), sector, recipe };
}
function domain(p: ResearchProject): Discipline {
    return p.kind === 'science'
        ? p.discipline
        : p.kind === 'technology'
          ? discipline(p.technology)
          : 'engineering';
}
function finalPhase(p: ResearchProject): Phase {
    return p.kind === 'science'
        ? 'theory'
        : p.kind === 'technology' && sectorFor(p.technology) === null
          ? 'applied'
          : 'industrialization';
}
function finishPhase(w: World, n: Nation, s: ResearchState, p: ResearchProject): boolean {
    if (p.phase === 'theory')
        s.knowledge[domain(p)] = bound(
            s.knowledge[domain(p)] + (p.kind === 'science' ? 1 : 0.2),
            20,
        );
    if (p.phase !== finalPhase(p)) {
        p.phase = PHASES[PHASES.indexOf(p.phase) + 1];
        p.progress = 0;
        return false;
    }
    if (p.kind === 'technology') {
        n.tech[p.technology] = Math.max(n.tech[p.technology] ?? 0, p.target);
        note(w, n.tag + ': completed ' + p.technology);
    } else if (p.kind === 'design') {
        if (s.offers.length >= 100)
            s.offers = s.offers.filter((o) => o.status === 'pending').slice(-99);
        s.offers.push({
            model: p.model,
            base: p.base,
            status: 'pending',
            fee: p.commissioned ? 0 : p.model.work * 0.5,
        });
        note(w, n.tag + ': design available: ' + p.model.name);
    }
    return true;
}
export function projectDomain(p: ResearchProject): ResearchDomain {
    if (p.kind === 'science') return 'science';
    if (p.kind === 'technology') return researchDomain(p.technology);
    return p.model.sector === 'aircraft'
        ? 'air'
        : p.model.sector === 'shipbuilding'
          ? 'naval'
          : p.model.sector === 'civilian'
            ? 'industry'
            : 'land';
}
function autoResearch(n: Nation, s: ResearchState): void {
    if (!s.automation || s.capacity <= 0 || n.resources.money <= 0) return;
    let slots = Math.max(
        0,
        3 -
            s.projects.filter(
                (p) => !p.paused && p.priority > 0 && (!p.bottleneck || p.lastWork > 0),
            ).length,
    );
    if (slots === 0) return;
    const i = industry(n);
    const score = (id: string) => {
        const scarcity =
            id === 'mixed_airframe'
                ? i.scarcity.aluminum
                : id === 'electrical_substitution'
                  ? i.scarcity.copper
                  : id === 'material_efficiency'
                    ? i.scarcity.rares
                    : id === 'synthetic_rubber'
                      ? i.scarcity.rubber
                      : id === 'synthetic_fuel'
                        ? i.scarcity.oil
                        : 0;
        return (
            priorityWeight[s.priorities[researchDomain(id)]] +
            bound(scarcity) * 2 -
            goalValue(n, id) * 1.5
        );
    };
    const ids = [...researchCatalog().map((t) => t.id), ...DISCIPLINES.map((d) => 'science:' + d)]
        .map((id) => ({ id, score: score(id) }))
        .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const { id } of ids) {
        if (slots <= 0 || s.projects.length >= 100) break;
        if (s.autoExcluded.includes(id)) continue;
        const d = scienceDiscipline(id);
        if (d ? startScience(n, d) : startTechnology(n, id)) slots--;
    }
}
export function dailyResearch(w: World, n: Nation): void {
    const s = researchState(n),
        i = industry(n),
        day = Math.floor(w.hour / 24);
    if (s.lastDay === day) return;
    s.lastDay = day;
    advanceGoals(w, n, s);
    // One researcher pool shared by both channels; no legacy research points minted.
    const education = bound(n.tech.education ?? 0, 20);
    const staff = Math.sqrt(bound(i.skilled, Number.MAX_SAFE_INTEGER) / 1000);
    s.capacity =
        Math.min(
            24,
            staff * (0.25 + 0.025 * education),
            bound(n.leadership, 1000) * leadershipShare(n, 'research') + staff * 0.1,
        ) *
        (0.5 + 0.5 * bound(n.unity / 100));
    s.capacity = bound(
        s.capacity * governmentModifiers(w, n.tag).research * (1 - 0.005 * bound(n.dissent, 100)),
        24,
    );
    s.capacity *= investmentShare[s.investment];
    s.budget = Math.min(n.resources.money, s.capacity * 0.2);
    autoResearch(n, s);
    s.spent = 0;
    s.publicWork = 0;
    s.privateWork = 0;
    const complete: number[] = [];
    const testing = Object.fromEntries(SECTORS.map((sector) => [sector, 0])) as Record<
        Sector,
        number
    >;
    for (const p of s.projects) {
        p.lastWork = p.publicWork = p.privateWork = 0;
        p.bottleneck = p.paused || p.priority === 0 ? 'paused' : '';
    }
    const active = s.projects
        .filter((p) => !p.paused && p.priority > 0)
        .sort((a, b) => a.id - b.id);
    const weight = (p: ResearchProject) =>
        p.priority * priorityWeight[s.priorities[projectDomain(p)]];
    const efficiency = (p: ResearchProject) => {
        const sector =
            p.kind === 'design'
                ? p.model.sector
                : p.kind === 'technology'
                  ? sectorFor(p.technology)
                  : null;
        const org = s.organizations.find((o) => o.id === sector);
        const militaryPractice =
            domain(p) === 'military'
                ? s.organizations.reduce(
                      (sum, o) => sum + o.experience.field + o.experience.operational,
                      0,
                  ) / SECTORS.length
                : 0;
        return (
            0.75 +
            0.0125 * s.knowledge[domain(p)] +
            0.0125 * bound(Math.max(org?.practical ?? 0, militaryPractice), 20)
        );
    };
    let remaining = s.capacity;
    // Reallocate unused work after shortages; bounded by the number of active projects.
    const eligible = new Set(active);
    for (let round = 0; round <= active.length && remaining > 1e-8 && eligible.size; round++) {
        const pool = remaining;
        const roundBudget = Math.max(0, s.budget - s.spent);
        const total = [...eligible].reduce((sum, p) => sum + weight(p), 0);
        for (const p of eligible) {
            const req = phaseRequirements(p);
            const eff = efficiency(p);
            const requested = Math.min(
                (pool * weight(p)) / total,
                remaining,
                (req.work - p.progress) / eff,
                8 - p.lastWork,
            );
            if (requested <= 1e-8) {
                eligible.delete(p);
                continue;
            }
            const rate = req.recipe.money ?? 0;
            const funded =
                rate > 0
                    ? Math.min(
                          requested,
                          (roundBudget * weight(p)) / total / rate,
                          Math.max(0, s.budget - s.spent) / rate,
                      )
                    : requested;
            const work = allocateWork(n, req.sector, funded, req.recipe, 'research:' + p.id);
            s.spent += work * rate;
            remaining = Math.max(0, remaining - work);
            const publicWork = (work * s.publicShare) / 100;
            p.lastWork += work;
            p.publicWork += publicWork;
            p.privateWork += work - publicWork;
            s.publicWork += publicWork;
            s.privateWork += work - publicWork;
            if (p.phase === 'prototype' && req.sector) testing[req.sector] += work;
            p.progress = Math.min(req.work, p.progress + work * eff);
            if (work + 1e-8 < requested) {
                p.bottleneck =
                    funded + 1e-8 < requested
                        ? 'research budget'
                        : (Object.keys(req.recipe).find((key) => {
                              const k = key as keyof Recipe;
                              return (
                                  (req.recipe[k] ?? 0) > 0 &&
                                  n.resources[k] < (requested - work) * (req.recipe[k] ?? 0)
                              );
                          }) ?? (req.sector ? req.sector + ' capacity' : 'materials or funds'));
                // A cash-share limit is not a physical blocker: unused shares can be reassigned next round.
                if (work + 1e-8 < funded || s.budget - s.spent <= 1e-8) eligible.delete(p);
            }
            if (p.lastWork >= 8 - 1e-8 || p.progress >= req.work - 1e-8) eligible.delete(p);
        }
        if (pool - remaining <= 1e-8) break;
    }
    for (const p of active) {
        if (!p.lastWork && !p.bottleneck) p.bottleneck = 'skilled workforce or capacity';
        if (p.progress >= phaseRequirements(p).work - 1e-8 && finishPhase(w, n, s, p))
            complete.push(p.id);
    }
    s.projects = s.projects.filter((p) => !complete.includes(p.id));
    advanceGoals(w, n, s);
    const activity = Object.fromEntries(SECTORS.map((sector) => [sector, 0])) as Record<
        Sector,
        number
    >;
    const nextActivity: Record<number, ActivitySnapshot> = {};
    const operations = (
        w as World & {
            operations?: {
                missions: Record<number, { mission: string; target: number; remaining: number }>;
            };
        }
    ).operations;
    for (const u of w.units) {
        if (u.tag !== n.tag || u.strength <= 0) continue;
        const op = operations?.missions[u.id];
        const current: ActivitySnapshot = {
            province: u.province,
            progress: u.progress,
            ...(op ? { mission: op.mission + ':' + op.target, remaining: op.remaining } : {}),
        };
        const previous = s.activity[u.id];
        nextActivity[u.id] = current;
        // An order alone earns nothing: observe actual movement or a processed mission tick.
        if (
            !previous ||
            !(
                current.province !== previous.province ||
                (u.order.length > 0 && current.progress > previous.progress) ||
                (current.mission !== undefined &&
                    current.mission === previous.mission &&
                    (current.remaining ?? 0) < (previous.remaining ?? 0))
            )
        )
            continue;
        for (const [id, count] of Object.entries(u.equipment ?? {})) {
            const model = i.models[id];
            if (model) activity[model.sector] += bound(count, 1000000);
        }
    }
    s.activity = nextActivity;
    const field = fieldTotals(n);
    const repair = { ...i.recovered };
    const delta = (now: Record<string, number>, before: Record<string, number>, sector: Sector) =>
        Object.entries(now).reduce(
            (sum, [id, count]) =>
                sum +
                (i.models[id]?.sector === sector ? Math.max(0, count - (before[id] ?? 0)) : 0),
            0,
        );
    for (const o of s.organizations) {
        const volume = i.lines.reduce(
            (sum, line) =>
                sum + (i.models[line.model]?.sector === o.sector ? bound(line.output, 1000000) : 0),
            0,
        );
        const earned: PracticalExperience = {
            production: volume,
            testing: testing[o.sector],
            repair: delta(repair, s.recoveredBaseline, o.sector),
            field: delta(field, s.fieldBaseline, o.sector),
            operational: activity[o.sector],
        };
        const experience = o.experience!;
        for (const k of EXPERIENCE_KINDS)
            experience[k] = bound(
                experience[k] * 0.9995 + Math.min(0.1, Math.log1p(earned[k]) * 0.01),
                20,
            );
        o.practical = bound(
            EXPERIENCE_KINDS.reduce((sum, k) => sum + experience[k], 0),
            20,
        );
    }
    s.recoveredBaseline = repair;
    s.fieldBaseline = field;
    // An autonomous design is initiated only on a stable cadence, not every tick.
    if (day % 30 === 0 && s.automation && s.offers.length < 20 && s.projects.length < 8) {
        const candidates = Object.values(i.models).filter(
            (m) =>
                !m.id.includes('-design-') &&
                !m.id.includes('-license-') &&
                !s.autoExcluded.includes(m.id) &&
                i.effective[m.sector] > 0 &&
                prerequisite(n, m) &&
                !s.offers.some((o) => o.base === m.id) &&
                !s.projects.some((p) => p.kind === 'design' && p.base === m.id),
        );
        const m = candidates[0];
        if (m) {
            const alternative =
                m.sector === 'aircraft' &&
                (n.tech.mixed_airframe ?? 0) > 0 &&
                (m.recipe.aluminum ?? 0) > 0 &&
                i.scarcity.aluminum > 0.3
                    ? 'mixed_airframe'
                    : 'none';
            commissionDesign(
                w,
                n.tag,
                m.id,
                { ...DEFAULT_DESIGN, reliability: 0.25, substitution: alternative },
                false,
            );
        }
    }
    for (const offer of s.offers) {
        if (offer.status !== 'pending') continue;
        if (s.adoption === 'keep') adoptResearchOffer(w, n.tag, offer.model.id, false);
        else if (s.adoption === 'accept' && offer.fee <= s.adoptionCostCap) {
            const original = i.models[offer.base];
            if (
                original &&
                offer.model.work <= original.work * 1.15 &&
                Object.keys(original.stats).every(
                    (key) =>
                        offer.model.stats[key as keyof typeof original.stats] >=
                        original.stats[key as keyof typeof original.stats],
                ) &&
                Object.keys(original.stats).some(
                    (key) =>
                        offer.model.stats[key as keyof typeof original.stats] >
                        original.stats[key as keyof typeof original.stats],
                )
            )
                adoptResearchOffer(w, n.tag, offer.model.id, true);
        }
    }
}
function pay(n: Nation, amount: number, label: string): boolean {
    if (!finite(amount) || n.resources.money < amount) return false;
    if (amount === 0) return true;
    const work = allocateWork(n, null, 1, { money: amount }, label);
    if (work >= 1 - 1e-9) return true;
    if (work > 0) addResource(n, 'money', work * amount, label + ':refund');
    return false;
}
export function adoptResearchOffer(w: World, tag: string, id: string, accept: boolean): boolean {
    const n = findNation(w, tag);
    if (!n || typeof id !== 'string' || typeof accept !== 'boolean') return false;
    const offer = researchState(n).offers.find((o) => o.model.id === id && o.status === 'pending');
    if (!offer) return false;
    if (!accept) {
        offer.status = 'declined';
        return true;
    }
    if (
        owns(industry(n).models, id) ||
        !prerequisite(n, offer.model) ||
        !pay(n, offer.fee, 'research:adoption')
    )
        return false;
    industry(n).models[id] = structuredClone(offer.model);
    offer.status = 'adopted';
    return true;
}
export function researchPartnerAllowed(w: World, buyer: string, seller: string): boolean {
    const a = findNation(w, buyer),
        b = findNation(w, seller);
    if (!a || !b || buyer === seller || atWar(w, buyer, seller)) return false;
    if (a.laws['embargo:' + seller] === 'true' || b.laws['embargo:' + buyer] === 'true')
        return false;
    if ([a, b].some((n) => ['closed', 'embargo', 'autarky'].includes(n.laws.trade))) return false;
    const relations = Math.min(a.relations[seller] ?? 0, b.relations[buyer] ?? 0);
    const allied =
        !!a.faction && !['none', 'neutral'].includes(a.faction) && a.faction === b.faction;
    return (
        relations >= -25 &&
        (allied ||
            relations >= 25 ||
            ![a, b].some((n) => ['restricted', 'limited'].includes(n.laws.trade)))
    );
}
export function licenseResearchModel(
    w: World,
    buyer: string,
    seller: string,
    modelId: string,
): boolean {
    if (typeof modelId !== 'string' || !researchPartnerAllowed(w, buyer, seller)) return false;
    const n = w.nations[buyer],
        other = w.nations[seller],
        source = industry(other).models[modelId];
    if (
        !owns(industry(other).models, modelId) ||
        !source ||
        !prerequisite(n, source) ||
        industry(n).effective[source.sector] <= 0
    )
        return false;
    const id = buyer + '-license-' + seller + '-' + modelId,
        s = researchState(n);
    if (owns(s.licenses, id) || owns(industry(n).models, id)) return false;
    const price = Math.max(10, source.work * 5);
    if (!pay(n, price, 'research:license')) return false;
    addResource(other, 'money', price, 'research:license-income');
    industry(n).models[id] = {
        ...structuredClone(source),
        id,
        provenance: 'License from ' + seller + ': ' + modelId,
    };
    s.licenses[id] = { seller, source: modelId, price };
    return true;
}
export function procureResearchEquipment(
    w: World,
    buyer: string,
    seller: string,
    modelId: string,
    count: number,
): boolean {
    if (
        typeof modelId !== 'string' ||
        !researchPartnerAllowed(w, buyer, seller) ||
        !Number.isSafeInteger(count) ||
        count <= 0
    )
        return false;
    const n = w.nations[buyer],
        other = w.nations[seller],
        src = industry(other),
        dst = industry(n);
    const licensedId = Object.entries(researchState(n).licenses).find(
        ([, l]) => l.seller === seller && l.source === modelId,
    )?.[0];
    const localId = owns(dst.models, modelId) ? modelId : licensedId;
    const model = src.models[modelId],
        own = localId ? dst.models[localId] : undefined;
    // Procurement is inventory transfer, not an implicit manufacturing license.
    if (
        !owns(src.models, modelId) ||
        !model ||
        !own ||
        !localId ||
        JSON.stringify(own.recipe) !== JSON.stringify(model.recipe) ||
        JSON.stringify(own.stats) !== JSON.stringify(model.stats) ||
        (src.inventory[modelId] ?? 0) < count
    )
        return false;
    const price = count * Math.max(1, model.work);
    if (
        n.resources.money < price ||
        !reserveEquipmentShipment(w, seller, buyer, count * model.work * 0.05)
    )
        return false;
    if (!pay(n, price, 'research:procurement')) return false;
    addResource(other, 'money', price, 'research:procurement-income');
    src.inventory[modelId] -= count;
    dst.inventory[localId] = (dst.inventory[localId] ?? 0) + count;
    return true;
}
export function validateResearch(n: Nation): boolean {
    const s = n.researchSystem;
    if (!s) return false;
    try {
        if (
            !exactKeys(s, [
                'nextId',
                'publicShare',
                'investment',
                'automation',
                'adoption',
                'adoptionCostCap',
                'priorities',
                'goals',
                'autoExcluded',
                'knowledge',
                'organizations',
                'activity',
                'recoveredBaseline',
                'fieldBaseline',
                'projects',
                'offers',
                'licenses',
                'capacity',
                'budget',
                'publicWork',
                'privateWork',
                'spent',
                'lastDay',
            ]) ||
            !Number.isSafeInteger(s.nextId) ||
            s.nextId < 1 ||
            !Number.isInteger(s.publicShare) ||
            !finite(s.publicShare, 100) ||
            !['limited', 'standard', 'high'].includes(s.investment) ||
            typeof s.automation !== 'boolean' ||
            !['keep', 'review', 'accept'].includes(s.adoption) ||
            !finite(s.adoptionCostCap) ||
            !finite(s.capacity, 24) ||
            !finite(s.budget, s.capacity * 0.2 + 1e-8) ||
            !finite(s.publicWork, 24) ||
            !finite(s.privateWork, 24) ||
            s.publicWork + s.privateWork > s.capacity + 1e-8 ||
            !finite(s.spent) ||
            s.spent > s.budget + 1e-8 ||
            !Number.isSafeInteger(s.lastDay) ||
            s.lastDay < -1 ||
            !exactKeys(s.knowledge, DISCIPLINES) ||
            !DISCIPLINES.every((d) => finite(s.knowledge[d], 20)) ||
            !exactKeys(s.priorities, RESEARCH_DOMAINS) ||
            !RESEARCH_DOMAINS.every((d) => ['low', 'normal', 'high'].includes(s.priorities[d])) ||
            !Array.isArray(s.goals) ||
            s.goals.length > 100 ||
            new Set(s.goals.map((g) => g.id)).size !== s.goals.length ||
            !s.goals.every(
                (g) =>
                    exactKeys(g, ['id', 'target']) &&
                    typeof g.id === 'string' &&
                    finite(g.target, goalLimit(n, g.id)) &&
                    g.target > goalValue(n, g.id) &&
                    (scienceDiscipline(g.id)
                        ? g.id.startsWith('science:')
                        : Number.isInteger(g.target)) &&
                    !!goalPath(n, g.id, g.target),
            ) ||
            !Array.isArray(s.autoExcluded) ||
            new Set(s.autoExcluded).size !== s.autoExcluded.length ||
            !s.autoExcluded.every(
                (id) =>
                    typeof id === 'string' &&
                    goalLimit(n, id) > 0 &&
                    (!scienceDiscipline(id) || id.startsWith('science:')),
            ) ||
            !Array.isArray(s.organizations) ||
            s.organizations.length !== SECTORS.length ||
            new Set(s.organizations.map((o) => o.id)).size !== SECTORS.length ||
            !s.organizations.every(
                (o) =>
                    SECTORS.includes(o.id) &&
                    o.sector === o.id &&
                    typeof o.name === 'string' &&
                    exactKeys(o, ['id', 'name', 'sector', 'practical', 'experience']) &&
                    exactKeys(o.experience, EXPERIENCE_KINDS) &&
                    finite(o.practical, 20) &&
                    EXPERIENCE_KINDS.every((k) => finite(o.experience?.[k], 20)),
            ) ||
            !Array.isArray(s.projects) ||
            s.projects.length > 100 ||
            !Array.isArray(s.offers) ||
            s.offers.length > 100 ||
            !s.licenses ||
            typeof s.licenses !== 'object' ||
            Array.isArray(s.licenses)
        )
            return false;
        for (const baseline of [s.recoveredBaseline, s.fieldBaseline])
            if (
                !baseline ||
                Array.isArray(baseline) ||
                typeof baseline !== 'object' ||
                !Object.values(baseline).every((x) => finite(x))
            )
                return false;
        if (
            !s.activity ||
            Array.isArray(s.activity) ||
            typeof s.activity !== 'object' ||
            !Object.entries(s.activity).every(
                ([id, a]) =>
                    /^\d+$/.test(id) &&
                    Number.isSafeInteger(a.province) &&
                    finite(a.progress) &&
                    (a.mission === undefined
                        ? a.remaining === undefined
                        : typeof a.mission === 'string' && finite(a.remaining)),
            )
        )
            return false;
        const modelValid = (m: EquipmentModel) =>
            !!m &&
            typeof m.id === 'string' &&
            !!m.id &&
            typeof m.name === 'string' &&
            typeof m.family === 'string' &&
            typeof m.provenance === 'string' &&
            SECTORS.includes(m.sector) &&
            finite(m.work) &&
            m.work > 0 &&
            ['attack', 'defense', 'speed', 'reliability', 'range'].every((k) => owns(m.stats, k)) &&
            Object.values(m.stats).every((x) => finite(x)) &&
            Object.entries(m.recipe).every(
                ([k, x]) =>
                    [...MATERIALS, 'energy', 'money', 'fuel', 'supplies'].includes(k) && finite(x),
            ) &&
            Object.entries(m.requires ?? {}).every(([k, x]) => !!tech(k) && finite(x, 100));
        const ids = new Set<number>(),
            techIds = new Set<string>(),
            scienceIds = new Set<string>(),
            designBases = new Set<string>();
        const commonProjectKeys = [
            'id',
            'kind',
            'phase',
            'progress',
            'priority',
            'paused',
            'lastWork',
            'publicWork',
            'privateWork',
            'bottleneck',
        ];
        for (const p of s.projects) {
            if (
                !Number.isSafeInteger(p.id) ||
                p.id < 1 ||
                p.id >= s.nextId ||
                ids.has(p.id) ||
                !PHASES.includes(p.phase) ||
                !finite(p.priority, 10) ||
                !finite(p.publicWork, 24) ||
                !finite(p.privateWork, 24) ||
                Math.abs(p.publicWork + p.privateWork - p.lastWork) > 1e-8 ||
                typeof p.paused !== 'boolean' ||
                !finite(p.lastWork, 8 + 1e-8) ||
                typeof p.bottleneck !== 'string'
            )
                return false;
            ids.add(p.id);
            if (p.kind === 'technology') {
                if (
                    !exactKeys(p, [...commonProjectKeys, 'technology', 'target']) ||
                    !tech(p.technology) ||
                    techIds.has(p.technology) ||
                    !Number.isInteger(p.target) ||
                    p.target !== (n.tech[p.technology] ?? 0) + 1 ||
                    p.target > 100
                )
                    return false;
                techIds.add(p.technology);
            } else if (p.kind === 'science') {
                if (
                    !exactKeys(p, [...commonProjectKeys, 'discipline', 'target']) ||
                    !DISCIPLINES.includes(p.discipline) ||
                    scienceIds.has(p.discipline) ||
                    !finite(p.target, 20) ||
                    p.target <= 0
                )
                    return false;
                scienceIds.add(p.discipline);
            } else if (p.kind === 'design') {
                if (
                    !exactKeys(p, [
                        ...commonProjectKeys,
                        'base',
                        'model',
                        'commissioned',
                        'difficulty',
                    ]) ||
                    !goalModel(n, p.base) ||
                    designBases.has(p.base) ||
                    p.model.id !== n.tag + '-design-' + p.id ||
                    !modelValid(p.model) ||
                    !finite(p.difficulty, 4) ||
                    p.difficulty < 1 ||
                    typeof p.commissioned !== 'boolean'
                )
                    return false;
                designBases.add(p.base);
            } else return false;
            if (
                PHASES.indexOf(p.phase) > PHASES.indexOf(finalPhase(p)) ||
                !finite(p.progress, phaseRequirements(p).work)
            )
                return false;
        }
        if (
            s.projects.reduce((sum, p) => sum + p.publicWork, 0) > s.publicWork + 1e-8 ||
            s.projects.reduce((sum, p) => sum + p.privateWork, 0) > s.privateWork + 1e-8
        )
            return false;
        const offered = new Set<string>();
        for (const o of s.offers) {
            if (
                !modelValid(o.model) ||
                offered.has(o.model.id) ||
                !owns(n.industry?.models ?? {}, o.base) ||
                !exactKeys(o, ['model', 'base', 'status', 'fee']) ||
                !['pending', 'adopted', 'declined'].includes(o.status) ||
                !finite(o.fee) ||
                (o.status === 'adopted' && !owns(n.industry?.models ?? {}, o.model.id))
            )
                return false;
            offered.add(o.model.id);
        }
        return Object.entries(s.licenses).every(
            ([id, l]) =>
                owns(n.industry?.models ?? {}, id) &&
                typeof l.seller === 'string' &&
                l.seller !== n.tag &&
                typeof l.source === 'string' &&
                finite(l.price),
        );
    } catch {
        return false;
    }
}
