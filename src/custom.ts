import type { World, Resource, Unit } from './types';
import { BUILD_ITEMS } from './economy/economy';
import { researchCatalog } from './economy/research-system';
import { equipmentRequirements, EQUIPMENT_CATALOG } from './economy/equipment';

// Original CGM-inspired budgets; independent categories, no point conversion.
export const CUSTOM_BUDGETS = Object.freeze({ diplomacy: 20, technology: 20, deployment: 30 });
export const CUSTOM_DIPLOMACY_OPTIONS = [
    { id: 'neutrality', label: 'Reduce neutrality by 5', points: 5, change: 5 },
    { id: 'relations', label: 'Improve bilateral relations by 20', points: 4, change: 20 },
] as const;
export const CUSTOM_TECH_OPTIONS = researchCatalog()
    .filter((t) => t.level === 1)
    .map((t) => ({
        ...t,
        id: t.technology,
        points: Math.ceil((t.days * t.cost) / 30),
    }));
export const CUSTOM_DEPLOYMENT_OPTIONS = BUILD_ITEMS.filter((b) => b.kind && b.brigades).map(
    (b) => {
        const work = b.cost * b.days;
        const fueled =
            b.kind === 'air' ||
            b.kind === 'naval' ||
            b.brigades!.some((x) => x === 'armor' || x === 'motorized');
        const gear = Object.fromEntries(
            Object.entries(equipmentRequirements(b.brigades!)).map(([family, count]) => [
                family + '_1936',
                count,
            ]),
        );
        const inputs: Partial<Record<Resource, number>> = {};
        for (const [id, count] of Object.entries(gear)) {
            const m = EQUIPMENT_CATALOG[id];
            if (!m) throw Error('Missing starting equipment ' + id);
            for (const [key, rate] of Object.entries(m.recipe)) {
                const k = (key === 'energy' ? 'coal' : key) as Resource;
                inputs[k] =
                    (inputs[k] ?? 0) + rate * count * m.work * (key === 'energy' ? 0.45 : 1);
            }
        }
        return {
            ...b,
            gear,
            points: Math.ceil(work / 100),
            resources: {
                manpower: b.manpower ?? 0,
                ...inputs,
                money: Math.ceil(work / 20),
                supplies: Math.ceil(work / 30),
                fuel: fueled ? Math.ceil(work / 40) : 0,
            },
        };
    },
);

export interface CustomSetup {
    tag: string;
    neutralitySteps: number;
    relations: string[];
    technology: string[];
    deployments: { item: string; province: number; count: number }[];
}
type Budget = Record<keyof typeof CUSTOM_BUDGETS, number>;
type ResourceCosts = Partial<Record<Resource, number>>;
export interface CustomResult {
    ok: boolean;
    errors: string[];
    spent: Budget;
    remaining: Budget;
    resources: ResourceCosts;
}
type CustomWorld = World & { customSetupApplied?: boolean };
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
export function createCustomSetup(tag: string): CustomSetup {
    return { tag, neutralitySteps: 0, relations: [], technology: [], deployments: [] };
}

// Validate against the fresh world and build a transaction without mutating it.
function prepare(w: World, setup: CustomSetup) {
    const errors: string[] = [],
        spent: Budget = { diplomacy: 0, technology: 0, deployment: 0 };
    const resources: ResourceCosts = {},
        tech: Record<string, number> = {},
        units: Unit[] = [];
    const relations: Record<string, number> = {};
    let neutrality = 0;
    const n =
        setup && typeof setup.tag === 'string' && own(w.nations, setup.tag)
            ? w.nations[setup.tag]
            : undefined;
    if (!n || setup.tag !== w.player) errors.push('Setup must target the player nation');
    if ((w as CustomWorld).customSetupApplied) errors.push('Custom setup already applied');
    if (n && setup.tag === w.player) {
        neutrality = n.neutrality;
        if (
            !Number.isSafeInteger(setup.neutralitySteps) ||
            setup.neutralitySteps < 0 ||
            setup.neutralitySteps > 4
        )
            errors.push('Invalid neutrality steps');
        else {
            const reduction = setup.neutralitySteps * CUSTOM_DIPLOMACY_OPTIONS[0].change;
            spent.diplomacy += setup.neutralitySteps * CUSTOM_DIPLOMACY_OPTIONS[0].points;
            if (reduction > neutrality) errors.push('Neutrality would fall below zero');
            neutrality -= reduction;
        }
        if (!Array.isArray(setup.relations) || setup.relations.length > 5)
            errors.push('Invalid relation selections');
        else
            for (const tag of setup.relations) {
                if (
                    typeof tag !== 'string' ||
                    tag === n.tag ||
                    !own(w.nations, tag) ||
                    own(relations, tag)
                ) {
                    errors.push('Invalid or duplicate relation target');
                    continue;
                }
                const before = n.relations[tag] ?? 0,
                    reverse = w.nations[tag].relations[n.tag] ?? 0;
                if (before + 20 > 100 || reverse + 20 > 100) {
                    errors.push('Relations would exceed 100');
                    continue;
                }
                relations[tag] = before + 20;
                spent.diplomacy += CUSTOM_DIPLOMACY_OPTIONS[1].points;
            }
        // One level per selected tech; evaluate prerequisites against final levels.
        if (!Array.isArray(setup.technology) || setup.technology.length > 20)
            errors.push('Invalid technology selections');
        else
            for (const id of setup.technology) {
                const option = CUSTOM_TECH_OPTIONS.find((t) => t.id === id);
                if (!option || own(tech, id)) {
                    errors.push('Unknown or duplicate technology');
                    continue;
                }
                const before = n.tech[id] ?? 0;
                if (!Number.isSafeInteger(before) || before < 0 || before >= 100) {
                    errors.push('Invalid technology level');
                    continue;
                }
                tech[id] = before + 1;
                spent.technology += option.points;
            }
        for (const id of Object.keys(tech)) {
            const option = CUSTOM_TECH_OPTIONS.find((t) => t.id === id)!;
            if (
                !Object.entries(option.requires ?? {}).every(
                    ([key, level]) => (tech[key] ?? n.tech[key] ?? 0) >= level,
                )
            )
                errors.push('Missing prerequisite for ' + id);
        }
        const provinces = new Map(w.provinces.map((p) => [p.id, p]));
        let next = w.nextUnitId;
        if (!Array.isArray(setup.deployments) || setup.deployments.length > 30)
            errors.push('Invalid deployment selections');
        else
            for (const d of setup.deployments) {
                if (!d || !Number.isSafeInteger(d.count) || d.count < 1 || d.count > 30) {
                    errors.push('Invalid deployment count');
                    continue;
                }
                const option = CUSTOM_DEPLOYMENT_OPTIONS.find((b) => b.id === d.item),
                    p = provinces.get(d.province);
                if (
                    !option ||
                    !p ||
                    p.terrain === 'sea' ||
                    p.controller !== n.tag ||
                    p.owner !== n.tag ||
                    (option.kind === 'air' && p.airbase <= 0) ||
                    (option.kind === 'naval' && p.port <= 0)
                ) {
                    errors.push('Invalid deployment item or location');
                    continue;
                }
                spent.deployment += option.points * d.count;
                for (const [key, value] of Object.entries(option.resources) as [Resource, number][])
                    resources[key] = (resources[key] ?? 0) + value * d.count;
                if (spent.deployment > CUSTOM_BUDGETS.deployment) continue;
                for (let i = 0; i < d.count; i++) {
                    if (
                        !Number.isSafeInteger(next) ||
                        next < 1 ||
                        next >= Number.MAX_SAFE_INTEGER
                    ) {
                        errors.push('Invalid unit ID');
                        break;
                    }
                    const id = next++;
                    units.push({
                        id,
                        name: option.name + ' ' + id,
                        tag: n.tag,
                        province: p.id,
                        kind: option.kind!,
                        brigades: [...option.brigades!],
                        strength: 100,
                        equipment: { ...option.gear },
                        organization: 80,
                        supply: 0,
                        fuel: 0,
                        order: [],
                        progress: 0,
                        parent: null,
                        experience: 0,
                    });
                }
            }
        for (const [key, value] of Object.entries(resources) as [Resource, number][])
            if (!Number.isFinite(n.resources[key]) || n.resources[key] < value)
                errors.push('Insufficient ' + key);
        if (units.some((u) => w.units.some((v) => v.id === u.id))) errors.push('Unit ID collision');
    }
    const remaining = {
        diplomacy: CUSTOM_BUDGETS.diplomacy - spent.diplomacy,
        technology: CUSTOM_BUDGETS.technology - spent.technology,
        deployment: CUSTOM_BUDGETS.deployment - spent.deployment,
    };
    for (const key of Object.keys(remaining) as (keyof Budget)[])
        if (remaining[key] < 0) errors.push('Exceeded ' + key + ' budget');
    const result: CustomResult = { ok: errors.length === 0, errors, spent, remaining, resources };
    return { result, n, neutrality, relations, tech, units };
}
export function validateCustomSetup(w: World, setup: CustomSetup): CustomResult {
    return prepare(w, setup).result;
}

// Call once after newWorld and before the first tick. Failed transactions are inert.
export function applyCustomSetup(w: World, setup: CustomSetup): CustomResult {
    const p = prepare(w, setup);
    if (!p.result.ok || !p.n) return p.result;
    const n = p.n;
    n.neutrality = p.neutrality;
    for (const [tag, value] of Object.entries(p.relations)) {
        n.relations[tag] = value;
        const target = w.nations[tag];
        target.relations[n.tag] = (target.relations[n.tag] ?? 0) + 20;
    }
    Object.assign(n.tech, p.tech);
    for (const [key, value] of Object.entries(p.result.resources) as [Resource, number][])
        n.resources[key] -= value;
    w.units.push(...p.units);
    w.nextUnitId += p.units.length;
    (w as CustomWorld).customSetupApplied = true;
    return p.result;
}
