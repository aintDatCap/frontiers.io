import { queueIndustryProject, cancelIndustryProject } from './industrial-projects';
import { BUILD_ITEMS, buildPersonnel, queueProduction } from './economy';
import {
    equipmentRequirements,
    queueLine,
    switchLine,
    updateLine,
    procureEquipment,
} from './equipment';
import {
    availableEstablishments,
    freeEstablishmentsAt,
    industrialServiceSectors,
    lineEstablishments,
} from './industry-establishments';
import { reserveTarget, RESERVE_DAYS, lineEffectiveWork } from './industrial-core';
import { militaryHull } from './naval-equipment';
import {
    MATERIALS,
    SECTORS,
    type EquipmentModel,
    type IndustryProject,
    type Sector,
} from './industry-types';
import { personnel, targetPersonnel } from '../personnel/manpower';
import { atWar, type Nation, type Province, type Unit, type World } from '../types';

type Gear = Record<string, number>;
type ProjectRequest = Omit<IndustryProject, 'id' | 'progress' | 'work'>;
const sum = (gear: Gear, key: string, value: number) => {
    gear[key] = (gear[key] ?? 0) + value;
};
const allowed = (n: Nation, m: EquipmentModel) =>
    Object.entries(m.requires ?? {}).every(([id, level]) => (n.tech[id] ?? 0) >= level);
const family = (n: Nation, id: string) => n.industry?.models[id]?.family ?? id;
const byFamily = (n: Nation, gear: Gear): Gear => {
    const result: Gear = {};
    for (const [id, quantity] of Object.entries(gear)) sum(result, family(n, id), quantity);
    return result;
};
function addDemand(
    n: Nation,
    brigades: readonly string[],
    equipment: Gear,
    established: Gear,
    missing: Gear,
): void {
    const held = byFamily(n, equipment);
    for (const [id, quantity] of Object.entries(equipmentRequirements(brigades))) {
        sum(established, id, quantity);
        sum(missing, id, Math.max(0, quantity - (held[id] ?? 0)));
    }
}

export function equipmentDemand(n: Nation, units: readonly Unit[], recruit = false) {
    const established: Gear = {},
        replacements: Gear = {},
        training: Gear = {},
        planned: Gear = {},
        committed: Gear = {};
    let people = 0;
    for (const u of units) {
        if (u.strength <= 0) continue;
        addDemand(n, u.brigades, u.equipment ?? {}, established, replacements);
        people += Math.max(0, targetPersonnel(n, u) - personnel(u));
    }
    for (const job of n.production) {
        const item = BUILD_ITEMS.find((b) => b.id === job.item);
        if (item?.brigades) {
            addDemand(n, item.brigades, job.equipment ?? {}, {}, training);
            for (const [id, quantity] of Object.entries(byFamily(n, job.equipment ?? {})))
                sum(committed, id, quantity);
        }
    }
    const infantry = BUILD_ITEMS.find((b) => b.id === 'infantry');
    const reserve = n.laws.mobilization !== 'mobilized';
    const stock = byFamily(
        n,
        Object.fromEntries(
            Object.entries(n.industry?.inventory ?? {}).filter(([id]) => !!n.industry?.models[id]),
        ),
    );
    const i = n.industry;
    const replacementsCovered = Object.entries(replacements).every(
        ([id, q]) => (stock[id] ?? 0) >= q,
    );
    const essentialsReady =
        !!i &&
        (i.civilianDemand <= 0 || i.civilianFulfilled >= i.civilianDemand * 0.8) &&
        n.resources.supplies >= Math.max(1, i.flows.supplies.used * 2);
    const canRecruit =
        recruit &&
        !!infantry &&
        n.production.length === 0 &&
        replacementsCovered &&
        essentialsReady &&
        n.resources.manpower - people >= buildPersonnel(infantry, reserve);
    if (canRecruit && infantry?.brigades)
        Object.assign(planned, equipmentRequirements(infantry.brigades));
    const targets: Gear = {},
        reserves: Gear = {},
        gross: Gear = {};
    for (const id of new Set([
        ...Object.keys(established),
        ...Object.keys(training),
        ...Object.keys(planned),
        ...Object.keys(stock),
        ...Object.keys(committed),
    ])) {
        const model = Object.values(n.industry?.models ?? {}).find((m) => m.family === id);
        const spare =
            model?.sector === 'shipbuilding'
                ? 0
                : Math.ceil(
                      (established[id] ?? 0) * 0.001 * RESERVE_DAYS[i?.reservePolicy ?? 'standard'],
                  );
        reserves[id] = spare;
        targets[id] = (replacements[id] ?? 0) + (training[id] ?? 0) + (planned[id] ?? 0) + spare;
        gross[id] = targets[id] + (committed[id] ?? 0);
    }
    return {
        replacements,
        training,
        planned,
        stock,
        targets,
        reserves,
        gross,
        committed,
        canRecruit,
        reserve,
    };
}

export function industrialDemand(n: Nation, units: readonly Unit[], recruit = false) {
    const d = equipmentDemand(n, units, recruit);
    const { targets, stock, replacements, training } = d;
    const i = n.industry,
        horizon = 30;
    const forecast: Gear = {};
    if (i) {
        // Budget one shared pool per input and sector. Forecast is a conservative
        // fixed-efficiency estimate, not guaranteed future output.
        const inputs = Object.fromEntries(
            Object.entries(i.flows).map(([key, f]) => [
                key,
                Math.max(
                    0,
                    (key === 'energy' ? 0 : (n.resources[key as keyof typeof n.resources] ?? 0)) /
                        horizon +
                        f.extraction +
                        f.imports +
                        f.produced -
                        f.exports -
                        Object.entries(f.byUse)
                            .filter(([label]) => !label.startsWith('Equipment '))
                            .reduce((total, [, q]) => total + q, 0),
                ),
            ]),
        );
        for (const l of [...i.lines].sort((a, b) => a.id - b.id)) {
            const m = i.models[l.model];
            if (!m || militaryHull(m) || !allowed(n, m) || l.paused || lineEstablishments(l) <= 0)
                continue;
            const nominal = lineEffectiveWork(n, l);
            if (nominal <= 0) continue;
            const days = Math.max(0, horizon - Math.ceil(l.retool / nominal));
            let work = nominal;
            for (const [key, rate] of Object.entries(m.recipe))
                if (rate > 0) work = Math.min(work, (inputs[key] ?? 0) / rate);
            const q = Math.floor(l.carry + (work * days * l.efficiency) / m.work);
            if (q <= 0) continue;
            const assigned = (q * m.work) / Math.max(0.15, l.efficiency) / horizon;
            for (const [key, rate] of Object.entries(m.recipe)) inputs[key] -= assigned * rate;
            sum(forecast, m.family, q);
        }
    }
    const immediate: Gear = {},
        deficits: Gear = {};
    for (const id of new Set([...Object.keys(targets), ...Object.keys(forecast)])) {
        immediate[id] = Math.max(
            0,
            (replacements[id] ?? 0) + (training[id] ?? 0) - (stock[id] ?? 0),
        );
        deficits[id] = (targets[id] ?? 0) - (stock[id] ?? 0) - (forecast[id] ?? 0);
    }
    return { ...d, forecast, immediate, deficits, horizon };
}
type Demand = ReturnType<typeof industrialDemand>;

function burden(n: Nation, m: EquipmentModel): number {
    const i = n.industry;
    if (!i) return Infinity;
    return (
        (m.work / Math.pow((m.stats.attack + m.stats.defense + m.stats.reliability) / 3, 1.8)) *
        (0.25 +
            MATERIALS.reduce((score, key) => {
                const f = i.flows[key];
                const short =
                    f.demand > 0 && n.resources[key] < f.demand
                        ? Math.max(0, 1 - n.resources[key] / f.demand)
                        : 0;
                return score + (m.recipe[key] ?? 0) * (0.1 + 3 * i.scarcity[key] + short);
            }, 0))
    );
}

function modelsFor(n: Nation, id: string): EquipmentModel[] {
    return Object.values(n.industry?.models ?? {})
        .filter((m) => m.family === id && allowed(n, m))
        .sort((a, b) => burden(n, a) - burden(n, b) || a.id.localeCompare(b.id));
}

export interface IndustryPlan {
    tag: string;
    recruit: boolean;
    monthly: boolean;
    actions: IndustryAction[];
    /** Exact source commitments on which the proposal was based. */
    source: string;
}
type IndustryAction =
    | { kind: 'update'; id: number; capacity: number; paused: boolean; model?: string }
    | { kind: 'create'; model: string; capacity: number };

/** Pure weekly proposal: only unlocked allocations can change. */
export function planIndustry(
    w: World,
    n: Nation,
    d = industrialDemand(
        n,
        w.units.filter((u) => u.tag === n.tag),
    ),
    monthly = Math.floor(w.hour / 24) % 28 === 0,
    recruit = false,
): IndustryPlan {
    const plan: IndustryPlan = { tag: n.tag, recruit, monthly, actions: [], source: '' };
    const i = n.industry;
    if (!i) return plan;
    const sites = w.provinces.filter(
        (p) =>
            p.controller === n.tag &&
            p.industry &&
            SECTORS.some((k) => p.industry!.installed[k] > 0),
    );
    const local = { ...w, provinces: sites };
    plan.source = JSON.stringify({
        sites: sites.map((p) => [
            p.id,
            p.port,
            p.industry!.installed,
            p.industry!.damage,
            p.infrastructure,
        ]),
        lines: i.lines.map((l) => [l.id, l.model, l.assignments, l.locked, l.paused, l.retool]),
        conversions: i.projects
            .filter((j) => j.kind === 'retool')
            .map((j) => [j.id, j.province, j.from, j.amount]),
    });
    // Reserve capacity for actual service demand, not an idle plant in every sector.
    // A one-plant sector alternates weekly between delegated production and services.
    const services = industrialServiceSectors(n);
    if (n.production.some((j) => BUILD_ITEMS.some((b) => b.id === j.item && b.kind === 'naval')))
        services.add('shipbuilding');
    const assignable = (sector: Sector) =>
        availableEstablishments(local, n, sector) +
        i.lines
            .filter((l) => !l.locked && i.models[l.model]?.sector === sector)
            .reduce((a, l) => a + lineEstablishments(l), 0);
    if (
        i.projects.some((j) => j.kind !== 'retool') &&
        availableEstablishments(local, n, 'civilian') <= i.civilianCommitted &&
        !SECTORS.some(
            (k) => k !== 'civilian' && k !== 'shipbuilding' && services.has(k) && assignable(k) > 0,
        )
    ) {
        const construction = SECTORS.filter((k) => k !== 'civilian' && k !== 'shipbuilding').sort(
            (a, b) => assignable(b) - assignable(a),
        )[0];
        if (construction && assignable(construction) > 0) services.add(construction);
    }
    const serviceWeek = Math.floor(w.hour / (24 * 7)) % 2 === 0;
    for (const sector of SECTORS) {
        if (sector === 'civilian') continue;
        const lines = i.lines.filter((l) => i.models[l.model]?.sector === sector);
        const managed = lines.filter((l) => !l.locked);
        const fixedOutput: Gear = {};
        for (const l of lines.filter((l) => l.locked && !l.paused && l.retool === 0)) {
            const m = i.models[l.model];
            if (m && allowed(n, m))
                sum(
                    fixedOutput,
                    m.family,
                    Math.floor((7 * lineEffectiveWork(n, l) * l.efficiency) / m.work),
                );
        }
        let remaining = assignable(sector);
        if (services.has(sector) && (remaining > 1 || (remaining === 1 && serviceWeek)))
            remaining--;
        const candidates = Object.keys(d.targets)
            .sort()
            .flatMap((id) => {
                const best = modelsFor(n, id)[0];
                if (!best || best.sector !== sector || militaryHull(best)) return [];
                const stock = (d.stock[id] ?? 0) + (fixedOutput[id] ?? 0);
                const need = Math.max(0, d.targets[id] - stock);
                const replacement = Math.max(0, (d.replacements[id] ?? 0) - stock);
                const existing = managed
                    .filter((l) => i.models[l.model]?.family === id)
                    .sort((a, b) => b.efficiency - a.efficiency || a.id - b.id)[0];
                // Retain a running assignment until stock is 10% above target; avoid weekly oscillation.
                if (need <= 0 && (!existing || existing.paused || stock > d.targets[id] * 1.1))
                    return [];
                return [
                    {
                        id,
                        best,
                        need,
                        existing,
                        weight: Math.max(1, (need + 2 * replacement) * best.work),
                        count: 0,
                    },
                ];
            })
            .sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))
            .slice(0, 8);
        const weight = candidates.reduce((a, c) => a + c.weight, 0);
        const budget = remaining;
        for (const c of candidates) {
            c.count =
                weight > 0 ? Math.min(remaining, Math.floor((budget * c.weight) / weight)) : 0;
            remaining -= c.count;
        }
        for (const c of candidates) {
            if (remaining <= 0) break;
            c.count++;
            remaining--;
        }
        const used = new Set<number>();
        for (const c of candidates) {
            if (!c.count) continue;
            const l = c.existing;
            if (l) {
                const old = i.models[l.model];
                const shouldSwitch =
                    monthly &&
                    l.retool === 0 &&
                    old.id !== c.best.id &&
                    (!allowed(n, old) || burden(n, c.best) < burden(n, old) * 0.7);
                if (lineEstablishments(l) !== c.count || l.paused || shouldSwitch)
                    plan.actions.push({
                        kind: 'update',
                        id: l.id,
                        capacity: c.count,
                        paused: false,
                        ...(shouldSwitch ? { model: c.best.id } : {}),
                    });
                used.add(l.id);
            } else plan.actions.push({ kind: 'create', model: c.best.id, capacity: c.count });
        }
        for (const l of managed) {
            if (!used.has(l.id) && (lineEstablishments(l) !== 0 || !l.paused))
                plan.actions.push({ kind: 'update', id: l.id, capacity: 0, paused: true });
        }
    }
    return plan;
}

/** Recompute the proposal and stage every allocation transaction before committing. */
export function applyIndustryPlan(w: World, plan: IndustryPlan, only?: number): boolean {
    const n = w.nations[plan.tag],
        i = n?.industry;
    if (
        !n ||
        !i ||
        i.management === 'manual' ||
        (only !== undefined &&
            (!Number.isSafeInteger(only) || only < 0 || only >= plan.actions.length))
    )
        return false;
    const demand = industrialDemand(
        n,
        w.units.filter((u) => u.tag === n.tag),
        plan.recruit,
    );
    if (
        JSON.stringify(planIndustry(w, n, demand, plan.monthly, plan.recruit)) !==
        JSON.stringify(plan)
    )
        return false;
    const staged = { ...n, industry: { ...i, lines: structuredClone(i.lines) } };
    const draft = {
        ...w,
        provinces: w.provinces.filter((p) => p.controller === n.tag),
        nations: { ...w.nations, [n.tag]: staged },
    };
    const actions = only === undefined ? plan.actions : [plan.actions[only]];
    const release = actions.filter(
        (a) =>
            a.kind === 'update' &&
            a.capacity <
                i.lines
                    .filter((l) => l.id === a.id)
                    .reduce((sum, l) => sum + lineEstablishments(l), 0),
    );
    const ordered = [...release, ...actions.filter((a) => !release.includes(a))];
    for (const action of ordered) {
        if (action.kind === 'create') {
            if (!queueLine(draft, n.tag, action.model, action.capacity, false)) return false;
        } else {
            const l = staged.industry.lines.find((l) => l.id === action.id);
            if (!l || l.locked) return false;
            if (action.model && !switchLine(draft, n.tag, action.id, action.model, false))
                return false;
            if (
                !updateLine(draft, n.tag, action.id, {
                    capacity: action.capacity,
                    paused: action.paused,
                    locked: false,
                })
            )
                return false;
        }
    }
    i.lines = staged.industry.lines;
    i.nextId = staged.industry.nextId;
    return true;
}

function partner(w: World, n: Nation, seller: Nation): boolean {
    return (
        seller !== n &&
        seller.ai &&
        seller.tag !== w.player &&
        !!seller.industry &&
        !atWar(w, n.tag, seller.tag) &&
        (n.relations[seller.tag] ?? 0) >= -25 &&
        (seller.relations[n.tag] ?? 0) >= -25 &&
        n.laws['embargo:' + seller.tag] !== 'true' &&
        seller.laws['embargo:' + n.tag] !== 'true' &&
        ![n, seller].some((x) => ['closed', 'embargo', 'autarky'].includes(x.laws.trade))
    );
}
function partners(w: World, n: Nation): Nation[] {
    return Object.values(w.nations)
        .filter((seller) => partner(w, n, seller))
        .sort((a, b) => a.tag.localeCompare(b.tag));
}

function importEquipment(w: World, n: Nation, d: Demand): void {
    const i = n.industry;
    if (!i) return;
    const urgent = Object.keys(d.targets)
        .map((id) => {
            const m = modelsFor(n, id)[0];
            const need = Math.max(
                0,
                (d.replacements[id] ?? 0) +
                    (d.training[id] ?? 0) +
                    (d.planned[id] ?? 0) -
                    (d.stock[id] ?? 0),
            );
            return { id, m, need };
        })
        .filter(
            (x) =>
                x.m &&
                x.need > 0 &&
                (i.effective[x.m.sector] < 0.01 ||
                    i.lines.some(
                        (l) =>
                            i.models[l.model]?.family === x.id && l.bottleneck.includes('shortage'),
                    )),
        )
        .sort((a, b) => b.need * b.m.work - a.need * a.m.work || a.id.localeCompare(b.id));
    const target = urgent[0];
    if (!target) return;
    const funds = Math.max(0, n.resources.money);
    for (const seller of partners(w, n)) {
        const source = seller.industry;
        if (!source) continue;
        const sellerDemand = equipmentDemand(
            seller,
            w.units.filter((u) => u.tag === seller.tag),
        );
        for (const m of modelsFor(n, target.id)) {
            const stock = source.inventory[m.id] ?? 0;
            const protectedStock = Math.min(
                stock,
                Math.max(
                    0,
                    (sellerDemand.targets[m.family] ?? 0) -
                        ((sellerDemand.stock[m.family] ?? 0) - stock),
                ),
            );
            const count = Math.floor(
                Math.min(
                    target.need,
                    stock - protectedStock,
                    (funds * 0.1) / Math.max(1, m.work),
                    1000,
                ),
            );
            if (count > 0 && procureEquipment(w, n.tag, seller.tag, m.id, count)) return;
        }
    }
}

// Material trade for AI nations is already handled by strategy.dailyTradeAI.
// A player who explicitly enables industry automation can also request one
// import per week, but existing bilateral contracts are never overwritten here.
function invest(w: World, n: Nation, lands: readonly Province[], d: Demand): void {
    const i = n.industry;
    if (!i || !lands.length || i.projects.length >= 2 || n.resources.money <= 0) return;
    const sites = [...lands]
        .filter((p) => p.owner === n.tag && p.controller === n.tag && p.terrain !== 'sea')
        .sort((a, b) => b.infrastructure - a.infrastructure || a.id - b.id);
    if (!sites.length) return;
    const pending = (kind: IndustryProject['kind'], sector?: Sector) =>
        i.projects.some((j) => j.kind === kind && (sector === undefined || j.sector === sector));
    const scale = Math.max(0.1, Math.min(5, i.installed.civilian * 0.08));
    const submit = (p: Province, request: Omit<ProjectRequest, 'province'>) =>
        queueIndustryProject(w, n.tag, { ...request, province: p.id });
    for (const p of sites) {
        if (
            !p.industry ||
            p.industry.damage < 0.1 ||
            i.projects.some((j) => j.province === p.id && j.kind === 'repair')
        )
            continue;
        const amount = Math.min(
            100,
            scale,
            SECTORS.reduce((s, k) => s + (p.industry?.installed[k] ?? 0), 0) * p.industry.damage,
        );
        if (amount > 0 && submit(p, { kind: 'repair', amount })) return;
    }
    // A civilian-only minor without spare construction capacity can convert
    // an existing cohort rather than queueing an impossible armament expansion.
    const armamentNeed = Object.keys(d.targets).some(
        (id) => modelsFor(n, id)[0]?.sector === 'armament' && d.targets[id] > (d.stock[id] ?? 0),
    );
    const civilianCount = sites.reduce((sum, p) => sum + (p.industry?.installed.civilian ?? 0), 0);
    const militaryCount = sites.reduce(
        (sum, p) =>
            sum +
            SECTORS.filter((k) => k !== 'civilian' && k !== 'shipbuilding').reduce(
                (count, k) => count + (p.industry?.installed[k] ?? 0),
                0,
            ),
        0,
    );
    if (
        armamentNeed &&
        militaryCount === 0 &&
        civilianCount <= 2 &&
        !pending('retool', 'armament')
    ) {
        const donor = sites.find((p) => freeEstablishmentsAt(n, p, 'civilian') > 0);
        if (
            donor &&
            submit(donor, { kind: 'retool', from: 'civilian', sector: 'armament', amount: 1 })
        )
            return;
    }
    const energy = i.flows.energy;
    if (energy.demand > energy.used * 1.15 && !pending('hydro') && !pending('power')) {
        for (const p of sites) {
            const site = p.industry;
            const room = site ? site.hydroPotential - site.hydro : 0;
            if (room > 0.01 && submit(p, { kind: 'hydro', amount: Math.min(room, scale) })) return;
        }
        if (
            n.resources.coal > i.flows.coal.demand * 3 &&
            submit(sites[0], { kind: 'power', amount: scale })
        )
            return;
    }
    if (
        i.civilianDemand > i.civilianFulfilled * 1.15 &&
        i.effective.civilian <= i.civilianDemand &&
        !pending('expand', 'civilian') &&
        submit(sites[0], {
            kind: 'expand',
            sector: 'civilian',
            amount: Math.max(1, Math.floor(scale)),
        })
    )
        return;
    const shortage = [...MATERIALS].sort(
        (a, b) => i.scarcity[b] - i.scarcity[a] || a.localeCompare(b),
    );
    for (const key of shortage) {
        const f = i.flows[key];
        if (i.scarcity[key] < 0.15 && n.resources[key] >= f.demand * 3) continue;
        if (i.projects.some((j) => j.kind === 'extract' && j.material === key)) continue;
        let best: Province | undefined;
        let room = 0;
        for (const p of sites) {
            const deposit = p.industry?.deposits[key];
            const available = deposit ? deposit.potential - deposit.developed : 0;
            if (available > room) {
                best = p;
                room = available;
            }
        }
        if (
            best &&
            room > 0.01 &&
            submit(best, { kind: 'extract', material: key, amount: Math.min(room, scale) })
        )
            return;
        if (
            key === 'rubber' &&
            (n.tech.synthetic_rubber ?? 0) > 0 &&
            !pending('syntheticRubber') &&
            n.resources.coal > i.flows.coal.demand * 3 &&
            n.resources.oil > i.flows.oil.demand * 3 &&
            submit(sites[0], { kind: 'syntheticRubber', amount: scale })
        )
            return;
    }
    if (n.resources.fuel < Math.max(reserveTarget(n, 'fuel'), 3 * i.flows.fuel.demand)) {
        if (
            n.resources.oil > i.flows.oil.demand * 3 &&
            !pending('refinery') &&
            submit(sites[0], { kind: 'refinery', amount: scale })
        )
            return;
        if (
            (n.tech.synthetic_fuel ?? 0) > 0 &&
            n.resources.coal > i.flows.coal.demand * 3 &&
            !pending('syntheticFuel') &&
            submit(sites[0], { kind: 'syntheticFuel', amount: scale })
        )
            return;
    }
    const sectorNeed = Object.keys(d.targets).reduce<Partial<Record<Sector, number>>>((out, id) => {
        const m = modelsFor(n, id)[0];
        if (m)
            out[m.sector] =
                (out[m.sector] ?? 0) + Math.max(0, d.targets[id] - (d.stock[id] ?? 0)) * m.work;
        return out;
    }, {});
    const sector = SECTORS.filter(
        (k) =>
            k !== 'civilian' &&
            !pending('expand', k) &&
            (sectorNeed[k] ?? 0) > i.effective[k] * 60 &&
            (k !== 'shipbuilding' || sites.some((p) => p.port > 0)),
    ).sort(
        (a, b) =>
            (sectorNeed[b] ?? 0) / Math.max(0.1, i.effective[b]) -
                (sectorNeed[a] ?? 0) / Math.max(0.1, i.effective[a]) || a.localeCompare(b),
    )[0];
    if (sector) {
        const site = sites.find((p) => sector !== 'shipbuilding' || p.port > 0);
        if (site) submit(site, { kind: 'expand', sector, amount: Math.max(1, Math.floor(scale)) });
    }
}

/** Weekly decisions use the completed daily ledger; no resources or work are granted directly. */
export function dailyIndustrialAI(
    w: World,
    n: Nation,
    lands: readonly Province[],
    units: readonly Unit[],
    wartime: boolean,
): void {
    const i = n.industry;
    const player = n.tag === w.player;
    const day = Math.floor(w.hour / 24);
    if (!i || i.management !== 'automatic' || (!player && !n.ai) || day % 7 !== 0) return;
    const monthly = day % 28 === 0;
    if (!player) {
        n.laws.economy = wartime ? 'war' : n.dissent < 15 ? 'full' : 'basic';
        const home = new Set(lands.map((p) => p.id));
        for (const p of [...i.projects])
            if (!home.has(p.province)) cancelIndustryProject(w, n.tag, p.id);
    }
    const d = industrialDemand(n, units, !player);
    applyIndustryPlan(w, planIndustry(w, n, d, monthly, !player));
    if (!player) importEquipment(w, n, d);
    if (monthly) {
        invest(w, n, lands, d);
    }
    // Major economies diversify recruitment when replacement stocks and local bases
    // permit it. Hulls are built at the dock, never requested as warehouse stock.
    if (!player && monthly && d.canRecruit && units.length >= 8 && n.resources.fuel > 50) {
        const choices = ['fighter', 'armor', 'destroyer'] as const;
        for (const id of choices) {
            const item = BUILD_ITEMS.find((b) => b.id === id)!;
            const sector =
                id === 'fighter' ? 'aircraft' : id === 'armor' ? 'vehicle' : 'shipbuilding';
            if (i.effective[sector] < 4 || n.resources.manpower < buildPersonnel(item)) continue;
            const same = units.filter((u) => u.brigades.includes(id)).length;
            if (same >= Math.max(1, Math.floor(units.length / 8))) continue;
            if (
                id !== 'destroyer' &&
                !Object.entries(equipmentRequirements(item.brigades!)).every(
                    ([family, q]) => (d.stock[family] ?? 0) >= q + (d.replacements[family] ?? 0),
                )
            )
                continue;
            const base = lands
                .filter(
                    (p) =>
                        p.owner === n.tag &&
                        p.controller === n.tag &&
                        (id === 'fighter' ? p.airbase > 0 : id === 'destroyer' ? p.port > 0 : true),
                )
                .sort((a, b) =>
                    id === 'destroyer' ? b.port - a.port || a.id - b.id : a.id - b.id,
                )[0];
            if (base && queueProduction(w, n.tag, id, base.id, false)) return;
        }
    }
    // Existing personnel shortages and equipment replacements come before recruitment.
    // Player automation manages industry, not independent unit orders.
    if (
        !player &&
        d.canRecruit &&
        Object.keys(d.planned).length &&
        Object.entries(d.planned).every(
            ([id, q]) =>
                (d.stock[id] ?? 0) >= q + (d.replacements[id] ?? 0) + (d.training[id] ?? 0),
        )
    ) {
        const capital = lands.find((p) => p.id === n.capital) ?? lands[0];
        if (capital) queueProduction(w, n.tag, 'infantry', capital.id, d.reserve);
    }
}
