import { reserveEquipmentShipment } from './strategy';
import { TECHS } from './economy';
import { governmentModifiers } from './government';
import { addResource, allocateWork, dockAvailableCapacity, industry } from './industrial-core';
import { SECTORS, type EquipmentModel, type Recipe, type Sector } from './industry-types';
import { atWar, leadershipShare, note, type Nation, type World } from './types';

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
export type ResearchInvestment = 'limited' | 'standard' | 'high';
const investmentShare: Record<ResearchInvestment, number> = {
    limited: 0.4,
    standard: 0.7,
    high: 1,
};
export function researchDomain(id: string): ResearchDomain {
    id = id.split(':')[0];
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

// A milestone has exactly one effect: advancing the existing canonical n.tech key.
// Scenario levels are never downgraded. All equipment requirements remain authoritative.
const milestoneLimit = (id: string): number =>
    RESEARCH_TECHS.some((t) => t.id === id)
        ? 1
        : [
                'land_doctrine',
                'air_doctrine',
                'naval_doctrine',
                'officer_training',
                'medicine',
            ].includes(id)
          ? 3
          : 6;
export interface ResearchCapability extends Technology {
    technology: string;
    level: number;
    prerequisites: string[];
    sector: Sector | null;
}
const milestoneId = (id: string, level: number) => id + ':' + level;
export function researchCatalog(): ResearchCapability[] {
    const definitions = [
        ...TECHS,
        ...RESEARCH_TECHS.filter((t) => !TECHS.some((o) => o.id === t.id)),
    ];
    return definitions.flatMap((t) =>
        Array.from({ length: milestoneLimit(t.id) }, (_, index) => {
            const level = index + 1;
            return {
                ...t,
                id: milestoneId(t.id, level),
                name: t.name + ' ' + level,
                technology: t.id,
                level,
                days: t.days * (1 + index * 0.15),
                prerequisites: [
                    ...(index ? [milestoneId(t.id, index)] : []),
                    ...Object.entries(t.requires ?? {}).map(([id, value]) =>
                        milestoneId(id, value),
                    ),
                ],
                sector: sectorFor(t.id),
            };
        }),
    );
}
let capabilityGraph: Map<string, ResearchCapability> | undefined;
const graph = () => (capabilityGraph ??= new Map(researchCatalog().map((c) => [c.id, c])));
const unlocked = (n: Nation, c: ResearchCapability) => (n.tech[c.technology] ?? 0) >= c.level;
function expand(n: Nation, roots: string[], catalog = graph()): string[] | null {
    const visited = new Set<string>(),
        visiting = new Set<string>(),
        result: string[] = [];
    function visit(id: string): boolean {
        const c = catalog.get(id);
        if (!c || visiting.has(id)) return false;
        if (unlocked(n, c) || visited.has(id)) return true;
        visiting.add(id);
        if (!c.prerequisites.every(visit)) return false;
        visiting.delete(id);
        visited.add(id);
        result.push(id);
        return true;
    }
    return roots.every(visit) ? result : null;
}
function rootsFor(n: Nation, id: string): string[] | null {
    const catalog = graph();
    if (catalog.has(id)) return [id];
    const next = milestoneId(id, (n.tech[id] ?? 0) + 1);
    if (catalog.has(next)) return [next];
    const models = n.industry?.models;
    if (!models || !owns(models, id)) return null;
    return Object.entries(models[id].requires ?? {}).map(([key, level]) => milestoneId(key, level));
}
// Fixed catalog alternatives: concrete substitution outcomes, no proposal/offer/adoption.
// Every alternative inherits the base model's existing requirements and adds one milestone.
function installSubstitutionCatalog(n: Nation): void {
    const models = industry(n).models;
    for (const [baseId, id, key] of [
        ['fighter_1936', 'fighter_mixed_capability', 'mixed_airframe'],
        ['fighter_1936', 'fighter_conductor_saving', 'electrical_substitution'],
        ['armor_1936', 'armor_metallurgy_saving', 'material_efficiency'],
    ]) {
        const base = models[baseId];
        if (!base || owns(models, id)) continue;
        const recipe = { ...base.recipe },
            stats = { ...base.stats };
        let work = base.work;
        if (key === 'mixed_airframe') {
            const saved = (recipe.aluminum ?? 0) * 0.4;
            recipe.aluminum = (recipe.aluminum ?? 0) - saved;
            recipe.metal = (recipe.metal ?? 0) + saved * 0.5;
            recipe.energy = (recipe.energy ?? 0) + saved * 0.3;
            stats.speed *= 0.93;
            work *= 1.15;
        } else if (key === 'electrical_substitution') {
            const saved = (recipe.copper ?? 0) * 0.3;
            recipe.copper = (recipe.copper ?? 0) - saved;
            recipe.aluminum = (recipe.aluminum ?? 0) + saved * 1.2;
            stats.reliability *= 0.98;
            work *= 1.1;
        } else {
            const saved = (recipe.rares ?? 0) * 0.35;
            recipe.rares = (recipe.rares ?? 0) - saved;
            recipe.energy = (recipe.energy ?? 0) + saved;
            work *= 1.18;
        }
        models[id] = {
            ...base,
            id,
            name: base.name + ' — ' + key.replaceAll('_', ' '),
            recipe,
            stats,
            work,
            requires: { ...base.requires, [key]: 1 },
            provenance: 'Fixed capability catalog: ' + key,
        };
    }
}
export interface ResearchGoal {
    id: string;
    roots: string[];
    paused: boolean;
}
export interface ResearchProgram {
    // One cumulative fractional progress; theory occupies the first 65% when physical.
    progress: number;
    lastWork: number;
    bottleneck: string;
}
export interface ResearchState {
    investment: ResearchInvestment;
    goals: ResearchGoal[];
    programs: Record<string, ResearchProgram>;
    experience: Record<Sector, number>;
    producedBaseline: Record<number, number>;
    recoveredBaseline: Record<string, number>;
    // Formation training/service experience (hundredths), not movement or losses.
    activity: Record<number, number>;
    licenses: Record<string, { seller: string; source: string; price: number }>;
    capacity: number;
    slots: number;
    budget: number;
    spent: number;
    work: number;
    lastDay: number;
}
declare module './types' {
    interface Nation {
        researchSystem?: ResearchState;
    }
}
export function researchState(n: Nation): ResearchState {
    return (n.researchSystem ??= {
        investment: 'standard',
        goals: [],
        programs: {},
        experience: { civilian: 0, armament: 0, vehicle: 0, aircraft: 0, shipbuilding: 0 },
        producedBaseline: Object.fromEntries(
            (n.industry?.lines ?? []).map((l) => [l.id, l.produced]),
        ),
        recoveredBaseline: { ...n.industry?.recovered },
        activity: {},
        licenses: {},
        capacity: 0,
        slots: 0,
        budget: 0,
        spent: 0,
        work: 0,
        lastDay: -1,
    });
}
export function initializeResearch(w: World): void {
    for (const n of Object.values(w.nations)) {
        installSubstitutionCatalog(n);
        if (!n.researchSystem) {
            const s = researchState(n);
            s.activity = Object.fromEntries(
                w.units
                    .filter((u) => u.tag === n.tag && u.strength > 0)
                    .map((u) => [u.id, Math.floor(bound(u.experience, 100) * 100)]),
            );
        }
    }
}
export function researchGoalPath(n: Nation, id: string): string[] | null {
    const roots = n.researchSystem?.goals.find((g) => g.id === id)?.roots ?? rootsFor(n, id);
    return roots ? expand(n, roots) : null;
}
export function queueResearchGoal(w: World, tag: string, id: string): boolean {
    const n = findNation(w, tag);
    if (!n || typeof id !== 'string') return false;
    const s = researchState(n),
        roots = rootsFor(n, id);
    if (
        !roots ||
        s.goals.length >= graph().size ||
        s.goals.some((g) => g.id === id) ||
        !expand(n, roots)?.length
    )
        return false;
    s.goals.push({ id, roots, paused: false });
    return true;
}
export function setResearchPolicy(
    w: World,
    tag: string,
    policy: { investment: ResearchInvestment },
): boolean {
    const n = findNation(w, tag);
    if (
        !n ||
        !policy ||
        !exactKeys(policy, ['investment']) ||
        !owns(investmentShare, policy.investment)
    )
        return false;
    researchState(n).investment = policy.investment;
    return true;
}
export function pauseResearchGoal(w: World, tag: string, id: string, paused: boolean): boolean {
    const n = findNation(w, tag);
    if (!n || typeof paused !== 'boolean') return false;
    const goal = researchState(n).goals.find((g) => g.id === id);
    if (!goal) return false;
    goal.paused = paused;
    return true;
}
export function cancelResearchGoal(w: World, tag: string, id: string): boolean {
    const n = findNation(w, tag);
    if (!n) return false;
    const s = researchState(n),
        index = s.goals.findIndex((g) => g.id === id);
    if (index < 0) return false;
    s.goals.splice(index, 1);
    return true;
}
export function clearResearchGoals(w: World, tag: string): boolean {
    const n = findNation(w, tag);
    if (!n) return false;
    researchState(n).goals = [];
    return true;
}
export function reorderResearchGoal(w: World, tag: string, id: string, index: number): boolean {
    const n = findNation(w, tag);
    if (!n || !Number.isSafeInteger(index)) return false;
    const goals = researchState(n).goals,
        from = goals.findIndex((g) => g.id === id);
    if (from < 0 || index < 0 || index >= goals.length) return false;
    goals.splice(index, 0, ...goals.splice(from, 1));
    return true;
}
const theoryEnd = (c: ResearchCapability) => (c.sector ? 0.65 : 1);
export function phaseRequirements(
    c: ResearchCapability,
    p: ResearchProgram,
): {
    sector: Sector | null;
    recipe: Recipe;
    end: number;
} {
    if (p.progress < theoryEnd(c))
        return { sector: null, recipe: { money: 0.12 * c.cost }, end: theoryEnd(c) };
    const recipe: Recipe = { money: 0.2 * c.cost, energy: 0.15, metal: 0.12 };
    if (c.sector === 'aircraft') recipe.aluminum = 0.15;
    if (c.sector === 'vehicle') recipe.rubber = 0.05;
    if (c.sector === 'shipbuilding') recipe.rares = 0.05;
    if (c.technology === 'synthetic_fuel') recipe.coal = 0.15;
    if (c.technology === 'synthetic_rubber') recipe.oil = 0.1;
    return { sector: c.sector, recipe, end: 1 };
}
function updateExperience(w: World, n: Nation, s: ResearchState): void {
    const i = industry(n);
    const earned = { civilian: 0, armament: 0, vehicle: 0, aircraft: 0, shipbuilding: 0 };
    for (const line of i.lines) {
        const sector = i.models[line.model]?.sector;
        if (sector)
            earned[sector] +=
                i.lastDay === s.lastDay
                    ? line.output
                    : Math.max(0, line.produced - (s.producedBaseline[line.id] ?? 0));
    }
    s.producedBaseline = Object.fromEntries(i.lines.map((l) => [l.id, l.produced]));
    for (const [id, count] of Object.entries(i.recovered)) {
        const sector = i.models[id]?.sector;
        if (sector) earned[sector] += Math.max(0, count - (s.recoveredBaseline[id] ?? 0));
    }
    s.recoveredBaseline = { ...i.recovered };
    const activity: Record<number, number> = {};
    for (const u of w.units) {
        if (u.tag !== n.tag || u.strength <= 0) continue;
        const observed = Math.floor(bound(u.experience, 100) * 100);
        activity[u.id] = observed;
        // Count completed training and actual experience gains, not position changes.
        const gained = Math.max(0, observed - (s.activity[u.id] ?? 0)) / 100;
        if (gained <= 0) continue;
        for (const [id, count] of Object.entries(u.equipment ?? {})) {
            const sector = i.models[id]?.sector;
            if (sector) earned[sector] += bound(count, 1000000) * Math.min(1, gained / 20);
        }
    }
    s.activity = activity;
    for (const sector of SECTORS)
        s.experience[sector] = bound(
            s.experience[sector] * 0.9995 + Math.min(0.1, Math.log1p(earned[sector]) * 0.01),
            20,
        );
}
const EPS = 1e-8;
const researchEfficiency = (s: ResearchState, c: ResearchCapability) =>
    0.8 + (c.sector ? s.experience[c.sector] : 0) * 0.01;

/** Conditional estimate at the last actual work rate, not a promise of future inputs. */
export function researchEstimateDays(n: Nation, c: ResearchCapability): number | null {
    const s = n.researchSystem,
        p = s?.programs[c.id];
    if (!s || !p || p.bottleneck || p.lastWork <= EPS) return null;
    return ((1 - p.progress) * c.days) / (p.lastWork * researchEfficiency(s, c));
}

/** Pure current-staff/funds forecast; settlement remains authoritative. */
export function researchFundingPreview(w: World, n: Nation) {
    const i = n.industry!;
    const staff = Math.sqrt(bound(i.skilled, Number.MAX_SAFE_INTEGER) / 100);
    const science = bound(
        Math.min(
            staff * (0.25 + 0.025 * bound(n.tech.education ?? 0, 20)),
            bound(n.leadership, 1000) * leadershipShare(n, 'research') + staff * 0.1,
        ) *
            (0.5 + 0.5 * bound(n.unity / 100)) *
            governmentModifiers(w, n.tag).research *
            (1 - 0.005 * bound(n.dissent, 100)),
        24,
    );
    // Fund the cheapest phase before advertising any available program slots.
    const treasury = bound(n.resources.money, Number.MAX_SAFE_INTEGER);
    const capacity = Math.min(
        science * investmentShare[n.researchSystem?.investment ?? 'standard'],
        treasury / 0.12,
    );
    const slots = capacity > EPS ? Math.min(4, 1 + Math.floor(capacity / 5)) : 0;
    const budget = Math.min(treasury, capacity * 0.2);
    return { capacity, slots, budget };
}
export function dailyResearch(w: World, n: Nation): void {
    const s = researchState(n),
        i = industry(n),
        day = Math.floor(w.hour / 24);
    if (s.lastDay === day) return;
    s.lastDay = day;
    const catalog = graph();
    Object.assign(s, researchFundingPreview(w, n));
    s.spent = s.work = 0;
    updateExperience(w, n, s);
    for (const [id, p] of Object.entries(s.programs)) {
        if (unlocked(n, catalog.get(id)!)) delete s.programs[id];
        else {
            p.lastWork = 0;
            p.bottleneck = 'not queued or paused';
        }
    }
    s.goals = s.goals.filter((g) => (expand(n, g.roots, catalog)?.length ?? 0) > 0);
    const blocker = (c: ResearchCapability, p: ResearchProgram): string => {
        const req = phaseRequirements(c, p);
        if (req.sector && i.freeWork[req.sector] <= EPS) return req.sector + ' capacity';
        if (
            req.sector === 'shipbuilding' &&
            Object.keys(i.docks).every((key) => dockAvailableCapacity(n, Number(key)) <= EPS)
        )
            return 'dock capacity';
        return (
            Object.entries(req.recipe).find(
                ([key, rate]) => rate > 0 && n.resources[key as keyof Nation['resources']] <= EPS,
            )?.[0] ?? ''
        );
    };
    const prerequisitesMet = (c: ResearchCapability) =>
        c.prerequisites.every((key) => unlocked(n, catalog.get(key)!));
    const orderedGoals = () => [
        ...new Set(
            s.goals.filter((g) => !g.paused).flatMap((g) => expand(n, g.roots, catalog) ?? []),
        ),
    ];
    // AI fills unused slots, even when its existing prototype is blocked.
    if (n.ai && w.player !== n.tag && s.slots > 0) {
        const queued = new Set(orderedGoals());
        const feasible = (c: ResearchCapability) =>
            prerequisitesMet(c) &&
            !blocker(c, s.programs[c.id] ?? { progress: 0, lastWork: 0, bottleneck: '' });
        const vacancies = s.slots - [...queued].filter((id) => feasible(catalog.get(id)!)).length;
        const eligible = [...catalog.values()].filter(
            (c) => !queued.has(c.id) && !unlocked(n, c) && feasible(c),
        );
        const demand: Partial<Record<Sector, number>> = {};
        for (const line of i.lines) {
            const sector = i.models[line.model]?.sector;
            if (sector)
                demand[sector] =
                    (demand[sector] ?? 0) +
                    Object.values(line.assignments).reduce((a, b) => a + b, 0);
        }
        const scarcity: Record<string, number> = {
            mixed_airframe: i.flows.aluminum.demand - i.flows.aluminum.used,
            material_efficiency: i.flows.rares.demand - i.flows.rares.used,
            electrical_substitution: i.flows.copper.demand - i.flows.copper.used,
            synthetic_fuel: i.flows.fuel.demand - i.flows.fuel.used,
            synthetic_rubber: i.flows.rubber.demand - i.flows.rubber.used,
        };
        const score = (c: ResearchCapability) =>
            (c.sector ? Math.log1p(demand[c.sector] ?? 0) : 0) +
            Math.log1p(Math.max(0, scarcity[c.technology] ?? 0)) * 2 +
            (c.technology === 'industry' ? 1 : 0) -
            c.level * 0.5;
        eligible.sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
        for (const c of eligible.slice(0, Math.max(0, vacancies)))
            queueResearchGoal(w, n.tag, c.id);
    }
    const ordered = orderedGoals();
    for (const id of ordered) s.programs[id] ??= { progress: 0, lastWork: 0, bottleneck: '' };
    // Slots are concurrent shares. Refill them when work finishes or real inputs run out.
    // Every non-final round reaches a phase boundary or excludes an exhausted program.
    const exhausted = new Set<string>();
    for (let round = 0; round <= ordered.length * 3; round++) {
        const remaining = s.capacity - s.work,
            cash = s.budget - s.spent;
        if (remaining <= EPS || cash <= EPS || s.slots === 0) break;
        const eligible = ordered
            .filter((id) => {
                const c = catalog.get(id)!;
                return !unlocked(n, c) && prerequisitesMet(c) && !exhausted.has(id);
            })
            .slice(0, s.slots)
            .map((id) => {
                const c = catalog.get(id)!,
                    p = s.programs[id],
                    req = phaseRequirements(c, p);
                return { id, c, p, req, rate: req.recipe.money ?? 0.12 };
            });
        if (!eligible.length) break;
        const share = Math.min(
            remaining / eligible.length,
            cash / eligible.reduce((sum, item) => sum + item.rate, 0),
        );
        if (share <= EPS) break;
        for (const { id, c, p, req, rate } of eligible) {
            const eff = researchEfficiency(s, c);
            const requested = Math.min(share, ((req.end - p.progress) * c.days) / eff);
            const done = allocateWork(n, req.sector, requested, req.recipe, 'research:' + id);
            s.work += done;
            s.spent += done * rate;
            p.lastWork += done;
            p.progress = Math.min(req.end, p.progress + (done * eff) / c.days);
            if (done + EPS < requested || done <= 0) {
                exhausted.add(id);
                p.bottleneck = blocker(c, p) || 'research funding';
            } else p.bottleneck = '';
            if (req.sector && done > 0)
                s.experience[req.sector] = bound(
                    s.experience[req.sector] + Math.min(0.1, done * 0.01),
                    20,
                );
            if (p.progress >= req.end - EPS && done > 0) {
                if (req.end === 1) {
                    n.tech[c.technology] = Math.max(n.tech[c.technology] ?? 0, c.level);
                    delete s.programs[id];
                    note(w, n.tag + ': completed ' + c.name);
                } else p.progress = req.end;
            }
        }
    }
    for (const id of ordered) {
        const c = catalog.get(id)!,
            p = s.programs[id];
        if (!p) continue;
        if (!prerequisitesMet(c)) p.bottleneck = 'prerequisites';
        else if (exhausted.has(id)) continue;
        else if (s.slots === 0) p.bottleneck = 'research funding or skilled staff';
        else p.bottleneck = blocker(c, p) || (p.lastWork > 0 ? '' : 'waiting for program slot');
    }
    s.goals = s.goals.filter((g) => (expand(n, g.roots, catalog)?.length ?? 0) > 0);
}
function pay(n: Nation, amount: number, label: string): boolean {
    if (!finite(amount) || n.resources.money < amount) return false;
    if (amount === 0) return true;
    const work = allocateWork(n, null, 1, { money: amount }, label);
    if (work >= 1 - 1e-9) return true;
    if (work > 0) addResource(n, 'money', work * amount, label + ':refund');
    return false;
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
        !prerequisite(other, source) ||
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
        const catalog = graph();
        if (
            !exactKeys(s, [
                'investment',
                'goals',
                'programs',
                'experience',
                'producedBaseline',
                'recoveredBaseline',
                'activity',
                'licenses',
                'capacity',
                'slots',
                'budget',
                'spent',
                'work',
                'lastDay',
            ]) ||
            !owns(investmentShare, s.investment) ||
            !finite(s.capacity, 24) ||
            !Number.isInteger(s.slots) ||
            !finite(s.slots, 4) ||
            s.slots !== (s.capacity > EPS ? Math.min(4, 1 + Math.floor(s.capacity / 5)) : 0) ||
            !finite(s.budget, s.capacity * 0.2 + EPS) ||
            !finite(s.spent, s.budget + EPS) ||
            !finite(s.work, s.capacity + EPS) ||
            !Number.isSafeInteger(s.lastDay) ||
            s.lastDay < -1 ||
            !exactKeys(s.experience, SECTORS) ||
            !SECTORS.every((k) => finite(s.experience[k], 20)) ||
            !Array.isArray(s.goals) ||
            s.goals.length > catalog.size ||
            new Set(s.goals.map((g) => g.id)).size !== s.goals.length
        )
            return false;
        for (const g of s.goals) {
            if (
                !exactKeys(g, ['id', 'roots', 'paused']) ||
                typeof g.id !== 'string' ||
                typeof g.paused !== 'boolean' ||
                !Array.isArray(g.roots) ||
                new Set(g.roots).size !== g.roots.length ||
                !expand(n, g.roots, catalog)?.length
            )
                return false;
            const model = n.industry?.models[g.id];
            const validRoots = catalog.has(g.id)
                ? g.roots.length === 1 && g.roots[0] === g.id
                : model
                  ? JSON.stringify(g.roots) ===
                    JSON.stringify(
                        Object.entries(model.requires ?? {}).map(([key, level]) =>
                            milestoneId(key, level),
                        ),
                    )
                  : g.roots.length === 1 && catalog.get(g.roots[0])?.technology === g.id;
            if (!validRoots) return false;
        }
        for (const record of [
            s.programs,
            s.producedBaseline,
            s.recoveredBaseline,
            s.activity,
            s.licenses,
        ])
            if (!record || typeof record !== 'object' || Array.isArray(record)) return false;
        for (const [id, p] of Object.entries(s.programs)) {
            const c = catalog.get(id);
            if (
                !c ||
                unlocked(n, c) ||
                !exactKeys(p, ['progress', 'lastWork', 'bottleneck']) ||
                !finite(p.progress, 1) ||
                p.progress >= 1 ||
                !finite(p.lastWork, s.capacity + EPS) ||
                typeof p.bottleneck !== 'string' ||
                (p.progress > 0 && !c.prerequisites.every((key) => unlocked(n, catalog.get(key)!)))
            )
                return false;
        }
        if (Object.values(s.programs).reduce((sum, p) => sum + p.lastWork, 0) > s.work + EPS)
            return false;
        for (const record of [s.producedBaseline, s.recoveredBaseline, s.activity])
            if (!Object.values(record).every((v) => Number.isSafeInteger(v) && finite(v)))
                return false;
        return Object.entries(s.licenses).every(
            ([id, l]) =>
                exactKeys(l, ['seller', 'source', 'price']) &&
                typeof l.seller === 'string' &&
                typeof l.source === 'string' &&
                finite(l.price) &&
                !!n.industry?.models[id],
        );
    } catch {
        return false;
    }
}
