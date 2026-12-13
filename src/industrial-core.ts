import { MATERIALS, SECTORS, STOCKS } from './industry-types';
import {
    ESTABLISHMENT_WORK,
    industrialServiceSectors,
    normalizeEstablishments,
    reconcileEstablishments,
} from './industry-establishments';
import type { ProductionLine } from './industry-types';
import type {
    Flows,
    IndustryProject,
    IndustrySite,
    IndustryState,
    Input,
    Materials,
    Recipe,
    ResourceFlow,
    Sector,
    Sectors,
    Stock,
    ReservePolicy,
} from './industry-types';
import type { Nation, Province, World } from './types';

export const INPUTS = [...MATERIALS, 'energy', 'fuel', 'supplies', 'money'] as const;
export const RESERVE_DAYS: Record<ReservePolicy, number> = {
    minimal: 7,
    standard: 30,
    strategic: 90,
    wartime: 180,
};
const MAX = Number.MAX_SAFE_INTEGER;
const positive = (v: number | undefined): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX, Math.max(0, v)) : 0;
const clamp = (v: number, max = 1): number => Math.min(max, positive(v));
const total = (v: Sectors): number => SECTORS.reduce((s, k) => s + v[k], 0);
const tech = (n: Nation, id: string): number => clamp(n.tech[id] ?? 0, 20);
const sectors = (): Sectors => ({
    civilian: 0,
    armament: 0,
    vehicle: 0,
    aircraft: 0,
    shipbuilding: 0,
});
const materials = (): Materials => ({
    coal: 0,
    oil: 0,
    metal: 0,
    aluminum: 0,
    copper: 0,
    rubber: 0,
    rares: 0,
});
const flow = (opening: number): ResourceFlow => ({
    opening,
    extraction: 0,
    imports: 0,
    exports: 0,
    produced: 0,
    used: 0,
    demand: 0,
    overflow: 0,
    closing: opening,
    byUse: {},
});
export const ECONOMY_LAW_FACTORS: Readonly<Record<string, number>> = {
    civilian: 0.8,
    basic: 1,
    full: 1.12,
    war: 1.22,
    total: 1.28,
};

function flows(n: Nation): Flows {
    return {
        coal: flow(positive(n.resources.coal)),
        oil: flow(positive(n.resources.oil)),
        metal: flow(positive(n.resources.metal)),
        aluminum: flow(positive(n.resources.aluminum)),
        copper: flow(positive(n.resources.copper)),
        rubber: flow(positive(n.resources.rubber)),
        rares: flow(positive(n.resources.rares)),
        energy: flow(0),
        money: flow(positive(n.resources.money)),
        fuel: flow(positive(n.resources.fuel)),
        supplies: flow(positive(n.resources.supplies)),
    };
}
export function industry(n: Nation): IndustryState {
    if (!n.industry) throw new Error('Uninitialized industrial economy: ' + n.tag);
    return n.industry;
}
function blankIndustry(n: Nation): IndustryState {
    return {
        installed: sectors(),
        docks: {},
        freeWork: sectors(),
        siteWork: {},
        lineWork: {},
        civilianCommitted: 0,
        civilianWork: 0,
        lastDay: -1,
        effective: sectors(),
        used: sectors(),
        flows: flows(n),
        storage: 0,
        reservePolicy: 'standard',
        grossDemand: { ...materials(), fuel: 0, supplies: 0 },
        scarcity: materials(),
        workforce: 0,
        skilled: 0,
        civilianDemand: 0,
        civilianFulfilled: 0,
        lines: [],
        models: {},
        inventory: {},
        damaged: {},
        losses: {},
        recovered: {},
        projects: [],
        maintenance: [],
        nextId: 1,
        management: n.ai ? 'automatic' : 'assisted',
        tradePolicy: {
            management: n.ai ? 'automatic' : 'manual',
            dailyBudget: 20,
            minReliability: 0.75,
        },
    };
}
const deposit = (developed: number, quality = 1) => ({
    developed,
    potential: developed * 1.6,
    quality,
});
// Existing geography is synthetic; regional shares are balance assumptions.
function createSite(p: Province, capital: boolean, seed = 0): IndustrySite {
    const base = positive(seed),
        r = p.resources,
        rare = positive(r.rares),
        tag = p.owner;
    const dock = p.port > 0 ? 0.12 : 0;
    const installed: Sectors = {
        civilian: base * (0.53 - dock),
        armament: base * 0.25,
        vehicle: base * 0.13,
        aircraft: base * 0.09,
        shipbuilding: base * dock,
    };
    const al = ['USA', 'FRA', 'SOV', 'HUN', 'YUG'].includes(tag) ? 0.36 : 0.22;
    const cu = ['USA', 'CHI', 'CHL', 'PER', 'BEL'].includes(tag) ? 0.32 : 0.22;
    const ru =
        ['BRA', 'SIA', 'HOL', 'ENG', 'FRA'].includes(tag) && Math.abs(p.y) < 23 ? 0.35 : 0.02;
    const newMaterials =
        r.aluminum !== undefined || r.copper !== undefined || r.rubber !== undefined;
    const deposits = {
        coal: deposit(positive(r.coal ?? (r.energy ?? 0) / 2.2)),
        oil: deposit(positive(r.oil)),
        metal: deposit(positive(r.metal)),
        aluminum: deposit(positive(r.aluminum ?? rare * al)),
        copper: deposit(positive(r.copper ?? rare * cu)),
        rubber: deposit(positive(r.rubber ?? rare * ru)),
        rares: deposit(newMaterials ? rare : rare * Math.max(0, 1 - al - cu - ru)),
    };
    const hydroPotential =
        p.terrain === 'mountain' ? Math.min(3, base * 0.6 + positive(p.infrastructure) * 0.002) : 0;
    return {
        installed,
        deposits,
        hydroPotential,
        hydro: hydroPotential * 0.3,
        power: base * 2.15,
        refinery: base * 0.14,
        syntheticFuel: 0,
        syntheticRubber: 0,
        storage: base * 150 + (capital ? 300 : 0),
        damage: 0,
    };
}
function hasSite(p: Province, capitals: Set<number>, seed: number): boolean {
    return (
        p.terrain !== 'sea' &&
        (seed > 0 ||
            p.port > 0 ||
            p.terrain === 'mountain' ||
            capitals.has(p.id) ||
            Object.entries(p.resources).some(([k, v]) => k !== 'manpower' && positive(v) > 0))
    );
}
export function initializeIndustry(w: World, seeds: ReadonlyMap<number, number> = new Map()): void {
    const capitals = new Set(Object.values(w.nations).map((n) => n.capital));
    const fresh = new Set<string>();
    for (const n of Object.values(w.nations)) {
        if (n.industry) continue;
        fresh.add(n.tag);
        const r = n.resources;
        r.coal = positive(r.coal ?? positive(r.energy) / 2);
        r.energy = 0;
        const old = positive(r.rares);
        if (r.aluminum === undefined && r.copper === undefined && r.rubber === undefined) {
            r.aluminum = old * 0.25;
            r.copper = old * 0.25;
            r.rubber = old * 0.15;
            r.rares = old * 0.35;
        } else {
            r.aluminum = positive(r.aluminum);
            r.copper = positive(r.copper);
            r.rubber = positive(r.rubber);
        }
        n.industry = blankIndustry(n);
    }
    if (!fresh.size) return;
    for (const p of w.provinces) {
        const seed = seeds.get(p.id) ?? 0;
        if (!p.industry && hasSite(p, capitals, seed))
            p.industry = createSite(p, capitals.has(p.id), seed);
    }
    normalizeEstablishments(w, fresh);
    for (const p of w.provinces) {
        const n = w.nations[p.controller];
        if (!n || !fresh.has(n.tag)) continue;
        const state = industry(n);
        if (p.terrain !== 'sea') state.workforce += positive(p.population) * 0.45;
        if (!p.industry) continue;
        for (const s of SECTORS) state.installed[s] += p.industry.installed[s];
        if (p.port > 0 && p.industry.installed.shipbuilding > 0)
            state.docks[p.id] = {
                effective: p.industry.installed.shipbuilding * ESTABLISHMENT_WORK,
                used: 0,
                committed: 0,
                lineUsed: 0,
            };
        state.storage += p.industry.storage;
    }
    for (const n of Object.values(w.nations)) {
        if (!fresh.has(n.tag)) continue;
        const state = industry(n);
        state.skilled = state.workforce * (0.04 + Math.min(0.04, 0.005 * tech(n, 'education')));
        for (const key of SECTORS) state.effective[key] = state.installed[key] * ESTABLISHMENT_WORK;
        state.freeWork = { ...state.effective };
        for (const k of STOCKS) {
            n.resources[k] = Math.min(state.storage, positive(n.resources[k]));
        }
        state.flows = flows(n);
    }
}
export function addResource(n: Nation, key: Input, quantity: number, label: string): void {
    if (!INPUTS.includes(key) || !Number.isFinite(quantity) || quantity <= 0) return;
    const f = industry(n).flows[key];
    const before = positive(n.resources[key]),
        after = positive(before + quantity),
        credited = after - before;
    n.resources[key] = after;
    if (label === 'extraction') f.extraction += credited;
    else f.produced += credited;
    f.closing = after;
}
export function availableCapacity(n: Nation, sector: Sector): number {
    const state = industry(n);
    return Math.max(0, state.freeWork[sector]);
}
/** Bundle transaction: no charge for inputs or work that cannot be used. */
export function allocateWork(
    n: Nation,
    sector: Sector | null,
    requested: number,
    recipe: Recipe,
    label: string,
    dock?: number,
    consumer?: number | 'civilian',
): number {
    if (
        !Number.isFinite(requested) ||
        requested <= 0 ||
        (sector !== null && !SECTORS.includes(sector))
    )
        return 0;
    const state = industry(n),
        entries = Object.entries(recipe);
    if (entries.some(([key, v]) => !INPUTS.some((k) => k === key) || !Number.isFinite(v) || v < 0))
        return 0;
    const line = typeof consumer === 'number' ? state.lineWork[consumer] : undefined;
    if (typeof consumer === 'number' && !line) return 0;
    if (consumer === 'civilian' && sector !== 'civilian') return 0;
    if (typeof consumer === 'number') {
        const order = state.lines.find((l) => l.id === consumer);
        if (!order || state.models[order.model]?.sector !== sector) return 0;
    }
    const capacity = line
        ? Math.max(0, line.effective - line.used)
        : consumer === 'civilian'
          ? state.civilianWork
          : sector === null
            ? requested
            : availableCapacity(n, sector);
    let done = Math.min(requested, capacity);
    if (sector === 'shipbuilding') {
        const available = line
            ? dock === undefined
                ? Object.values(line.docks).reduce((sum, work) => sum + work, 0)
                : (line.docks[dock] ?? 0)
            : dock === undefined
              ? Object.keys(state.docks).reduce(
                    (sum, key) => sum + dockAvailableCapacity(n, Number(key)),
                    0,
                )
              : dockAvailableCapacity(n, dock);
        done = Math.min(done, available);
    }
    const wanted = done;
    for (const key of INPUTS) {
        const rate = recipe[key] ?? 0;
        if (rate <= 0) continue;
        const f = state.flows[key];
        f.demand = positive(f.demand + positive(wanted * rate));
        done = Math.min(done, positive(n.resources[key]) / rate);
    }
    if (!Number.isFinite(done) || done <= 0) return 0;
    for (const key of INPUTS) {
        const rate = recipe[key] ?? 0;
        if (rate <= 0) continue;
        const before = positive(n.resources[key]),
            spent = Math.min(before, done * rate);
        n.resources[key] = Math.max(0, before - spent);
        const f = state.flows[key];
        f.used += spent;
        f.byUse[label] = (f.byUse[label] ?? 0) + spent;
        f.closing = n.resources[key];
    }
    if (sector !== null) {
        state.used[sector] += done;
        if (line) line.used += done;
        else if (consumer === 'civilian')
            state.civilianWork = Math.max(0, state.civilianWork - done);
        else state.freeWork[sector] = Math.max(0, state.freeWork[sector] - done);
    }
    if (sector === 'shipbuilding') {
        let left = done;
        const ids = dock === undefined ? Object.keys(state.docks).map(Number) : [dock];
        for (const id of ids) {
            const d = state.docks[id];
            if (!d) continue;
            const spent = Math.min(
                left,
                line ? (line.docks[id] ?? 0) : dockAvailableCapacity(n, id),
            );
            d.used += spent;
            if (line) {
                d.lineUsed += spent;
                line.docks[id] -= spent;
            }
            left -= spent;
            if (left <= 1e-10) break;
        }
    }
    return done;
}
export function dockAvailableCapacity(n: Nation, province: number): number {
    const d = industry(n).docks[province];
    return d ? Math.max(0, d.effective - d.committed - (d.used - d.lineUsed)) : 0;
}
export function lineEffectiveWork(n: Nation, line: ProductionLine): number {
    const state = industry(n);
    const sector = state.models[line.model]?.sector;
    if (!sector) return 0;
    return Object.entries(line.assignments).reduce(
        (sum, [id, count]) => sum + count * (state.siteWork[Number(id)]?.[sector] ?? 0),
        0,
    );
}
export function allocateLineWork(
    n: Nation,
    line: ProductionLine,
    requested: number,
    recipe: Recipe,
    label: string,
): number {
    const sector = industry(n).models[line.model]?.sector;
    return sector ? allocateWork(n, sector, requested, recipe, label, undefined, line.id) : 0;
}
/** A converting cohort works on itself, not on production or the unassigned pool.
 * Project and line IDs share nextId, so their daily commitments cannot collide.
 * The productive sector's effective/used totals exclude conversion downtime.
 */
export function allocateConversionWork(
    n: Nation,
    project: IndustryProject,
    requested: number,
    recipe: Recipe,
): number {
    const state = industry(n);
    const budget = state.lineWork[project.id];
    if (!budget || project.kind !== 'retool' || !state.projects.includes(project)) return 0;
    const work = allocateWork(
        n,
        null,
        Math.min(requested, budget.effective - budget.used),
        recipe,
        'industrial project ' + project.id,
    );
    budget.used += work;
    return work;
}
export function allocateDockWork(
    n: Nation,
    province: number,
    requested: number,
    recipe: Recipe,
    label: string,
): number {
    return allocateWork(n, 'shipbuilding', requested, recipe, label, province);
}
export interface SiteModifiers {
    industry: number;
    resources: number;
}
export interface NationalModifiers {
    industry: number;
    consumerDemand: number;
    supply: number;
}
export interface DailyIndustryContext {
    population(p: Province): number;
    unavailablePeople(n: Nation): number;
    occupation(p: Province): SiteModifiers;
    government(n: Nation): NationalModifiers;
}
const DEFAULT_CONTEXT: DailyIndustryContext = {
    population: (p) => positive(p.population),
    unavailablePeople: () => 0,
    occupation: (p) => ({
        industry: p.owner === p.controller ? 1 : 0.4,
        resources: p.owner === p.controller ? 1 : 0.4,
    }),
    government: () => ({ industry: 1, consumerDemand: 1, supply: 1 }),
};
export interface PowerPool {
    hydro: number;
    power: number;
    refinery: number;
    syntheticFuel: number;
    syntheticRubber: number;
}
const emptyPower = (): PowerPool => ({
    hydro: 0,
    power: 0,
    refinery: 0,
    syntheticFuel: 0,
    syntheticRubber: 0,
});
const physicalIC = (s: IndustrySite): number => total(s.installed) * (1 - s.damage);
/** Current physical capacity, derived from the site's authoritative installed work and damage. */
export const provinceIndustrialCapacity = (p: Province): number =>
    p.industry ? physicalIC(p.industry) : 0;
export function damageProvinceIndustry(p: Province, amount: number): number {
    const site = p.industry;
    if (!site || !Number.isFinite(amount) || amount <= 0) return 0;
    const installed = total(site.installed);
    if (installed <= 0) return 0;
    const lost = Math.min(physicalIC(site), amount);
    site.damage = clamp(site.damage + lost / installed);
    return lost;
}
/** Reset ledgers, aggregate geography, then extract for every nation before trade. */
export function beginIndustryDay(
    w: World,
    ctx: DailyIndustryContext = DEFAULT_CONTEXT,
): Map<string, PowerPool> {
    reconcileEstablishments(w);
    const power = new Map<string, PowerPool>(),
        populations = new Map<string, number>(),
        downtime = new Map<string, Sectors>(),
        civilianRates = new Map<string, number>(),
        commitments = new Map<number, { id: number; sector: Sector; count: number }[]>();
    for (const n of Object.values(w.nations)) {
        const state = industry(n);
        n.resources.energy = 0;
        state.flows = flows(n);
        state.installed = sectors();
        state.effective = sectors();
        state.used = sectors();
        state.docks = {};
        state.freeWork = sectors();
        state.siteWork = {};
        state.lineWork = {};
        state.civilianCommitted = 0;
        state.civilianWork = 0;
        state.lastDay = Math.floor(w.hour / 24);
        state.storage = 0;
        state.civilianDemand = 0;
        state.civilianFulfilled = 0;
        power.set(n.tag, emptyPower());
        for (const l of state.lines) {
            const sector = state.models[l.model]?.sector;
            if (!sector) continue;
            for (const [id, count] of Object.entries(l.assignments)) {
                const list = commitments.get(Number(id)) ?? [];
                list.push({ id: l.id, sector, count });
                commitments.set(Number(id), list);
            }
        }
        for (const j of state.projects) {
            if (j.kind !== 'retool' || !j.from) continue;
            const key = n.tag + ':' + j.province;
            const p = downtime.get(key) ?? sectors();
            p[j.from] += j.amount;
            downtime.set(key, p);
        }
    }
    for (const p of w.provinces) {
        const n = w.nations[p.controller];
        if (!n || p.terrain === 'sea') continue;
        populations.set(
            n.tag,
            (populations.get(n.tag) ?? 0) +
                positive(ctx.population(p)) * (p.owner === p.controller ? 1 : 0.2),
        );
        const site = p.industry;
        if (!site) continue;
        const state = industry(n);
        for (const s of SECTORS) state.installed[s] += site.installed[s];
        state.storage += site.storage * (1 - site.damage) * clamp(ctx.occupation(p).industry);
    }
    const factor = new Map<string, number>();
    for (const n of Object.values(w.nations)) {
        const state = industry(n),
            population = populations.get(n.tag) ?? 0,
            eligible = population * 0.45;
        state.workforce = Math.max(0, eligible - positive(ctx.unavailablePeople(n)));
        const target = state.workforce * (0.04 + Math.min(0.04, 0.005 * tech(n, 'education')));
        state.skilled = Math.max(
            0,
            Math.min(state.workforce, state.skilled + (target - state.skilled) * 0.003),
        );
        const labor =
            eligible > 0
                ? clamp(state.workforce / eligible) *
                  clamp(state.workforce / Math.max(1, total(state.installed) * 25000))
                : 0;
        const law = ECONOMY_LAW_FACTORS[n.laws.economy] ?? 1,
            stability = 0.5 + 0.5 * clamp(1 - n.dissent / 100);
        factor.set(
            n.tag,
            labor *
                law *
                stability *
                clamp(ctx.government(n).industry, 2) *
                (1 + Math.min(0.35, 0.03 * tech(n, 'industry'))),
        );
        state.civilianDemand =
            ((total(state.installed) * 0.2 + Math.sqrt(population / 1e6) * 0.45) /
                (1 + 0.015 * tech(n, 'agriculture'))) *
            (n.laws.mobilization === 'mobilized' ? 1.12 : 1) *
            clamp(ctx.government(n).consumerDemand, 3);
    }
    for (const p of w.provinces) {
        const n = w.nations[p.controller],
            s = p.industry;
        if (!n || !s || p.terrain === 'sea') continue;
        const state = industry(n),
            occ = ctx.occupation(p),
            siteCondition = (0.2 + 0.8 * clamp(p.infrastructure / 100)) * (1 - s.damage);
        const scale = siteCondition * (factor.get(n.tag) ?? 0) * clamp(occ.industry, 2);
        const reserved = p.owner === n.tag ? downtime.get(n.tag + ':' + p.id) : undefined;
        for (const key of SECTORS) {
            if (key === 'shipbuilding' && p.port <= 0) continue;
            const count = Math.max(0, s.installed[key] - (reserved?.[key] ?? 0));
            if (reserved?.[key]) {
                for (const j of state.projects) {
                    if (j.kind === 'retool' && j.province === p.id && j.from === key)
                        state.lineWork[j.id] = {
                            effective: j.amount * ESTABLISHMENT_WORK * scale,
                            used: 0,
                            docks: {},
                        };
                }
            }
            const capacity = count * ESTABLISHMENT_WORK * scale;
            const effective = key === 'shipbuilding' ? Math.min(capacity, p.port * 2) : capacity;
            const rate = count > 0 ? effective / count : 0;
            if (count > 0) (state.siteWork[p.id] ??= sectors())[key] = rate;
            state.effective[key] += effective;
            let committed = 0;
            for (const l of commitments.get(p.id) ?? []) {
                if (l.sector !== key) continue;
                const assigned = l.count;
                if (!assigned) continue;
                const work = assigned * rate;
                const budget = (state.lineWork[l.id] ??= { effective: 0, used: 0, docks: {} });
                budget.effective += work;
                if (key === 'shipbuilding') budget.docks[p.id] = work;
                committed += assigned;
            }
            let free = Math.max(0, count - committed);
            if (key === 'civilian' && rate > 0) {
                const need = Math.max(0, state.civilianDemand - state.civilianWork);
                const assigned = Math.min(free, Math.ceil(need / rate));
                state.civilianCommitted += assigned;
                state.civilianWork += assigned * rate;
                if (assigned > 0) civilianRates.set(n.tag, rate);
                free -= assigned;
            }
            state.freeWork[key] += free * rate;
            if (key === 'shipbuilding' && effective > 0)
                state.docks[p.id] = {
                    effective,
                    used: 0,
                    committed: committed * rate,
                    lineUsed: 0,
                };
        }
        const e = power.get(n.tag)!;
        e.hydro += Math.min(s.hydro, s.hydroPotential) * scale;
        e.power += s.power * scale;
        e.refinery += s.refinery * scale;
        e.syntheticFuel += s.syntheticFuel * scale;
        e.syntheticRubber += s.syntheticRubber * scale;
        for (const key of MATERIALS) {
            const d = s.deposits[key];
            const yieldAmount =
                Math.min(d.potential, d.developed) *
                clamp(d.quality, 1) *
                siteCondition *
                clamp(occ.resources, 1) *
                Math.min(1.3, factor.get(n.tag) ?? 0) *
                (1 + Math.min(0.3, 0.03 * tech(n, 'extraction')));
            addResource(n, key, yieldAmount, 'extraction');
        }
    }
    // When essentials would monopolize every civilian plant, outstanding
    // physical services get one whole plant every other day. This is a
    // visible reduction in essentials, not extra work or fractional assignment.
    for (const n of Object.values(w.nations)) {
        const state = industry(n);
        const rate = civilianRates.get(n.tag) ?? 0;
        if (state.lastDay % 2 !== 0 || state.freeWork.civilian > 1e-8 || rate <= 0) continue;
        const construction =
            state.projects.some((j) => j.kind !== 'retool') &&
            SECTORS.every((k) => k === 'shipbuilding' || state.freeWork[k] <= 1e-8);
        if (!construction && !industrialServiceSectors(n).has('civilian')) continue;
        state.civilianCommitted--;
        state.civilianWork -= rate;
        state.freeWork.civilian += rate;
    }
    return power;
}
export function runEnergyAndFuel(n: Nation, power: PowerPool, logisticDemand = 0): void {
    const state = industry(n);
    const fuelTarget = Math.min(
        state.storage,
        Math.max(reserveTarget(n, 'fuel'), logisticDemand * RESERVE_DAYS[state.reservePolicy]),
    );
    const refineryYield = Math.min(0.95, 0.72 + 0.035 * tech(n, 'refining'));
    const refineryWork = Math.min(
        power.refinery,
        Math.max(0, fuelTarget - n.resources.fuel) / refineryYield,
    );
    const energyTarget =
        state.civilianDemand * 0.65 +
        state.effective.civilian * 0.55 +
        state.effective.armament * 0.75 +
        state.effective.vehicle * 1.1 +
        state.effective.aircraft * 1.3 +
        state.effective.shipbuilding * 1.3 +
        state.projects
            .filter((j) => j.kind === 'retool')
            .reduce((sum, j) => sum + (state.lineWork[j.id]?.effective ?? 0) * 0.5, 0) +
        refineryWork * 0.15 +
        power.syntheticFuel * 0.8 +
        power.syntheticRubber * 0.8;
    const efficiency = 0.45 / (1 + 0.02 * tech(n, 'energy_efficiency'));
    addResource(n, 'energy', positive(power.hydro), 'hydro');
    const generated = allocateWork(
        n,
        null,
        Math.min(positive(power.power), Math.max(0, energyTarget - n.resources.energy)),
        { coal: efficiency },
        'coal power',
    );
    addResource(n, 'energy', generated, 'coal power');
    const refined = allocateWork(n, null, refineryWork, { oil: 1, energy: 0.15 }, 'oil refining');
    addResource(n, 'fuel', refined * refineryYield, 'oil refining');
    if (tech(n, 'synthetic_fuel') > 0) {
        const fuel = allocateWork(
            n,
            null,
            Math.min(positive(power.syntheticFuel), Math.max(0, fuelTarget - n.resources.fuel)),
            { coal: 2.2, energy: 0.8 },
            'synthetic fuel',
        );
        addResource(n, 'fuel', fuel, 'synthetic fuel');
    }
    if (tech(n, 'synthetic_rubber') > 0) {
        const rubber = allocateWork(
            n,
            null,
            positive(power.syntheticRubber),
            { coal: 0.8, oil: 0.6, energy: 0.8 },
            'synthetic rubber',
        );
        addResource(n, 'rubber', rubber, 'synthetic rubber');
    }
}
export function runCivilianEconomy(
    n: Nation,
    logisticDemand: number,
    gov: NationalModifiers = DEFAULT_CONTEXT.government(n),
): void {
    const s = industry(n);
    s.civilianFulfilled = allocateWork(
        n,
        'civilian',
        s.civilianDemand,
        { coal: 0.1, metal: 0.14, energy: 0.65 },
        'civilian essentials',
        undefined,
        'civilian',
    );
    const deficit = s.civilianDemand > 0 ? 1 - s.civilianFulfilled / s.civilianDemand : 0;
    n.dissent = clamp(n.dissent + (deficit > 0.001 ? deficit * 0.12 : -0.04), 100);
    const market = n.laws.trade === 'closed' ? 0.82 : n.laws.trade === 'restricted' ? 0.92 : 1;
    addResource(n, 'money', s.civilianFulfilled * 0.65 * market, 'civilian revenue');
    const stockTarget = Math.min(
        s.storage,
        Math.max(reserveTarget(n, 'supplies'), logisticDemand * RESERVE_DAYS[s.reservePolicy]),
    );
    const outputPerWork =
        8 *
        clamp(gov.supply, 2) *
        (1 + Math.min(0.5, 0.05 * tech(n, 'supply') + 0.03 * tech(n, 'logistics')));
    const targetWork =
        outputPerWork > 0 ? Math.max(0, (stockTarget - n.resources.supplies) / outputPerWork) : 0;
    const supplyWork = allocateWork(
        n,
        'civilian',
        Math.min(targetWork, availableCapacity(n, 'civilian') * 0.9),
        { energy: 0.55, metal: 0.15, coal: 0.08 },
        'military supplies',
    );
    addResource(n, 'supplies', supplyWork * outputPerWork, 'military supplies');
    allocateWork(
        n,
        null,
        total(s.installed) * 0.035 + logisticDemand * 0.06,
        { money: 1 },
        'maintenance',
    );
}
/** Close after real consumers. Unused energy dissipates; overflow is lost. */
export function finishIndustryDay(n: Nation, updateScarcity = true): void {
    const state = industry(n);
    for (const key of INPUTS) {
        const f = state.flows[key];
        const expected =
            f.opening + f.extraction + f.imports - f.exports + f.produced - f.used - f.overflow;
        const balance = positive(n.resources[key]),
            delta = balance - expected;
        if (delta > 1e-7) f.produced += delta;
        else if (delta < -1e-7) {
            f.used -= delta;
            f.demand = Math.max(f.demand, f.used);
            f.byUse['external logistics/events'] =
                (f.byUse['external logistics/events'] ?? 0) - delta;
        }
        const limit = key === 'energy' ? 0 : key === 'money' ? MAX : state.storage;
        const lost = Math.max(0, balance - limit);
        f.overflow += lost;
        n.resources[key] = Math.min(limit, balance);
        f.closing = n.resources[key];
    }
    if (updateScarcity) {
        for (const k of STOCKS) {
            const f = state.flows[k];
            const requested = Math.max(f.demand, f.used);
            state.grossDemand[k] = state.grossDemand[k] * 0.9 + requested * 0.1;
        }
        for (const k of MATERIALS) {
            const f = state.flows[k];
            const shortage = f.demand > 0 ? clamp(1 - f.used / f.demand) : 0;
            state.scarcity[k] = clamp(state.scarcity[k] * 0.96 + shortage * 0.04);
        }
    }
}
function stockKey(key: Input): key is Stock {
    return key !== 'energy' && key !== 'money';
}
/** Export floor and accumulation target, not a domestic spending floor. */
export function reserveTarget(n: Nation, key: Input): number {
    if (!n.industry || !stockKey(key)) return 0;
    return Math.min(
        n.industry.storage,
        RESERVE_DAYS[n.industry.reservePolicy] * n.industry.grossDemand[key],
    );
}
export function resourceOutlook(n: Nation, key: Input) {
    const s = industry(n);
    const f = s.flows[key];
    const gross = stockKey(key) ? s.grossDemand[key] : Math.max(f.demand, f.used);
    const stock = stockKey(key) ? positive(n.resources[key]) : 0;
    const net = f.extraction + f.imports + f.produced - f.exports - gross;
    const unmet = Math.max(0, f.demand - f.used);
    const target = reserveTarget(n, key);
    const uncappedTarget = stockKey(key) ? RESERVE_DAYS[s.reservePolicy] * gross : 0;
    return {
        stock,
        gross,
        net,
        unmet,
        target,
        uncappedTarget,
        storageLimited: target < uncappedTarget,
        autonomy: stockKey(key) && gross > 0 ? stock / gross : null,
        depletion: stockKey(key) && net < 0 ? stock / -net : null,
        status:
            unmet > 1e-9
                ? 'unmet'
                : gross === 0
                  ? 'no-consumption'
                  : net < 0
                    ? 'depleting'
                    : 'stable',
    };
}
export function reserveDays(n: Nation, key: Input): number | null {
    return resourceOutlook(n, key).depletion;
}
export {
    queueIndustryProject,
    cancelIndustryProject,
    runIndustryProjects,
} from './industrial-projects';
export { createSite };
