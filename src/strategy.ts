import { reinforcePersonnel, targetPersonnel, personnel, setPersonnel } from './manpower';
import { leadershipShare } from './types';
import { atWar, note, type World, type Resource, type Nation, type Province } from './types';
import { MATERIALS, INDUSTRIAL_MANAGEMENT, type Input, type TradePolicy } from './industry-types';
import { reserveTarget } from './industrial-core';
import { ensureCampaign, hasMilitaryAccess } from './campaign';
import type { OperationsState } from './operations';

// Additive campaign approximations, not a reproduction of TFH formulas.
export interface TradeDeal {
    from: string;
    to: string;
    resource: Resource;
    amount: number;
    price: number;
    // Optional for saves made before the industrial economy.
    shipped?: number;
    delivered?: number;
    lost?: number;
    paid?: number;
    route?: number[];
    mode?: 'land' | 'sea';
    reason?: string;
    failedDays?: number;
    fleet?: number;
    hullLossCarry?: number;
    hullsLost?: number;
}
export interface Convoy {
    tag: string;
    origin: number;
    dest: number;
    route: number[];
    delivered: number;
    shipped?: number;
    fleet?: number;
    hullLossCarry?: number;
    hullsLost?: number;
}
export interface SpyMission {
    tag: string;
    target: string;
    mission: string;
    priority: number;
}
export interface Leader {
    name: string;
    skill: number;
    traits: string[];
}
export interface StrategyState {
    trades: TradeDeal[];
    diplomaticPoints: Record<string, number>;
    convoys: Convoy[];
    intelligence: SpyMission[];
    mobilized: Record<string, boolean>;
    leaders: Record<number, Leader>;
    weather: Record<number, 'clear' | 'rain' | 'snow' | 'storm'>;
    lastDay: number;
    lastTradeDay?: number;
    convoyFleetInitialized?: Record<string, boolean>;
    equipmentShipments?: {
        day: number;
        ports: Record<number, number>;
        hulls: Record<string, number>;
    };
}
export function ensureStrategy(w: World): StrategyState {
    const extended = w as World & { strategy?: StrategyState };
    return (extended.strategy ??= {
        trades: [],
        diplomaticPoints: {},
        convoys: [],
        intelligence: [],
        mobilized: {},
        leaders: {},
        weather: {},
        lastDay: -1,
    });
}
type TradeResource = Exclude<Input, 'energy' | 'money'>;
const tradable: readonly TradeResource[] = [...MATERIALS, 'fuel', 'supplies'];
const isTradable = (r: Resource): r is TradeResource => tradable.some((m) => m === r);
const valid = (n: number) => Number.isFinite(n) && n > 0;
const positive = (n: number | undefined) => (n !== undefined && valid(n) ? n : 0);
const points = (s: StrategyState, tag: string) => s.diplomaticPoints[tag] ?? 0;
const available = (n: Nation, r: Input) =>
    Math.max(0, positive(n.resources[r]) - reserveTarget(n, r));
const allied = (a: Nation, b: Nation) =>
    !!a.faction && !['none', 'neutral'].includes(a.faction) && a.faction === b.faction;

export const CONVOY_MODEL = 'convoy_1936';
export const CONVOY_CAPACITY = 2;
type FleetAssignment = TradeDeal | Convoy;
const fleetOwner = (c: FleetAssignment) => ('tag' in c ? c.tag : c.from);
const hulls = (count: number | undefined) => Math.floor(positive(count));

/** One-time finite starting stock; explicit inventory is authoritative. */
export function initializeConvoyFleet(w: World): void {
    const s = ensureStrategy(w);
    const initialized = (s.convoyFleetInitialized ??= {});
    const missing = Object.values(w.nations).filter((n) => n.industry && !initialized[n.tag]);
    if (!missing.length) return;
    const ports = new Map<string, number>();
    for (const p of w.provinces)
        if (p.terrain !== 'sea')
            ports.set(p.controller, (ports.get(p.controller) ?? 0) + positive(p.port));
    for (const n of missing) {
        const i = n.industry;
        if (!i) continue;
        const base = Math.ceil(ports.get(n.tag) ?? 0);
        if (i.inventory[CONVOY_MODEL] === undefined) i.inventory[CONVOY_MODEL] = base;
        initialized[n.tag] = true;
    }
}

function releaseFleet(w: World, c: FleetAssignment): void {
    const i = w.nations[fleetOwner(c)]?.industry;
    if (i) i.inventory[CONVOY_MODEL] = hulls(i.inventory[CONVOY_MODEL]) + hulls(c.fleet);
    c.fleet = 0;
}
function assignFleet(w: World, c: FleetAssignment, amount: number): void {
    const i = w.nations[fleetOwner(c)]?.industry;
    if (!i) return;
    const q = Math.min(
        Math.max(
            0,
            hulls(i.inventory[CONVOY_MODEL]) - (shipmentUsage(w).hulls[fleetOwner(c)] ?? 0),
        ),
        Math.ceil(positive(amount) / CONVOY_CAPACITY),
    );
    i.inventory[CONVOY_MODEL] = hulls(i.inventory[CONVOY_MODEL]) - q;
    c.fleet = hulls(c.fleet) + q;
}
function sinkFleet(w: World, c: FleetAssignment, expected: number): number {
    const i = w.nations[fleetOwner(c)]?.industry;
    if (!i || !hulls(c.fleet)) return 0;
    const total = positive(c.hullLossCarry) + positive(expected);
    const lost = Math.min(hulls(c.fleet), Math.floor(total + 1e-10));
    c.hullLossCarry = total >= hulls(c.fleet) ? 0 : Math.max(0, total - lost);
    c.fleet = hulls(c.fleet) - lost;
    c.hullsLost = hulls(c.hullsLost) + lost;
    i.losses[CONVOY_MODEL] = hulls(i.losses[CONVOY_MODEL]) + lost;
    return lost;
}
export function assignedConvoyFleet(w: World, tag: string): number {
    const s = ensureStrategy(w);
    return [...s.convoys, ...s.trades]
        .filter((c) => fleetOwner(c) === tag)
        .reduce((sum, c) => sum + hulls(c.fleet), 0);
}

export function setTradeEmbargo(w: World, tag: string, target: string, enabled: boolean): boolean {
    const n = w.nations[tag];
    if (!n || !w.nations[target] || tag === target) return false;
    const key = 'embargo:' + target;
    if (enabled) n.laws[key] = 'true';
    else delete n.laws[key];
    return true;
}

export function tradeRestriction(w: World, a: Nation, b: Nation): string {
    if (atWar(w, a.tag, b.tag)) return 'war';
    if (a.laws['embargo:' + b.tag] === 'true' || b.laws['embargo:' + a.tag] === 'true')
        return 'embargo';
    if ([a, b].some((n) => ['closed', 'embargo', 'autarky'].includes(n.laws.trade)))
        return 'trade law';
    if (!allied(a, b)) {
        const relation = Math.min(a.relations[b.tag] ?? 0, b.relations[a.tag] ?? 0);
        if (relation <= -50) return 'hostile relations';
        if (relation < 25 && [a, b].some((n) => ['restricted', 'limited'].includes(n.laws.trade)))
            return 'trade law';
    }
    return '';
}

type TradeRoute = { mode: 'land' | 'sea'; path: number[] };
type RouteCache = {
    signature: string;
    routes: Map<string, TradeRoute | undefined>;
    map: Map<number, Province>;
    landByController: Map<string, Province[]>;
    orderedNeighbors: Map<number, number[]>;
    geography: {
        province: Province;
        id: number;
        controller: string;
        terrain: Province['terrain'];
        port: number;
        neighbors: number[];
    }[];
};
const routeCaches = new WeakMap<World, RouteCache>();
function routeContext(w: World) {
    // Compare exact geographic fields without serializing every edge every batch.
    // Cache is runtime-only; any direct ownership/port/edge mutation invalidates it.
    const day = Math.floor(w.hour / 24);
    const signature = JSON.stringify([
        Object.values(w.nations).map((n) => [n.tag, n.faction]),
        [...w.wars].sort(),
        ensureCampaign(w).agreements.filter(
            (a) => a.kind === 'access' && (a.expires === null || a.expires > day),
        ),
    ]);
    let cache = routeCaches.get(w);
    if (
        !cache ||
        cache.signature !== signature ||
        cache.geography.length !== w.provinces.length ||
        w.provinces.some((p, i) => {
            const q = cache!.geography[i];
            return (
                p !== q.province ||
                p.id !== q.id ||
                p.controller !== q.controller ||
                p.terrain !== q.terrain ||
                p.port !== q.port ||
                p.neighbors.length !== q.neighbors.length ||
                p.neighbors.some((id, j) => id !== q.neighbors[j])
            );
        })
    ) {
        const landByController = new Map<string, Province[]>();
        for (const p of w.provinces) {
            if (p.terrain === 'sea') continue;
            const provinces = landByController.get(p.controller) ?? [];
            provinces.push(p);
            landByController.set(p.controller, provinces);
        }
        cache = {
            signature,
            landByController,
            orderedNeighbors: new Map(
                w.provinces.map((p) => [p.id, [...p.neighbors].sort((a, b) => a - b)]),
            ),
            routes: new Map(),
            map: new Map(w.provinces.map((p) => [p.id, p])),
            geography: w.provinces.map((p) => ({
                province: p,
                id: p.id,
                controller: p.controller,
                terrain: p.terrain,
                port: p.port,
                neighbors: [...p.neighbors],
            })),
        };
        routeCaches.set(w, cache);
    }
    return { map: cache.map, cache };
}
type RouteContext = ReturnType<typeof routeContext>;
function cachedRoute(w: World, a: Nation, b: Nation, ctx: RouteContext) {
    const key = JSON.stringify([a.tag, b.tag]);
    if (!ctx.cache.routes.has(key)) {
        if (ctx.cache.routes.size >= 4096) ctx.cache.routes.clear();
        ctx.cache.routes.set(key, tradeRoute(w, a, b, ctx));
    }
    return ctx.cache.routes.get(key);
}

function shipmentUsage(w: World) {
    const s = ensureStrategy(w),
        day = Math.floor(w.hour / 24);
    if (s.equipmentShipments?.day !== day) s.equipmentShipments = { day, ports: {}, hulls: {} };
    return s.equipmentShipments;
}
/** Immediate equipment sale uses a real accessible route and finite free merchant capacity. */
export function reserveEquipmentShipment(
    w: World,
    seller: string,
    buyer: string,
    cargo: number,
): boolean {
    const a = w.nations[seller],
        b = w.nations[buyer];
    if (!a || !b || a === b || !valid(cargo) || tradeRestriction(w, a, b)) return false;
    const ctx = routeContext(w),
        route = cachedRoute(w, a, b, ctx);
    if (!route) return false;
    if (route.mode === 'land') return true;
    const s = ensureStrategy(w),
        usage = shipmentUsage(w),
        ends = [route.path[0], route.path.at(-1)!];
    const required = Math.ceil(cargo / CONVOY_CAPACITY);
    if (required + (usage.hulls[seller] ?? 0) > hulls(a.industry?.inventory[CONVOY_MODEL]))
        return false;
    for (const id of ends) {
        const used = [
            ...s.trades.filter(
                (t) =>
                    t.mode === 'sea' &&
                    t.route?.length &&
                    (t.route[0] === id || t.route.at(-1) === id),
            ),
            ...s.convoys.filter((c) => c.origin === id || c.dest === id),
        ].reduce((q, t) => q + positive(t.shipped), 0);
        if (used + (usage.ports[id] ?? 0) + cargo > positive(ctx.map.get(id)?.port) * 2)
            return false;
    }
    if (deliveryFraction(w, a, b, route) < 1 - 1e-9) return false;
    for (const id of ends) usage.ports[id] = (usage.ports[id] ?? 0) + cargo;
    usage.hulls[seller] = (usage.hulls[seller] ?? 0) + required;
    return true;
}
function routeSearch(
    ctx: RouteContext,
    starts: number[],
    goals: Set<number>,
    allowed: (p: Province) => boolean,
): number[] | undefined {
    if (!starts.length || !goals.size) return undefined;
    const queue = [...starts].sort((a, b) => a - b);
    const previous = new Map(queue.map((id) => [id, id]));
    for (let i = 0; i < queue.length; i++) {
        const id = queue[i];
        if (goals.has(id)) {
            const path = [id];
            let parent = previous.get(id);
            while (parent !== undefined && parent !== path[0]) {
                path.unshift(parent);
                parent = previous.get(parent);
            }
            return path;
        }
        for (const neighbor of ctx.cache.orderedNeighbors.get(id) ?? []) {
            const p = ctx.map.get(neighbor);
            if (!p || previous.has(neighbor) || !allowed(p)) continue;
            previous.set(neighbor, id);
            queue.push(neighbor);
        }
    }
    return undefined;
}

function tradeRoute(w: World, a: Nation, b: Nation, ctx: RouteContext): TradeRoute | undefined {
    const map = ctx.map;
    const origins = ctx.cache.landByController.get(a.tag) ?? [];
    const destinations = ctx.cache.landByController.get(b.tag) ?? [];
    const access = new Map<string, boolean>();
    const path = routeSearch(
        ctx,
        origins.map((p) => p.id),
        new Set(destinations.map((p) => p.id)),
        (p) => {
            if (p.terrain === 'sea') return false;
            if (p.controller === a.tag || p.controller === b.tag) return true;
            const cached = access.get(p.controller);
            if (cached !== undefined) return cached;
            const host = w.nations[p.controller];
            const allowed =
                !!host &&
                !atWar(w, a.tag, host.tag) &&
                !atWar(w, b.tag, host.tag) &&
                (allied(a, host) ||
                    allied(b, host) ||
                    hasMilitaryAccess(w, a.tag, host.tag) ||
                    hasMilitaryAccess(w, b.tag, host.tag));
            access.set(p.controller, allowed);
            return allowed;
        },
    );
    if (path) return { mode: 'land', path };

    // Same sea-only adjacency and controlled-port requirements as addConvoy.
    // Search from all exporting ports once rather than all pairs of ports.
    const ports = origins.filter((p) => p.port > 0);
    const goals = new Set(destinations.filter((p) => p.port > 0).map((p) => p.id));
    const seaStarts = new Map<number, number>();
    for (const p of ports.sort((a, b) => a.id - b.id))
        for (const id of p.neighbors)
            if (map.get(id)?.terrain === 'sea' && !seaStarts.has(id)) seaStarts.set(id, p.id);
    const sea = routeSearch(
        ctx,
        [...seaStarts.keys()],
        goals,
        (p) => p.terrain === 'sea' || goals.has(p.id),
    );
    const origin = sea && seaStarts.get(sea[0]);
    return sea && origin !== undefined ? { mode: 'sea', path: [origin, ...sea] } : undefined;
}

export function tradeOffer(
    w: World,
    from: string,
    to: string,
    resource: Resource,
    amount: number,
    price: number,
): boolean {
    return offerTrade(w, from, to, resource, amount, price);
}
function offerTrade(
    w: World,
    from: string,
    to: string,
    resource: Resource,
    amount: number,
    price: number,
    ctx?: RouteContext,
): boolean {
    const a = w.nations[from],
        b = w.nations[to];
    if (
        !a ||
        !b ||
        from === to ||
        !isTradable(resource) ||
        !valid(amount) ||
        !valid(price) ||
        !valid(amount * price) ||
        tradeRestriction(w, a, b)
    )
        return false;
    const s = ensureStrategy(w);
    if (points(s, from) < 1 || available(a, resource) <= 0 || available(b, 'money') <= 0)
        return false;
    if (s.trades.some((t) => t.from === from && t.to === to && t.resource === resource))
        return false;
    const route = cachedRoute(w, a, b, ctx ?? routeContext(w));
    if (!route) return false;
    initializeConvoyFleet(w);
    s.diplomaticPoints[from] = points(s, from) - 1;
    s.trades.push({
        from,
        to,
        resource,
        amount,
        price,
        delivered: 0,
        shipped: 0,
        lost: 0,
        paid: 0,
        route: [...route.path],
        mode: route.mode,
        fleet: 0,
    });
    return true;
}

export function cancelTrade(w: World, from: string, to: string, resource: Resource): boolean {
    const s = ensureStrategy(w);
    const count = s.trades.length;
    for (const t of s.trades)
        if (t.from === from && t.to === to && t.resource === resource) releaseFleet(w, t);
    s.trades = s.trades.filter((t) => t.from !== from || t.to !== to || t.resource !== resource);
    return s.trades.length !== count;
}

// Trade raids are settled before industrial allocation, so lost cargo never
// reaches the importer. The existing domestic supply convoys remain separate.
function deliveryFraction(w: World, a: Nation, b: Nation, route: TradeRoute): number {
    if (route.mode === 'land') return 1;
    const sea = new Set(route.path.slice(1, -1));
    const extended: World & { operations?: OperationsState } = w;
    let attack = 0,
        escort = 0;
    for (const u of [...w.units].sort((x, y) => x.id - y.id)) {
        if (
            u.kind !== 'naval' ||
            u.strength <= 0 ||
            u.organization <= 0 ||
            u.supply <= 0 ||
            u.fuel <= 0
        )
            continue;
        const mission = extended.operations?.missions[u.id];
        const onRoute =
            sea.has(u.province) ||
            (!!mission &&
                mission.remaining > 0 &&
                ['convoy_raid', 'naval_patrol'].includes(mission.mission) &&
                sea.has(mission.target));
        if (!onRoute) continue;
        const power =
            Math.min(1, u.strength / 100) *
            Math.min(1, u.organization / 100) *
            Math.max(1, u.brigades.length);
        if (atWar(w, u.tag, a.tag) || atWar(w, u.tag, b.tag)) attack += power;
        else if (u.tag === a.tag || u.tag === b.tag) escort += power;
    }
    return 1 - Math.min(0.9, attack / (4 + attack + escort * 2));
}

type Candidate = {
    deal: TradeDeal;
    resource: TradeResource;
    route: TradeRoute;
    fraction: number;
    limits: { key: string; requested: number; capacity: number; reason: string }[];
};

/** Run after worldwide extraction and before any country's allocation. */
export function settleIndustryTrade(w: World): void {
    const s = ensureStrategy(w),
        day = Math.floor(w.hour / 24);
    if (s.lastTradeDay === day) return;
    s.lastTradeDay = day;
    initializeConvoyFleet(w);
    // Release previous reservations before assigning the new day's finite fleet.
    for (const c of [...s.convoys, ...s.trades]) releaseFleet(w, c);
    const ctx = routeContext(w);
    const map = ctx.map;
    prepareSupplyFleet(w, ctx);
    s.trades = s.trades.filter(
        (t) =>
            w.nations[t.from] &&
            w.nations[t.to] &&
            t.from !== t.to &&
            !atWar(w, t.from, t.to) &&
            isTradable(t.resource),
    );
    const candidates: Candidate[] = [];
    const fractions = new Map<string, number>();
    const totals = new Map<string, number>();
    // Stable summation order; no incoming commodity or money can fund today's exports.
    const deals = [...s.trades].sort(
        (a, b) =>
            a.from.localeCompare(b.from) ||
            a.to.localeCompare(b.to) ||
            a.resource.localeCompare(b.resource) ||
            a.amount - b.amount ||
            a.price - b.price,
    );
    for (const t of deals) {
        t.shipped = t.delivered = t.lost = t.paid = 0;
        delete t.route;
        delete t.mode;
        t.reason = '';
        if (
            !isTradable(t.resource) ||
            !valid(t.amount) ||
            !valid(t.price) ||
            !valid(t.amount * t.price)
        ) {
            t.reason = 'invalid contract';
            continue;
        }
        const a = w.nations[t.from],
            b = w.nations[t.to];
        t.reason = tradeRestriction(w, a, b);
        if (t.reason) continue;
        const route = cachedRoute(w, a, b, ctx);
        if (!route) {
            t.reason = 'no accessible route';
            continue;
        }
        t.route = [...route.path];
        t.mode = route.mode;
        const pair = JSON.stringify([a.tag, b.tag]);
        if (!fractions.has(pair)) fractions.set(pair, deliveryFraction(w, a, b, route));
        const fraction = fractions.get(pair) ?? 1;
        const limits = [
            {
                key: JSON.stringify(['stock', t.from, t.resource]),
                requested: t.amount,
                capacity: available(a, t.resource),
                reason: 'stock or reserve',
            },
            {
                key: JSON.stringify(['money', t.to]),
                requested: t.amount * t.price * fraction,
                capacity: available(b, 'money'),
                reason: 'funds or reserve',
            },
        ];
        if (route.mode === 'sea') {
            for (const id of [route.path[0], route.path[route.path.length - 1]]) {
                limits.push({
                    key: JSON.stringify(['port', id]),
                    requested: t.amount,
                    capacity: Math.max(
                        0,
                        positive(map.get(id)?.port) * 2 - (shipmentUsage(w).ports[id] ?? 0),
                    ),
                    reason: 'port capacity',
                });
            }
        }
        for (const limit of limits)
            totals.set(limit.key, (totals.get(limit.key) ?? 0) + limit.requested);
        candidates.push({ deal: t, resource: t.resource, route, fraction, limits });
    }
    // Determine potential shipments from non-fleet constraints first, then
    // distribute whole hulls proportionally among viable contracts per exporter.
    // Stable largest-remainder tie breaking does not depend on insertion order.
    const maritime = new Map<
        string,
        { candidate: Candidate; need: number; share: number; assigned: number }[]
    >();
    for (const candidate of candidates) {
        if (candidate.route.mode !== 'sea') continue;
        const t = candidate.deal;
        const scale = Math.min(
            1,
            ...candidate.limits.map((l) => l.capacity / (totals.get(l.key) ?? l.requested)),
        );
        const need = Math.ceil(positive(t.amount * scale) / CONVOY_CAPACITY);
        const group = maritime.get(t.from) ?? [];
        group.push({ candidate, need, share: 0, assigned: 0 });
        maritime.set(t.from, group);
    }
    for (const [tag, group] of maritime) {
        const budget = Math.max(
            0,
            hulls(w.nations[tag]?.industry?.inventory[CONVOY_MODEL]) -
                (shipmentUsage(w).hulls[tag] ?? 0),
        );
        const total = group.reduce((sum, g) => sum + g.need, 0);
        const availableHulls = Math.min(budget, total);
        for (const g of group) {
            g.share = total > 0 ? (g.need * availableHulls) / total : 0;
            g.assigned = Math.floor(g.share);
        }
        let left = availableHulls - group.reduce((sum, g) => sum + g.assigned, 0);
        // Sorting is stable; candidates already have a canonical order.
        for (const g of [...group].sort((a, b) => b.share - b.assigned - (a.share - a.assigned)))
            if (left > 0 && g.assigned < g.need) {
                g.assigned++;
                left--;
            }
        for (const g of group) {
            const t = g.candidate.deal;
            assignFleet(w, t, g.assigned * CONVOY_CAPACITY);
            const key = JSON.stringify(['fleet', t.from, t.to, t.resource]);
            const requested = t.amount;
            g.candidate.limits.push({
                key,
                requested,
                capacity: hulls(t.fleet) * CONVOY_CAPACITY,
                reason: 'convoy fleet',
            });
            totals.set(key, requested);
        }
    }
    // Each shared constraint gives all contracts the same proportional cap.
    // Intersecting caps may leave unused capacity; never overspend or depend on order.
    for (const { deal: t, resource, fraction, limits } of candidates) {
        let scale = 1;
        for (const limit of limits) {
            const ratio = Math.min(1, limit.capacity / (totals.get(limit.key) ?? limit.requested));
            if (ratio < scale) {
                scale = ratio;
                t.reason = limit.reason;
            }
        }
        const a = w.nations[t.from],
            b = w.nations[t.to];
        const shipped = t.amount * scale;
        const delivered = shipped * fraction;
        const paid = delivered * t.price;
        t.shipped = shipped;
        t.delivered = delivered;
        t.lost = shipped - delivered;
        t.paid = paid;
        if (t.mode === 'sea') sinkFleet(w, t, (shipped / CONVOY_CAPACITY) * (1 - fraction));
        if (t.lost > 0)
            t.reason = t.reason ? t.reason + '; convoy disruption' : 'convoy disruption';
        if (!t.reason) t.reason = 'fulfilled';
        a.resources[resource] = Math.max(0, a.resources[resource] - shipped);
        b.resources[resource] += delivered;
        b.resources.money = Math.max(0, b.resources.money - paid);
        a.resources.money += paid;
        if (a.industry) {
            a.industry.flows[resource].exports += shipped;
            a.industry.flows.money.imports += paid;
        }
        if (b.industry) {
            b.industry.flows[resource].imports += delivered;
            b.industry.flows.money.exports += paid;
        }
    }
    for (const t of s.trades)
        t.failedDays = positive(t.delivered) > 0 ? 0 : (t.failedDays ?? 0) + 1;
}

/** Separate authorization for import contracts, independent of production and R&D. */
export function setTradePolicy(w: World, tag: string, policy: TradePolicy): boolean {
    const i = w.nations[tag]?.industry;
    if (
        !i ||
        !INDUSTRIAL_MANAGEMENT.includes(policy.management) ||
        !Number.isFinite(policy.dailyBudget) ||
        policy.dailyBudget < 0 ||
        policy.dailyBudget > 10000 ||
        !Number.isFinite(policy.minReliability) ||
        policy.minReliability < 0 ||
        policy.minReliability > 1
    )
        return false;
    i.tradePolicy = { ...policy };
    return true;
}
export interface TradeProposal {
    from: string;
    to: string;
    resource: TradeResource;
    amount: number;
    price: number;
    mode: 'land' | 'sea';
    reliability: number;
    deliverable: number;
    remainingDeficit: number;
}
/** Read-only estimates for a weekly review; the live settlement still enforces all shared limits. */
export function previewImports(
    w: World,
    tag: string,
    resource?: TradeResource,
    ctx?: RouteContext,
): TradeProposal[] {
    const buyer = w.nations[tag],
        i = buyer?.industry;
    if (!i || !buyer || (resource && !isTradable(resource))) return [];
    const s = ensureStrategy(w),
        policy = i.tradePolicy;
    const committed = s.trades
        .filter((t) => t.to === tag)
        .reduce((sum, t) => sum + t.amount * t.price, 0);
    const budget = Math.min(
        Math.max(0, policy.dailyBudget - committed),
        available(buyer, 'money') / 7,
    );
    if (budget <= 0.1) return [];
    const targets = tradable
        .filter((r) => !resource || r === resource)
        .map((r) => {
            const f = i.flows[r];
            const net =
                f.extraction +
                f.imports +
                f.produced -
                f.exports -
                Math.max(f.demand, i.grossDemand[r]);
            const gap = Math.max(0, reserveTarget(buyer, r) - buyer.resources[r]);
            return { r, need: Math.max(0, gap / 30 - net) };
        })
        .filter((x) => x.need > 0.1 && !s.trades.some((t) => t.to === tag && t.resource === x.r))
        .sort((a, b) => b.need - a.need || a.r.localeCompare(b.r));
    const target = targets[0];
    if (!target) return [];
    const sellers = Object.values(w.nations)
        .filter(
            (n) =>
                n !== buyer &&
                n.tag !== w.player &&
                n.ai &&
                n.industry &&
                points(s, n.tag) >= 1 &&
                !tradeRestriction(w, n, buyer),
        )
        .map((n) => {
            const f = n.industry!.flows[target.r];
            const outgoing = s.trades
                .filter((t) => t.from === n.tag && t.resource === target.r)
                .reduce((sum, t) => sum + t.amount, 0);
            const net = f.extraction + f.produced + f.imports - Math.max(f.demand, f.used);
            const surplus = Math.max(0, available(n, target.r) / 7 + Math.max(0, net) - outgoing);
            return { n, surplus };
        })
        .filter((x) => x.surplus > 0.1)
        .sort((a, b) => b.surplus - a.surplus || a.n.tag.localeCompare(b.n.tag))
        .slice(0, 6);
    if (!sellers.length) return [];
    const routeCtx = ctx ?? routeContext(w);
    const result: TradeProposal[] = [];
    for (const { n, surplus } of sellers) {
        const route = cachedRoute(w, n, buyer, routeCtx);
        if (!route) continue;
        const reliability = deliveryFraction(w, n, buyer, route);
        if (reliability + 1e-9 < policy.minReliability) continue;
        let capacity = surplus;
        if (route.mode === 'sea') {
            const ports = [route.path[0], route.path[route.path.length - 1]];
            const portsUsed = (id: number) =>
                s.trades
                    .filter(
                        (t) =>
                            t.mode === 'sea' &&
                            t.route &&
                            (t.route[0] === id || t.route.at(-1) === id),
                    )
                    .reduce((sum, t) => sum + (t.shipped ?? 0), 0);
            capacity = Math.min(
                capacity,
                hulls(n.industry!.inventory[CONVOY_MODEL]) * CONVOY_CAPACITY,
                ...ports.map((id) =>
                    Math.max(0, positive(routeCtx.map.get(id)?.port) * 2 - portsUsed(id)),
                ),
            );
        }
        const amount =
            Math.floor(Math.min(target.need / Math.max(0.1, reliability), capacity, budget) * 10) /
            10;
        if (amount <= 0.1) continue;
        result.push({
            from: n.tag,
            to: tag,
            resource: target.r,
            amount,
            price: 1,
            mode: route.mode,
            reliability,
            deliverable: amount * reliability,
            remainingDeficit: Math.max(0, target.need - amount * reliability),
        });
    }
    return result.sort(
        (a, b) =>
            b.deliverable - a.deliverable ||
            b.reliability - a.reliability ||
            a.from.localeCompare(b.from),
    );
}
export function applyTradeProposal(w: World, proposal: TradeProposal): boolean {
    const current = previewImports(w, proposal.to, proposal.resource).find(
        (p) => p.from === proposal.from,
    );
    if (!current || JSON.stringify(current) !== JSON.stringify(proposal)) return false;
    return tradeOffer(
        w,
        proposal.from,
        proposal.to,
        proposal.resource,
        proposal.amount,
        proposal.price,
    );
}

// Stagger weekly reviews by nation to avoid synchronized pathfinding spikes.
// No player purchase without explicit trade authorization.
export function dailyTradeAI(w: World): void {
    const s = ensureStrategy(w),
        day = Math.floor(w.hour / 24);
    if (s.lastTradeDay !== day) return;
    const buyers = Object.values(w.nations)
        .filter(
            (n) =>
                n.industry?.tradePolicy.management === 'automatic' &&
                (n.tag === w.player || n.ai) &&
                [...n.tag].reduce((slot, c) => (slot * 31 + c.charCodeAt(0)) % 7, 0) === day % 7,
        )
        .sort((a, b) => a.tag.localeCompare(b.tag));
    for (const t of [...s.trades])
        if (
            w.nations[t.from]?.ai &&
            w.nations[t.to]?.industry?.tradePolicy.management === 'automatic' &&
            (t.failedDays ?? 0) >= 14
        )
            cancelTrade(w, t.from, t.to, t.resource);
    const ctx = routeContext(w);
    for (const buyer of buyers) {
        const proposal = previewImports(w, buyer.tag, undefined, ctx)[0];
        if (proposal)
            offerTrade(
                w,
                proposal.from,
                proposal.to,
                proposal.resource,
                proposal.amount,
                proposal.price,
                ctx,
            );
    }
}
function seaRoute(ctx: RouteContext, origin: number, dest: number): number[] | undefined {
    const key = JSON.stringify(['supply', origin, dest]);
    if (!ctx.cache.routes.has(key)) {
        const starts = (ctx.map.get(origin)?.neighbors ?? []).filter(
            (id) => ctx.map.get(id)?.terrain === 'sea',
        );
        const sea = routeSearch(
            ctx,
            starts,
            new Set([dest]),
            (p) => p.terrain === 'sea' || p.id === dest,
        );
        if (ctx.cache.routes.size >= 4096) ctx.cache.routes.clear();
        ctx.cache.routes.set(key, sea ? { mode: 'sea', path: [origin, ...sea] } : undefined);
    }
    return ctx.cache.routes.get(key)?.path;
}
function supplyRoute(c: Convoy, ctx: RouteContext): number[] | undefined {
    const a = ctx.map.get(c.origin),
        b = ctx.map.get(c.dest);
    if (!a || !b || a.controller !== c.tag || b.controller !== c.tag || a.port <= 0 || b.port <= 0)
        return undefined;
    return seaRoute(ctx, c.origin, c.dest);
}
function prepareSupplyFleet(w: World, ctx: RouteContext): void {
    const s = ensureStrategy(w);
    // Domestic military supply has first claim on ships; stable tie-break by endpoints.
    for (const c of [...s.convoys].sort(
        (a, b) => a.tag.localeCompare(b.tag) || a.origin - b.origin || a.dest - b.dest,
    )) {
        const route = supplyRoute(c, ctx);
        if (!route) {
            releaseFleet(w, c);
            c.route = [];
            continue;
        }
        c.route = [...route];
        const capacity =
            Math.min(positive(ctx.map.get(c.origin)?.port), positive(ctx.map.get(c.dest)?.port)) *
            2;
        if (hulls(c.fleet) > Math.ceil(capacity / CONVOY_CAPACITY)) releaseFleet(w, c);
        assignFleet(w, c, Math.max(0, capacity - hulls(c.fleet) * CONVOY_CAPACITY));
    }
}
export function cancelConvoy(w: World, tag: string, origin: number, dest: number): boolean {
    const s = ensureStrategy(w);
    const c = s.convoys.find((c) => c.tag === tag && c.origin === origin && c.dest === dest);
    if (!c) return false;
    releaseFleet(w, c);
    s.convoys = s.convoys.filter((v) => v !== c);
    return true;
}

/** Active reserved routes for operations targeting, including foreign trade. */
export function enemyConvoyRoutes(w: World, attacker: string, sea: number): FleetAssignment[] {
    const s = ensureStrategy(w);
    const map = new Map(w.provinces.map((p) => [p.id, p]));
    return [...s.convoys, ...s.trades].filter((c) => {
        if (!hulls(c.fleet) || !c.route?.slice(1, -1).includes(sea)) return false;
        const owner = fleetOwner(c);
        if (!atWar(w, attacker, owner) && !('to' in c && atWar(w, attacker, c.to))) return false;
        const a = map.get(c.route[0]),
            b = map.get(c.route[c.route.length - 1]);
        return (
            !!a &&
            !!b &&
            a.port > 0 &&
            b.port > 0 &&
            a.controller === owner &&
            b.controller === ('to' in c ? c.to : owner)
        );
    });
}

/** Hourly raid: sink actual assigned equipment, and interdict domestic cargo.
 * Industrial deliveries already settled are not removed retroactively. */
export function raidConvoys(w: World, attacker: string, sea: number, power: number): number {
    const targets = enemyConvoyRoutes(w, attacker, sea);
    if (!targets.length || !valid(power)) return 0;
    let lost = 0;
    for (const c of targets) {
        const owner = fleetOwner(c);
        const escort = w.units
            .filter(
                (u) =>
                    u.tag === owner &&
                    u.kind === 'naval' &&
                    u.province === sea &&
                    u.strength > 0 &&
                    u.organization > 0 &&
                    u.supply > 0 &&
                    u.fuel > 0,
            )
            .reduce((sum, u) => sum + (u.strength * u.organization) / 10000, 0);
        const expected = (power * 0.2) / (targets.length * (1 + escort));
        lost += sinkFleet(w, c, expected);
        if ('tag' in c) {
            const dest = w.provinces.find((p) => p.id === c.dest);
            if (dest) {
                const cargo = Math.min(
                    positive(c.delivered),
                    positive(dest.supply),
                    expected * CONVOY_CAPACITY,
                );
                c.delivered -= cargo;
                dest.supply -= cargo;
            }
        }
    }
    return lost;
}
export function addConvoy(w: World, tag: string, origin: number, dest: number): boolean {
    const a = w.provinces.find((p) => p.id === origin),
        b = w.provinces.find((p) => p.id === dest);
    if (
        !w.nations[tag] ||
        !a ||
        !b ||
        origin === dest ||
        a.controller !== tag ||
        b.controller !== tag ||
        a.port <= 0 ||
        b.port <= 0
    )
        return false;
    const route = seaRoute(routeContext(w), origin, dest);
    if (!route) return false;
    const s = ensureStrategy(w);
    if (s.convoys.some((c) => c.tag === tag && c.origin === origin && c.dest === dest))
        return false;
    initializeConvoyFleet(w);
    const c: Convoy = { tag, origin, dest, route: [...route], delivered: 0, fleet: 0 };
    assignFleet(w, c, Math.min(a.port, b.port) * 2);
    s.convoys.push(c);
    return true;
}
export function setSpyMission(w: World, tag: string, target: string, mission: string): boolean {
    if (
        !w.nations[tag] ||
        !w.nations[target] ||
        !['counterintelligence', 'military', 'disrupt', 'support', 'none'].includes(mission)
    )
        return false;
    if (tag === target && !['counterintelligence', 'none'].includes(mission)) return false;
    const s = ensureStrategy(w);
    const old = s.intelligence.find((m) => m.tag === tag && m.target === target);
    if (mission === 'none') {
        s.intelligence = s.intelligence.filter((m) => m !== old);
        return true;
    }
    if (old) old.mission = mission;
    else s.intelligence.push({ tag, target, mission, priority: 1 });
    return true;
}
export function mobilize(w: World, tag: string): boolean {
    const n = w.nations[tag];
    if (!n) return false;
    const s = ensureStrategy(w);
    if (n.laws.mobilization === 'mobilized') return false;
    s.mobilized[tag] = true;
    n.laws.mobilization = 'mobilized';
    note(w, tag + ' mobilized');
    return true;
}
// Deterministic local weather without consuming the combat RNG.
function weatherRoll(id: number, day: number): number {
    let x = Math.imul(id + 1, 0x45d9f3b) ^ Math.imul(day + 1, 0x119de1f3);
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
export function dailyStrategy(w: World): void {
    const s = ensureStrategy(w),
        day = Math.floor(w.hour / 24);
    if (s.lastDay === day) return;
    s.lastDay = day;
    for (const n of Object.values(w.nations)) {
        s.mobilized[n.tag] = n.laws.mobilization === 'mobilized';
        s.diplomaticPoints[n.tag] = Math.min(
            100,
            points(s, n.tag) + Math.max(0, n.leadership * leadershipShare(n, 'diplomacy')),
        );
    }
    // Trade settlement belongs to dailyEconomy, after extraction.
    dailyTradeAI(w);
    initializeConvoyFleet(w);
    if (s.convoys.length) {
        const ctx = routeContext(w);
        // If economy did not already reserve today's domestic fleet (e.g. new world).
        if (s.lastTradeDay !== day) prepareSupplyFleet(w, ctx);
        const portUsed = new Map<number, number>(
            Object.entries(shipmentUsage(w).ports).map(([id, q]) => [Number(id), q]),
        );
        for (const t of s.trades)
            if (s.lastTradeDay === day && t.mode === 'sea' && t.route?.length)
                for (const id of [t.route[0], t.route[t.route.length - 1]])
                    portUsed.set(id, (portUsed.get(id) ?? 0) + positive(t.shipped));
        for (const c of [...s.convoys].sort(
            (a, b) => a.tag.localeCompare(b.tag) || a.origin - b.origin || a.dest - b.dest,
        )) {
            c.delivered = c.shipped = 0;
            const a = ctx.map.get(c.origin),
                b = ctx.map.get(c.dest);
            const route = supplyRoute(c, ctx);
            const owner = w.nations[c.tag];
            if (!a || !b || !route || !owner) {
                releaseFleet(w, c);
                c.route = [];
                continue;
            }
            c.route = [...route];
            const amount = Math.max(
                0,
                Math.min(
                    a.supply,
                    a.port * 2 - (portUsed.get(a.id) ?? 0),
                    b.port * 2 - (portUsed.get(b.id) ?? 0),
                    hulls(c.fleet) * CONVOY_CAPACITY,
                ),
            );
            const fraction = deliveryFraction(w, owner, owner, { mode: 'sea', path: route });
            a.supply -= amount;
            b.supply += amount * fraction;
            c.shipped = amount;
            c.delivered = amount * fraction;
            sinkFleet(w, c, (amount / CONVOY_CAPACITY) * (1 - fraction));
            for (const id of [a.id, b.id]) portUsed.set(id, (portUsed.get(id) ?? 0) + amount);
        }
    }
    for (const n of Object.values(w.nations)) {
        const missions = s.intelligence.filter(
            (m) => m.tag === n.tag && w.nations[m.target] && m.priority > 0,
        );
        const total = missions.reduce((sum, m) => sum + m.priority, 0);
        for (const m of missions) {
            const target = w.nations[m.target],
                gain =
                    (Math.max(0, n.leadership * leadershipShare(n, 'espionage')) * m.priority) /
                    total;
            const spies = (n.spies[m.target] = Math.min(10, (n.spies[m.target] ?? 0) + gain * 0.1));
            if (m.mission === 'disrupt')
                target.dissent = Math.min(100, target.dissent + spies * 0.002);
            if (m.mission === 'support') target.unity = Math.min(100, target.unity + spies * 0.002);
            if (m.mission === 'counterintelligence') {
                for (const other of Object.values(w.nations))
                    if (other.tag !== n.tag)
                        other.spies[n.tag] = Math.max(0, (other.spies[n.tag] ?? 0) - spies * 0.01);
            }
        }
    }
    for (const u of w.units) {
        const n = w.nations[u.tag];
        if (!n) continue;
        if (!s.leaders[u.id])
            s.leaders[u.id] = {
                name: 'Commander ' + u.id,
                skill: 1 + Math.floor(weatherRoll(u.id, 0) * 3),
                traits: [],
            };
        if (u.strength <= 0) continue;
        if (n.laws.mobilization === 'mobilized' && u.kind === 'land') reinforcePersonnel(n, u, 1);
        else if (u.reserve && personnel(u) > targetPersonnel(n, u)) {
            const released = Math.min(
                personnel(u) - targetPersonnel(n, u),
                Math.max(1, Math.floor(personnel(u) * 0.02)),
            );
            setPersonnel(u, personnel(u) - released);
            n.resources.manpower += released;
        }
    }
    const month = new Date(Date.UTC(1936, 0, 1) + day * 86400000).getUTCMonth();
    for (const p of w.provinces) {
        const r = weatherRoll(p.id, day);
        s.weather[p.id] =
            r < 0.08
                ? 'storm'
                : r < 0.3
                  ? p.terrain !== 'sea' && p.terrain !== 'desert' && (month === 11 || month < 2)
                      ? 'snow'
                      : 'rain'
                  : 'clear';
    }
}
