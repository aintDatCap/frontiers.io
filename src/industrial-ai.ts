import { BUILD_ITEMS, buildPersonnel, queueProduction } from './economy';
import { equipmentRequirements, queueLine, switchLine, updateLine } from './equipment';
import {
    cancelIndustryProject,
    queueIndustryProject,
    reserveTarget,
    RESERVE_DAYS,
} from './industrial-core';
import { militaryHull } from './naval-equipment';
import {
    MATERIALS,
    SECTORS,
    type EquipmentModel,
    type ProductionLine,
    type IndustryProject,
    type Sector,
} from './industry-types';
import { personnel, targetPersonnel } from './manpower';
import {
    commissionDesign,
    DEFAULT_DESIGN,
    licenseResearchModel,
    previewDesign,
    procureResearchEquipment,
    researchState,
} from './research-system';
import { atWar, type Nation, type Province, type Unit, type World } from './types';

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

/** One quantity constraint for actual execution and the read-only forecast. */
export function productionGoalNeed(
    line: ProductionLine,
    model: EquipmentModel,
    demand: ReturnType<typeof equipmentDemand>,
    familyStock: number,
): number {
    switch (line.goal) {
        case 'fixed-order':
            return Math.max(0, (line.target ?? 0) - line.produced);
        case 'continuous':
            return Infinity;
        case 'meet-demand':
            return Math.max(0, (demand.targets[model.family] ?? 0) - familyStock);
        case 'build-reserves':
            return Math.max(0, (demand.reserves[model.family] ?? 0) - familyStock);
    }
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
        const sectorLeft = { ...i.effective };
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
        for (const l of [...i.lines].sort((a, b) => b.priority - a.priority || a.id - b.id)) {
            const m = i.models[l.model];
            if (!m || militaryHull(m) || !allowed(n, m) || l.paused || l.capacity <= 0) continue;
            const days = Math.max(0, horizon - Math.ceil(l.retool / l.capacity));
            let work = Math.min(l.capacity, sectorLeft[m.sector]);
            const need = productionGoalNeed(
                l,
                m,
                d,
                (stock[m.family] ?? 0) + (forecast[m.family] ?? 0),
            );
            for (const [key, rate] of Object.entries(m.recipe))
                if (rate > 0) work = Math.min(work, (inputs[key] ?? 0) / rate);
            const q = Math.floor(Math.min(need, (work * days * l.efficiency) / m.work));
            if (q <= 0) continue;
            const assigned = (q * m.work) / Math.max(0.15, l.efficiency) / horizon;
            sectorLeft[m.sector] -= assigned;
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
        m.work *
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
}
type IndustryAction =
    | {
          kind: 'update';
          id: number;
          capacity: number;
          paused: boolean;
          priority: number;
          model?: string;
      }
    | { kind: 'create'; model: string; capacity: number; priority: number };

/** A pure proposal; no allocations, line edits, or gear reservations. */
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
    const plan: IndustryPlan = { tag: n.tag, recruit, monthly, actions: [] };
    const i = n.industry;
    if (!i) return plan;
    for (const sector of SECTORS) {
        if (sector === 'civilian') continue;
        const lines = i.lines.filter((l) => i.models[l.model]?.sector === sector);
        const fixed = lines.filter(
            (l) =>
                l.locked ||
                l.goal === 'fixed-order' ||
                l.goal === 'continuous' ||
                l.goal === 'build-reserves',
        );
        let reservedCapacity = 0;
        const fixedOutput: Gear = {};
        for (const l of fixed) {
            const m = i.models[l.model];
            if (!m || l.paused || !allowed(n, m)) continue;
            const need = productionGoalNeed(
                l,
                m,
                d,
                (d.stock[m.family] ?? 0) + (fixedOutput[m.family] ?? 0),
            );
            if (need <= 0) continue;
            reservedCapacity += Math.min(
                l.capacity,
                l.retool + (need * m.work) / Math.max(0.15, l.efficiency),
            );
            if (l.retool <= 0)
                sum(
                    fixedOutput,
                    m.family,
                    Math.floor(Math.min(need, (7 * l.capacity * l.efficiency) / m.work)),
                );
        }
        const cap = Math.max(
            0,
            Math.min(i.effective[sector], i.installed[sector]) - reservedCapacity,
        );
        const candidates = Object.keys(d.targets)
            .sort()
            .flatMap((id) => {
                const best = modelsFor(n, id)[0];
                if (!best || best.sector !== sector || militaryHull(best)) return [];
                const supplied = (d.stock[id] ?? 0) + (fixedOutput[id] ?? 0);
                const need = Math.max(0, d.targets[id] - supplied);
                const replacement = Math.max(0, (d.replacements[id] ?? 0) - supplied);
                const training =
                    Math.max(
                        0,
                        (d.replacements[id] ?? 0) +
                            (d.training[id] ?? 0) +
                            (d.planned[id] ?? 0) -
                            supplied,
                    ) - replacement;
                const reserve = Math.max(0, need - replacement - training);
                const strategy = i.productionPriority ?? 'balanced';
                const weight =
                    strategy === 'reinforcement'
                        ? need + 7 * replacement
                        : strategy === 'expansion'
                          ? need + 7 * training
                          : strategy === 'stockpile'
                            ? need + 7 * reserve
                            : need + 2 * replacement;
                return [
                    {
                        id,
                        best,
                        need,
                        weight: Math.min(1e9, best.work * weight),
                        replacement,
                        training,
                        reserve,
                    },
                ];
            })
            .filter((x) => x.need > 0)
            .sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
        const chosen = candidates.slice(0, 8);
        const total = chosen.reduce((s, x) => s + x.weight, 0);
        const managed = lines.filter((l) => !fixed.includes(l));
        const used = new Set<number>();
        let remaining = cap;
        for (const c of chosen) {
            if (cap <= 0 || total <= 0) break;
            const capacity = Math.min(
                remaining,
                (cap * c.weight) / total,
                (c.need * c.best.work) / 7 / 0.35,
            );
            const strategy = i.productionPriority ?? 'balanced';
            const priority =
                strategy === 'expansion'
                    ? c.training > 0
                        ? 90
                        : c.replacement > 0
                          ? 75
                          : 50
                    : strategy === 'stockpile'
                      ? c.reserve > 0
                          ? 90
                          : c.replacement > 0
                            ? 75
                            : 50
                      : (d.replacements[c.id] ?? 0) > (d.stock[c.id] ?? 0)
                        ? 90
                        : (d.training[c.id] ?? 0) > 0
                          ? 75
                          : 50;
            if (capacity < 0.0001) continue;
            const existing = managed
                .filter((l) => i.models[l.model]?.family === c.id)
                .sort((a, b) => b.efficiency - a.efficiency || a.id - b.id)[0];
            if (existing) {
                const old = i.models[existing.model];
                const shouldSwitch =
                    monthly &&
                    existing.retool === 0 &&
                    old.id !== c.best.id &&
                    (!allowed(n, old) || burden(n, c.best) < burden(n, old) * 0.7);
                const model = shouldSwitch ? c.best : old;
                plan.actions.push({
                    kind: 'update',
                    id: existing.id,
                    capacity,
                    paused: false,
                    priority,
                    ...(shouldSwitch ? { model: model.id } : {}),
                });
                used.add(existing.id);
                remaining = Math.max(0, remaining - capacity);
            } else {
                plan.actions.push({ kind: 'create', model: c.best.id, capacity, priority });
                remaining = Math.max(0, remaining - capacity);
            }
        }
        // Preserve experienced lines rather than deleting them. Completed reserves do not consume capacity.
        for (const l of managed) {
            if (used.has(l.id)) continue;
            const id = i.models[l.model]?.family;
            if (!id) continue;
            plan.actions.push({
                kind: 'update',
                id: l.id,
                capacity: l.capacity,
                paused: true,
                priority: l.priority,
            });
        }
    }
    return plan;
}

/** Reject stale or altered proposals before touching any live state. */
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
    const current = planIndustry(w, n, demand, plan.monthly, plan.recruit);
    if (JSON.stringify(current) !== JSON.stringify(plan)) return false;
    // Stage all actions on a detached nation. Commands remain the authoritative
    // validation and account for efficiency loss, retool work and IDs.
    const staged = { ...n, industry: { ...i, lines: structuredClone(i.lines) } };
    const draft = { ...w, nations: { ...w.nations, [n.tag]: staged } };
    for (const action of only === undefined ? plan.actions : [plan.actions[only]]) {
        if (action.kind === 'create') {
            if (!queueLine(draft, n.tag, action.model, action.capacity, null, 'meet-demand'))
                return false;
            const line = staged.industry.lines.at(-1);
            if (!line || !updateLine(draft, n.tag, line.id, { priority: action.priority }))
                return false;
        } else {
            if (action.model && !switchLine(draft, n.tag, action.id, action.model)) return false;
            if (
                !updateLine(draft, n.tag, action.id, {
                    capacity: action.capacity,
                    goal: 'meet-demand',
                    paused: action.paused,
                    priority: action.priority,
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
        for (const m of modelsFor(n, target.id)) {
            const stock = source.inventory[m.id] ?? 0;
            const sellerDemand = equipmentDemand(
                seller,
                w.units.filter((u) => u.tag === seller.tag),
            );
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
            if (count > 0 && procureResearchEquipment(w, n.tag, seller.tag, m.id, count)) return;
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
        submit(sites[0], { kind: 'expand', sector: 'civilian', amount: scale })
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
        if (site) submit(site, { kind: 'expand', sector, amount: scale });
    }
}

function researchChoices(w: World, n: Nation, d: Demand): void {
    const i = n.industry;
    if (!i || !n.researchSystem) return;
    const s = researchState(n);
    const needed = (id: string) => (d.targets[id] ?? 0) > (d.stock[id] ?? 0);
    for (const id of Object.keys(d.targets).sort()) {
        if (!needed(id)) continue;
        const best = modelsFor(n, id)[0];
        if (!best || i.effective[best.sector] <= 0) continue;
        if (!MATERIALS.some((k) => i.scarcity[k] > 0.2 && (best.recipe[k] ?? 0) > 0)) continue;
        for (const seller of partners(w, n).slice(0, 6)) {
            const alternative = Object.values(seller.industry?.models ?? {}).find(
                (m) =>
                    m.family === id &&
                    !i.models[m.id] &&
                    allowed(n, m) &&
                    !m.provenance.startsWith('License from') &&
                    burden(n, m) < burden(n, best) * 0.7,
            );
            if (alternative && licenseResearchModel(w, n.tag, seller.tag, alternative.id)) return;
        }
        if (
            s.projects.some((p) => p.kind === 'design' && p.model.family === id) ||
            s.offers.some((o) => o.status === 'pending' && o.model.family === id)
        )
            continue;
        for (const substitution of [
            'mixed_airframe',
            'electrical_substitution',
            'material_efficiency',
        ] as const) {
            const options = { ...DEFAULT_DESIGN, substitution };
            const design = previewDesign(n, best.id, options);
            if (
                design &&
                burden(n, design.model) < burden(n, best) * 0.85 &&
                commissionDesign(w, n.tag, best.id, options) !== null
            )
                return;
        }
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
        if (!player && n.researchSystem?.automation) researchChoices(w, n, d);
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
