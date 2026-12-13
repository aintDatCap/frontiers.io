import { industrialProjectWork } from './industrial-projects';
import { validPlanAuthority } from './plans';
import { belongsToGroup } from './theaters';
import {
    MATERIALS,
    SECTORS,
    STOCKS,
    RESERVE_POLICIES,
    INDUSTRIAL_MANAGEMENT,
} from './industry-types';
import { INPUTS } from './industrial-core';
import { MISSIONS } from './operations';
import { validateResearch } from './research-system';
import { EQUIPMENT_CATALOG, equipmentRequirements } from './equipment';
import { BUILD_ITEMS, buildPersonnel } from './economy';
import { PARTIES, MINISTER_ROLES, MINISTERS, OCCUPATION_POLICIES } from './government';
import type { World, Province, Unit, Nation } from './types';
import type { MapData } from './game';
const obj = (x: unknown): x is Record<string, unknown> =>
    !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): x is number =>
    typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const int = (x: unknown, min = 0): x is number => num(x, min) && Number.isSafeInteger(x);
const str = (x: unknown, max = 500): x is string => typeof x === 'string' && x.length <= max;
const numericRecord = (x: unknown, min = 0, max = Number.MAX_SAFE_INTEGER) =>
    obj(x) && Object.values(x).every((v) => num(v, min, max));
const strings = (x: unknown, max = 500) => Array.isArray(x) && x.every((v) => str(v, max));
const terrain = new Set([
    'plains',
    'forest',
    'mountain',
    'urban',
    'desert',
    'jungle',
    'marsh',
    'sea',
]);
const resourceKeys = ['energy', 'metal', 'rares', 'oil', 'fuel', 'supplies', 'money', 'manpower'];
const leadershipKeys = ['research', 'officers', 'diplomacy', 'espionage'];
const fail = (s: string): never => {
    throw new Error('Invalid save: ' + s);
};
export function mapIdentity(data: { provinces: readonly Province[] }): string {
    let h = 2166136261;
    const add = (x: number) => {
        h = Math.imul(h ^ x, 16777619) >>> 0;
    };
    for (const p of [...data.provinces].sort((a, b) => a.id - b.id)) {
        add(p.id);
        add(Math.round(p.x * 1000));
        add(Math.round(p.y * 1000));
        for (const n of [...p.neighbors].sort((a, b) => a - b)) add(n);
        add(-1);
    }
    return data.provinces.length + '-' + h.toString(16);
}
const countRecord = (x: unknown, keys: string[]) => obj(x) && keys.every((k) => int(x[k]));
function validManpower(x: unknown): boolean {
    if (
        !obj(x) ||
        !countRecord(x.losses, ['killed', 'wounded', 'captured', 'missing', 'attrition']) ||
        !countRecord(x.byKind, ['land', 'air', 'naval', 'hq']) ||
        !int(x.recovered) ||
        !num(x.carry, 0, 1) ||
        !num(x.lastRecruitment, -Number.MAX_SAFE_INTEGER) ||
        !Number.isSafeInteger(x.lastRecruitment) ||
        !num(x.lastDay, -1) ||
        !Number.isSafeInteger(x.lastDay) ||
        !Array.isArray(x.recovering) ||
        x.recovering.length > 366 ||
        !Array.isArray(x.history) ||
        x.history.length > 180
    )
        return false;
    for (const key of ['killedCarry', 'missingCarry', 'recoveryCarry'])
        if (x[key] !== undefined && !num(x[key], 0, key === 'missingCarry' ? 2 : 1)) return false;
    if (!x.recovering.every((r) => obj(r) && int(r.day) && int(r.count))) return false;
    if (
        !x.history.every(
            (h) =>
                obj(h) &&
                int(h.day) &&
                int(h.available) &&
                int(h.deployed) &&
                int(h.training) &&
                int(h.casualties),
        )
    )
        return false;
    for (const key of ['byOpponent', 'byTheater']) {
        const value = x[key];
        if (
            value !== undefined &&
            (!obj(value) ||
                Object.keys(value).length > 200000 ||
                !Object.values(value).every((v) => int(v)))
        )
            return false;
    }
    if (
        x.battles !== undefined &&
        (!Array.isArray(x.battles) ||
            x.battles.length > 256 ||
            !x.battles.every(
                (b) =>
                    obj(b) &&
                    int(b.province) &&
                    typeof b.kind === 'string' &&
                    ['land', 'air', 'naval', 'hq'].includes(b.kind) &&
                    int(b.startHour) &&
                    int(b.lastHour) &&
                    b.lastHour >= b.startHour &&
                    int(b.count),
            ))
    )
        return false;
    if (!obj(x.losses) || !int(x.losses.wounded)) return false;
    return x.recovered + x.recovering.reduce((sum, r) => sum + r.count, 0) <= x.losses.wounded;
}
export function checkWorld(x: unknown): World {
    if (
        !obj(x) ||
        !int(x.hour) ||
        !int(x.seed) ||
        !int(x.nextUnitId, 1) ||
        !str(x.player, 12) ||
        !str(x.scenario, 64) ||
        !obj(x.nations) ||
        !Array.isArray(x.provinces) ||
        !Array.isArray(x.units) ||
        !strings(x.wars, 32) ||
        !strings(x.log, 2000)
    )
        return fail('missing or malformed world fields');
    const w = x as unknown as World;
    if (
        w.provinces.length < 1 ||
        w.provinces.length > 200000 ||
        w.units.length > 200000 ||
        Object.keys(w.nations).length > 1000
    )
        return fail('world limits exceeded');
    if (!Object.hasOwn(w.nations, w.player)) return fail('unknown player nation');
    const ids = new Set<number>(),
        tags = new Set(Object.keys(w.nations)),
        units = new Set<number>();
    for (const [tag, n] of Object.entries(w.nations)) {
        if (
            !/^[A-Z0-9]{2,12}$/.test(tag) ||
            !obj(n) ||
            n.tag !== tag ||
            ['ic', 'budget', 'research'].some((k) => Object.hasOwn(n, k)) ||
            !str(n.name) ||
            !num(n.color, 0, 0xffffff) ||
            !int(n.capital) ||
            !str(n.faction) ||
            !numericRecord(n.resources) ||
            !resourceKeys.every((k) => Object.hasOwn(n.resources, k)) ||
            !num(n.leadership) ||
            !num(n.unity, 0, 100) ||
            !num(n.dissent, 0, 100) ||
            !num(n.neutrality, 0, 100) ||
            !num(n.officers) ||
            !numericRecord(n.tech) ||
            !numericRecord(n.relations, -100, 100) ||
            !numericRecord(n.spies, 0, 100) ||
            !obj(n.laws) ||
            !Object.values(n.laws).every((v) => str(v)) ||
            Object.hasOwn(n, 'reinforcementBudget') ||
            !numericRecord(n.leadershipBudget, 0, 100) ||
            !leadershipKeys.every((k) => Object.hasOwn(n.leadershipBudget, k)) ||
            typeof n.ai !== 'boolean' ||
            !Array.isArray(n.production)
        )
            return fail('nation ' + tag);
        if (!int(n.resources.manpower) || !validManpower(n.manpower))
            return fail('manpower ' + tag);
        if (
            !n.production.every(obj) ||
            new Set(n.production.map((j) => j.id)).size !== n.production.length ||
            !validIndustry(n) ||
            !n.researchSystem ||
            !validateResearch(n)
        )
            return fail('industry ' + tag);
        for (const j of n.production) {
            const b = BUILD_ITEMS.find((item) => item.id === j.item);
            if (
                !b ||
                !int(j.id, 1) ||
                (j.priority !== undefined && ![25, 50, 75].includes(j.priority)) ||
                j.cost !== b.cost ||
                !int(j.days, Math.max(1, Math.ceil(b.days * 0.65))) ||
                j.days > b.days ||
                !num(j.progress, 0, j.days) ||
                !int(j.province) ||
                (j.deploymentHQ !== undefined &&
                    (!int(j.deploymentHQ, 1) ||
                        j.deploymentHQ >= w.nextUnitId ||
                        !['land', 'hq'].includes(b.kind ?? ''))) ||
                (j.reserve !== undefined &&
                    (typeof j.reserve !== 'boolean' || (j.reserve && b.kind !== 'land'))) ||
                j.reservedPersonnel !== buildPersonnel(b, j.reserve)
            )
                return fail('production job');
        }
    }
    for (const p of w.provinces) {
        if (
            !obj(p) ||
            Object.hasOwn(p, 'ic') ||
            !int(p.id) ||
            ids.has(p.id) ||
            !str(p.name) ||
            !str(p.owner, 12) ||
            !str(p.controller, 12) ||
            !terrain.has(p.terrain) ||
            !num(p.x, -180, 180) ||
            !num(p.y, -90, 90) ||
            !Array.isArray(p.neighbors) ||
            !p.neighbors.every((v) => int(v)) ||
            !num(p.vp) ||
            !num(p.infrastructure, 0, 100) ||
            !num(p.port) ||
            !num(p.airbase) ||
            !num(p.fort) ||
            !numericRecord(p.resources) ||
            !num(p.supply, 0, 100) ||
            !int(p.population) ||
            !str(p.coreTag, 12) ||
            (p.terrain === 'sea' && p.population !== 0)
        )
            return fail('province ' + String(p?.id));
        if (p.industry !== undefined && !validSite(p.industry))
            return fail('industrial site ' + p.id);
        ids.add(p.id);
    }
    const adjacency = new Map(w.provinces.map((p) => [p.id, new Set(p.neighbors)]));
    for (const p of w.provinces)
        if (
            adjacency.get(p.id)!.size !== p.neighbors.length ||
            p.neighbors.some((n) => n === p.id || !adjacency.get(n)?.has(p.id))
        )
            return fail('invalid adjacency');
    for (const n of Object.values(w.nations))
        if (
            !ids.has(n.capital) ||
            n.production.some((j) => !ids.has(j.province)) ||
            n.industry!.projects.some((j) => !ids.has(j.province)) ||
            Object.keys(n.industry!.docks).some((id) => !ids.has(Number(id)))
        )
            return fail('invalid capital or build site');
    const sites = new Map(w.provinces.map((p) => [p.id, p]));
    for (const n of Object.values(w.nations)) {
        const used = new Map<string, number>();
        const reserve = (id: number, sector: (typeof SECTORS)[number], count: number) => {
            const p = sites.get(id);
            if (
                !p?.industry ||
                p.controller !== n.tag ||
                p.terrain === 'sea' ||
                (sector === 'shipbuilding' && p.port <= 0)
            )
                return false;
            const key = id + ':' + sector;
            const total = (used.get(key) ?? 0) + count;
            used.set(key, total);
            return total <= p.industry.installed[sector];
        };
        for (const l of n.industry!.lines)
            for (const [id, count] of Object.entries(l.assignments))
                if (!reserve(Number(id), n.industry!.models[l.model].sector, count))
                    return fail('overcommitted industrial establishments');
        for (const j of n.industry!.projects)
            if (
                j.kind === 'retool' &&
                (!j.from ||
                    !j.sector ||
                    j.from === 'shipbuilding' ||
                    j.sector === 'shipbuilding' ||
                    !reserve(j.province, j.from, j.amount))
            )
                return fail('invalid conversion commitment');
    }
    for (const u of w.units) {
        if (
            !obj(u) ||
            !int(u.id, 1) ||
            units.has(u.id) ||
            !str(u.name) ||
            !tags.has(u.tag) ||
            !ids.has(u.province) ||
            !['land', 'air', 'naval', 'hq'].includes(u.kind) ||
            !strings(u.brigades) ||
            !num(u.strength, 0, 100) ||
            (u.reserve !== undefined && typeof u.reserve !== 'boolean') ||
            (u.reinforcementPriority !== undefined &&
                (!int(u.reinforcementPriority) || u.reinforcementPriority > 2)) ||
            !num(u.organization, 0, 100) ||
            !num(u.supply, 0, 100) ||
            !num(u.fuel, 0, 100) ||
            !Array.isArray(u.order) ||
            !u.order.every((id) => ids.has(id)) ||
            !num(u.progress, 0, 1000) ||
            !(u.parent === null || int(u.parent, 1)) ||
            !num(u.experience, 0, 100) ||
            !validCommand(u, ids)
        )
            return fail('formation ' + String(u?.id));
        if (!validFormationGear(u.equipment, w.nations[u.tag], u.brigades))
            return fail('formation equipment ' + u.id);
        units.add(u.id);
    }
    if (!validParents(w.units)) return fail('formation parent');
    if (!validCampaign(w, tags, ids)) return fail('campaign');
    if (!validGovernment(w, tags, ids)) return fail('government');
    if (!validOperations(w, ids)) return fail('operations');
    for (const k of w.wars) {
        const [a, b, ...rest] = k.split(':');
        if (rest.length || a >= b || !tags.has(a) || !tags.has(b)) return fail('war key');
    }
    if (!validPlanState(w, tags, ids)) return fail('operational plan or command authority');
    if (!validTradeState(w, tags, ids)) return fail('trade or convoy state');
    if (new Set(w.wars).size !== w.wars.length) return fail('duplicate war');
    if (w.units.some((u) => u.id >= w.nextUnitId)) return fail('formation counter');
    return w;
}
const dayOf = (w: World) => Math.floor(w.hour / 24);
const provinceRecord = (value: unknown, ids: Set<number>): value is Record<string, unknown> =>
    obj(value) &&
    Object.keys(value).every((key) => String(Number(key)) === key && ids.has(Number(key)));
const tagRecord = (value: unknown, tags: Set<string>): value is Record<string, unknown> =>
    obj(value) && Object.keys(value).every((key) => tags.has(key));
const oneOf = (value: unknown, options: readonly string[]) =>
    typeof value === 'string' && options.includes(value);
const warKeys = (value: unknown, tags: Set<string>) =>
    Array.isArray(value) &&
    value.every((key) => {
        if (!str(key, 32)) return false;
        const [a, b, ...rest] = key.split(':');
        return !rest.length && a < b && tags.has(a) && tags.has(b);
    });

function validCampaign(w: World, tags: Set<string>, ids: Set<number>): boolean {
    const c = (w as World & { campaign?: unknown }).campaign;
    if (
        !obj(c) ||
        c.version !== 1 ||
        !int(c.startedDay) ||
        c.startedDay > dayOf(w) ||
        !obj(c.completed) ||
        !Object.values(c.completed).every((hour) => int(hour) && hour <= w.hour) ||
        !tagRecord(c.alignment, tags) ||
        !Object.values(c.alignment).every((row) => numericRecord(row, 0, 100)) ||
        !tagRecord(c.threat, tags) ||
        !numericRecord(c.threat, 0, 100) ||
        !tagRecord(c.policies, tags) ||
        !Object.values(c.policies).every((policy) =>
            oneOf(policy, ['civilian', 'mobilization', 'industry', 'logistics']),
        ) ||
        !Array.isArray(c.agreements) ||
        !Array.isArray(c.warGoals) ||
        !tagRecord(c.statistics, tags) ||
        !warKeys(c.knownWars, tags) ||
        typeof c.hadWar !== 'boolean' ||
        !Array.isArray(c.opponents) ||
        !c.opponents.every((tag) => str(tag, 12) && tags.has(tag) && tag !== w.player)
    )
        return false;
    const parties = (entry: Record<string, unknown>) =>
        str(entry.from, 12) &&
        tags.has(entry.from) &&
        str(entry.to, 12) &&
        tags.has(entry.to) &&
        entry.from !== entry.to;
    if (
        !c.agreements.every(
            (a) =>
                obj(a) &&
                parties(a) &&
                oneOf(a.kind, ['nonaggression', 'access', 'guarantee', 'lend-lease']) &&
                int(a.since) &&
                a.since <= dayOf(w) &&
                (a.expires === null || (int(a.expires) && a.expires > a.since)) &&
                num(a.delivered),
        )
    )
        return false;
    if (
        !c.warGoals.every(
            (g) =>
                obj(g) &&
                parties(g) &&
                oneOf(g.kind, ['capital', 'liberation']) &&
                int(g.province) &&
                ids.has(g.province) &&
                typeof g.achieved === 'boolean',
        )
    )
        return false;
    const stats = [
        'strengthLost',
        'unitsLost',
        'landLost',
        'landGained',
        'industrialCapacityLost',
        'victoryPointsLost',
        'navalUnitsLost',
        'airUnitsLost',
        'aidReceived',
        'aidSent',
    ];
    if (
        !Object.values(c.statistics).every((row) => obj(row) && stats.every((key) => num(row[key])))
    )
        return false;
    const o = c.observation;
    if (
        !obj(o) ||
        !obj(o.units) ||
        !Object.entries(o.units).every(
            ([id, u]) =>
                int(Number(id), 1) &&
                Number(id) < w.nextUnitId &&
                obj(u) &&
                str(u.tag, 12) &&
                tags.has(u.tag) &&
                oneOf(u.kind, ['land', 'air', 'naval', 'hq']) &&
                num(u.strength, 0, 100),
        ) ||
        !provinceRecord(o.provinces, ids) ||
        !Object.values(o.provinces).every(
            (p) => obj(p) && str(p.controller, 12) && num(p.ic) && num(p.vp),
        )
    )
        return false;
    if (!(
        c.end === null ||
        (obj(c.end) &&
            int(c.end.hour) &&
            c.end.hour === w.hour &&
            oneOf(c.end.reason, ['defeat', 'victory', 'time-limit']) &&
            (c.end.winner === null || str(c.end.winner)))
    ))
        return false;

    // Creation runs strategy alone; ordinary daily ticks run all subsystems,
    // including research when goals are paused or no programs can be funded.
    const day = dayOf(w);
    const initial = day === c.startedDay;
    const expected = initial ? -1 : day;
    const government = (w as World & { government?: unknown }).government;
    const strategy = (w as World & { strategy?: unknown }).strategy;
    return (
        c.lastDay === expected &&
        c.lastStatsHour === day * 24 &&
        obj(government) &&
        government.lastDay === (initial ? day - 1 : day) &&
        obj(strategy) &&
        strategy.lastDay === day &&
        (initial ? strategy.lastTradeDay === undefined : strategy.lastTradeDay === day) &&
        Object.values(w.nations).every(
            (n) =>
                n.industry!.lastDay === expected &&
                n.manpower!.lastDay === expected &&
                n.researchSystem!.lastDay === expected,
        )
    );
}

function validGovernment(w: World, tags: Set<string>, ids: Set<number>): boolean {
    const g = (w as World & { government?: unknown }).government;
    if (
        !obj(g) ||
        g.version !== 1 ||
        !tagRecord(g.nations, tags) ||
        !provinceRecord(g.occupations, ids)
    )
        return false;
    const partyId = (id: unknown) => PARTIES.some((p) => p.id === id);
    for (const tag of tags) {
        const n = g.nations[tag];
        if (
            !obj(n) ||
            !oneOf(n.regime, ['parliamentary', 'single-party', 'executive']) ||
            !partyId(n.rulingParty) ||
            !obj(n.parties) ||
            !obj(n.ministers) ||
            !num(n.politicalCapital, 0, 100) ||
            !(n.nextElectionDay === null || int(n.nextElectionDay)) ||
            !str(n.occupationPolicy) ||
            !Object.hasOwn(OCCUPATION_POLICIES, n.occupationPolicy)
        )
            return false;
        const parties = n.parties,
            ministers = n.ministers;
        if (
            !PARTIES.every(({ id }) => {
                const p = parties[id];
                return obj(p) && num(p.popularity, 0, 100) && num(p.organization, 0, 100);
            })
        )
            return false;
        if (
            !MINISTER_ROLES.every(
                (role) =>
                    ministers[role] === null ||
                    MINISTERS.some((m) => m.role === role && m.id === ministers[role]),
            )
        )
            return false;
        const e = n.lastElection;
        if (e !== null) {
            if (!obj(e) || !int(e.day) || e.day > dayOf(w) || !partyId(e.winner) || !obj(e.votes))
                return false;
            const votes = e.votes;
            if (!PARTIES.every(({ id }) => num(votes[id], 0, 100))) return false;
        }
    }
    return Object.values(g.occupations).every(
        (o) =>
            obj(o) &&
            str(o.owner, 12) &&
            str(o.controller, 12) &&
            tags.has(o.controller) &&
            num(o.resistance, 0, 90),
    );
}

function validOperations(w: World, ids: Set<number>): boolean {
    const o = (w as World & { operations?: unknown }).operations;
    return (
        obj(o) &&
        !Object.hasOwn(o, 'active') &&
        provinceRecord(o.airControl, ids) &&
        numericRecord(o.airControl) &&
        provinceRecord(o.navalControl, ids) &&
        numericRecord(o.navalControl)
    );
}

function validParents(units: Unit[]): boolean {
    const byId = new Map(units.map((u) => [u.id, u]));
    const checked = new Set<number>();
    for (const u of units) {
        const path = new Set<number>();
        let current = u;
        while (!checked.has(current.id)) {
            if (path.has(current.id)) return false;
            path.add(current.id);
            if (current.parent === null) break;
            const parent = byId.get(current.parent);
            if (!parent || parent.kind !== 'hq' || parent.tag !== current.tag) return false;
            current = parent;
        }
        for (const id of path) checked.add(id);
    }
    return true;
}

/** Completed/blocked plans may keep historical IDs, but live authority must resolve. */
function validPlanState(w: World, tags: Set<string>, ids: Set<number>): boolean {
    const state = w.plans;
    const plans = new Map<number, NonNullable<World['plans']>['plans'][number]>();
    const assigned = new Set<number>();
    const byId = new Map(w.units.map((u) => [u.id, u]));
    if (state !== undefined) {
        if (!obj(state) || !int(state.nextPlanId, 1) || !Array.isArray(state.plans)) return false;
        for (const p of state.plans) {
            if (
                !obj(p) ||
                !int(p.id, 1) ||
                p.id >= state.nextPlanId ||
                plans.has(p.id) ||
                !tags.has(p.tag) ||
                !str(p.name) ||
                !p.name.trim() ||
                !str(p.reason) ||
                !int(p.ownerId, 1) ||
                p.ownerId >= w.nextUnitId ||
                ![
                    'draft',
                    'preparing',
                    'ready',
                    'executing',
                    'paused',
                    'complete',
                    'blocked',
                ].includes(p.status) ||
                !['attack', 'defend'].includes(p.stance) ||
                !(
                    (int(p.color) && p.color <= 0xffffff) ||
                    (typeof p.color === 'string' && /^#[0-9a-f]{6}$/i.test(p.color))
                ) ||
                !Array.isArray(p.unitIds) ||
                !p.unitIds.every((id) => int(id, 1) && id < w.nextUnitId) ||
                new Set(p.unitIds).size !== p.unitIds.length ||
                !Array.isArray(p.front) ||
                !p.front.length ||
                !p.front.every((id) => ids.has(id)) ||
                new Set(p.front).size !== p.front.length ||
                !Array.isArray(p.objectives) ||
                !p.objectives.every((id) => ids.has(id)) ||
                new Set(p.objectives).size !== p.objectives.length
            )
                return false;
            if (p.status !== 'complete') {
                for (const id of p.unitIds) {
                    if (assigned.has(id)) return false;
                    assigned.add(id);
                }
                if (
                    p.status !== 'blocked' &&
                    (!w.units.some(
                        (u) =>
                            u.id === p.ownerId &&
                            u.tag === p.tag &&
                            u.kind === 'hq' &&
                            u.strength > 0,
                    ) ||
                        p.unitIds.some(
                            (id) =>
                                !w.units.some(
                                    (u) =>
                                        u.id === id &&
                                        u.tag === p.tag &&
                                        belongsToGroup(w, u, p.ownerId, byId),
                                ),
                        ))
                )
                    return false;
            }
            plans.set(p.id, p);
        }
    }
    for (const u of w.units) {
        const authority = u.command?.authority;
        if (authority?.kind !== 'plan') continue;
        const p = plans.get(authority.planId);
        if (!p || !validPlanAuthority(w, u, p)) return false;
    }
    return true;
}
function validCommand(u: Unit, ids: Set<number>): boolean {
    const c = u.command;
    if (c === undefined) return u.order.length === 0;
    if (!obj(c) || !obj(c.authority) || !obj(c.task)) return false;
    if (
        !['manual', 'ai', 'plan'].includes(c.authority.kind) ||
        (c.authority.kind === 'plan' && !int(c.authority.planId, 1))
    )
        return false;
    if (c.task.kind === 'move')
        return u.order.length > 0 && typeof c.task.friendlyOnly === 'boolean';
    if (c.task.kind === 'hold')
        return (
            !u.order.length && ['manual', 'complete', 'invalid', 'retreat'].includes(c.task.reason)
        );
    if (c.task.kind !== 'mission' || !obj(c.task.operation)) return false;
    const o = c.task.operation;
    return (
        !u.order.length &&
        o.unitId === u.id &&
        ids.has(o.target) &&
        MISSIONS.some((m) => m.id === o.mission) &&
        num(o.remaining) &&
        (o.origin === undefined || ids.has(o.origin)) &&
        (o.route === undefined || (Array.isArray(o.route) && o.route.every((id) => ids.has(id)))) &&
        (o.carrier === undefined || int(o.carrier, 1))
    );
}
export function checkMap(w: World, data: MapData) {
    const actual = mapIdentity(data);
    if (mapIdentity(w) !== actual)
        throw new Error('Save belongs to a different map version. Load the matching map.');
}
function validGear(x: unknown, models: object): boolean {
    return obj(x) && Object.entries(x).every(([k, v]) => Object.hasOwn(models, k) && int(v));
}
function validFormationGear(x: unknown, n: Nation, brigades: string[]): boolean {
    if (!obj(x) || !validGear(x, n.industry!.models)) return false;
    const max = equipmentRequirements(brigades),
        held: Record<string, number> = {};
    for (const [id, q] of Object.entries(x)) {
        const family = n.industry!.models[id].family;
        held[family] = (held[family] ?? 0) + (q as number);
        if (held[family] > (max[family] ?? 0)) return false;
    }
    return true;
}
function validSectors(x: unknown): boolean {
    return obj(x) && SECTORS.every((k) => num(x[k]));
}
function validSite(x: unknown): boolean {
    if (
        !obj(x) ||
        !obj(x.installed) ||
        !validSectors(x.installed) ||
        !Object.values(x.installed).every((v) => int(v)) ||
        !obj(x.deposits)
    )
        return false;
    const deposits = x.deposits;
    return (
        MATERIALS.every((k) => {
            const d = deposits[k];
            return (
                obj(d) &&
                num(d.potential) &&
                num(d.developed, 0, d.potential) &&
                num(d.quality, 0, 1)
            );
        }) &&
        [
            'hydroPotential',
            'hydro',
            'power',
            'refinery',
            'syntheticFuel',
            'syntheticRubber',
            'storage',
        ].every((k) => num(x[k])) &&
        num(x.hydro, 0, x.hydroPotential as number) &&
        num(x.damage, 0, 1)
    );
}
function validIndustry(n: Nation): boolean {
    const x = n.industry;
    if (
        !x ||
        !obj(x) ||
        !MATERIALS.every((k) => num(n.resources[k])) ||
        !validSectors(x.installed) ||
        !validSectors(x.effective) ||
        !validSectors(x.used) ||
        !obj(x.flows) ||
        !obj(x.models) ||
        !Object.values(x.models).every(obj) ||
        !Object.keys(EQUIPMENT_CATALOG).every((id) => Object.hasOwn(x.models, id)) ||
        !RESERVE_POLICIES.includes(x.reservePolicy) ||
        !obj(x.grossDemand) ||
        Object.hasOwn(x, 'reserve') ||
        Object.hasOwn(x, 'automation') ||
        !obj(x.scarcity) ||
        !int(x.nextId, 1) ||
        !INDUSTRIAL_MANAGEMENT.includes(x.management) ||
        !obj(x.tradePolicy) ||
        !INDUSTRIAL_MANAGEMENT.includes(x.tradePolicy.management) ||
        !num(x.tradePolicy.dailyBudget, 0, 10000) ||
        !num(x.tradePolicy.minReliability, 0, 1)
    )
        return false;
    if (
        !int(x.lastDay, -1) ||
        !validSectors(x.freeWork) ||
        !obj(x.siteWork) ||
        !Object.values(x.siteWork).every(validSectors) ||
        (x.gearAllocation !== undefined &&
            (!obj(x.gearAllocation) ||
                !Object.entries(x.gearAllocation).every(
                    ([family, offsets]) =>
                        Object.values(x.models).some((m) => m.family === family) &&
                        obj(offsets) &&
                        Object.entries(offsets).every(
                            ([id, offset]) =>
                                /^[uj]:[0-9]+$/.test(id) && int(offset) && offset <= 6,
                        ),
                ))) ||
        !obj(x.lineWork) ||
        !Object.values(x.lineWork).every(
            (v) =>
                obj(v) &&
                num(v.effective) &&
                num(v.used, 0, (v.effective as number) + 1e-6) &&
                numericRecord(v.docks),
        ) ||
        !int(x.civilianCommitted) ||
        !num(x.civilianWork) ||
        !obj(x.docks) ||
        !Object.entries(x.docks).every(
            ([k, d]) =>
                int(Number(k)) &&
                obj(d) &&
                num(d.effective) &&
                num(d.used, 0, d.effective + 1e-6) &&
                num(d.committed, 0, d.effective + 1e-6) &&
                num(d.lineUsed, 0, Math.min(d.used, d.committed) + 1e-6),
        )
    )
        return false;
    if (
        !SECTORS.every((k) => x.used[k] <= x.effective[k] + 1e-6) ||
        !MATERIALS.every((k) => num(x.scarcity[k], 0, 1))
    )
        return false;
    if (
        ![x.storage, x.workforce, x.skilled, x.civilianDemand, x.civilianFulfilled].every((v) =>
            num(v),
        ) ||
        Object.keys(x.grossDemand).length !== STOCKS.length ||
        !STOCKS.every((k) => num(x.grossDemand[k]))
    )
        return false;
    for (const key of INPUTS) {
        const f = x.flows[key];
        if (
            !obj(f) ||
            ![
                'opening',
                'extraction',
                'imports',
                'exports',
                'produced',
                'used',
                'demand',
                'overflow',
                'closing',
            ].every((k) => num(f[k])) ||
            !numericRecord(f.byUse)
        )
            return false;
        // Closing is a snapshot, not the live stock after hourly actions.
        const sources = f.opening + f.extraction + f.imports + f.produced;
        const sinks = f.exports + f.used + f.overflow + f.closing;
        const tolerance = 1e-6 + Number.EPSILON * 32 * Math.max(sources, sinks);
        if (
            Math.abs(sources - sinks) > tolerance ||
            Math.abs(Object.values(f.byUse).reduce((sum, amount) => sum + amount, 0) - f.used) >
                tolerance ||
            f.used > f.demand + tolerance
        )
            return false;
    }
    for (const [id, m] of Object.entries(x.models)) {
        const base = EQUIPMENT_CATALOG[id];
        if (
            base &&
            (m.work !== base.work ||
                m.family !== base.family ||
                m.sector !== base.sector ||
                JSON.stringify(m.recipe) !== JSON.stringify(base.recipe) ||
                JSON.stringify(m.stats) !== JSON.stringify(base.stats))
        )
            return false;
        if (
            !Object.values(EQUIPMENT_CATALOG).some(
                (b) => b.family === m.family && b.sector === m.sector,
            )
        )
            return false;
        if (
            !obj(m) ||
            id !== m.id ||
            !str(m.name) ||
            !str(m.family) ||
            !str(m.provenance) ||
            !SECTORS.includes(m.sector) ||
            !num(m.work, 0.000001) ||
            !obj(m.recipe) ||
            !Object.entries(m.recipe).every(([k, v]) => INPUTS.some((i) => i === k) && num(v)) ||
            !obj(m.stats) ||
            !['attack', 'defense', 'speed', 'reliability', 'range'].every((k) =>
                num((m.stats as unknown as Record<string, unknown>)[k], 0, 100),
            ) ||
            (m.requires !== undefined && !numericRecord(m.requires))
        )
            return false;
    }
    if (![x.inventory, x.damaged, x.losses, x.recovered].every((v) => validGear(v, x.models)))
        return false;
    if (
        !Array.isArray(x.lines) ||
        !Array.isArray(x.projects) ||
        x.lines.length > 10000 ||
        x.projects.length > 10000
    )
        return false;
    const ids = new Set<number>();
    for (const l of x.lines) {
        if (
            !obj(l) ||
            !int(l.id, 1) ||
            l.id >= x.nextId ||
            ids.has(l.id) ||
            !Object.hasOwn(x.models, l.model) ||
            !obj(l.assignments) ||
            !Object.entries(l.assignments).every(
                ([id, count]) => int(Number(id)) && int(count, 1),
            ) ||
            !num(l.efficiency, 0, 1) ||
            !num(l.experience, 0, 1) ||
            !num(l.retool) ||
            !num(l.carry, 0, 1) ||
            !int(l.produced) ||
            !int(l.output) ||
            ['capacity', 'priority', 'goal', 'target', 'stockTarget'].some((key) =>
                Object.hasOwn(l, key),
            ) ||
            typeof l.paused !== 'boolean' ||
            typeof l.locked !== 'boolean' ||
            !str(l.bottleneck)
        )
            return false;
        ids.add(l.id);
    }
    for (const p of x.projects) {
        if (
            !obj(p) ||
            !int(p.id, 1) ||
            p.id >= x.nextId ||
            ids.has(p.id) ||
            !int(p.province) ||
            ![
                'expand',
                'retool',
                'extract',
                'hydro',
                'power',
                'refinery',
                'syntheticFuel',
                'syntheticRubber',
                'storage',
                'repair',
            ].includes(p.kind) ||
            !num(p.amount, 0.000001, 100) ||
            !num(p.work, 0.000001) ||
            Math.abs(p.work - industrialProjectWork(p)) > 1e-9 ||
            !num(p.progress, 0, p.work) ||
            ((p.kind === 'expand' || p.kind === 'retool') &&
                (!p.sector || !SECTORS.includes(p.sector) || !int(p.amount, 1))) ||
            (p.kind === 'retool' &&
                (!p.from ||
                    !SECTORS.includes(p.from) ||
                    p.from === p.sector ||
                    p.from === 'shipbuilding' ||
                    p.sector === 'shipbuilding')) ||
            (p.kind === 'extract' && (!p.material || !MATERIALS.includes(p.material)))
        )
            return false;
        ids.add(p.id);
    }
    if (
        !Array.isArray(x.maintenance) ||
        !x.maintenance.every(
            (j) =>
                obj(j) &&
                int(j.id, 1) &&
                j.id < x.nextId &&
                !ids.has(j.id) &&
                Object.hasOwn(x.models, j.model) &&
                ['recycle', 'refit'].includes(j.kind) &&
                int(j.amount, 1) &&
                num(j.progress) &&
                (j.kind === 'recycle' || int(j.unit, 1)) &&
                (ids.add(j.id), true),
        )
    )
        return false;
    return n.production.every(
        (j) =>
            obj(j) &&
            (j.equipment === undefined ||
                validFormationGear(
                    j.equipment,
                    n,
                    BUILD_ITEMS.find((b) => b.id === j.item)?.brigades ?? [],
                )) &&
            (j.hullProvince === undefined || j.hullProvince === j.province) &&
            (j.hullModels === undefined ||
                (obj(j.hullModels) &&
                    Object.entries(j.hullModels).every(
                        ([f, m]) =>
                            str(m) &&
                            x.models[m]?.family === f &&
                            x.models[m]?.sector === 'shipbuilding',
                    ))) &&
            (j.hullProgress === undefined ||
                (obj(j.hullProgress) &&
                    Object.entries(j.hullProgress).every(
                        ([f, v]) =>
                            !!j.hullModels?.[f] && num(v, 0, x.models[j.hullModels[f]]?.work),
                    ))),
    );
}

function validTradeState(w: World, tags: Set<string>, ids: Set<number>): boolean {
    const x = (w as World & { strategy?: unknown }).strategy;
    if (
        !obj(x) ||
        !Array.isArray(x.trades) ||
        !Array.isArray(x.convoys) ||
        !numericRecord(x.diplomaticPoints) ||
        !obj(x.mobilized) ||
        !Object.values(x.mobilized).every((v) => typeof v === 'boolean') ||
        !obj(x.weather) ||
        !Object.values(x.weather).every((v) => oneOf(v, ['clear', 'rain', 'snow', 'storm'])) ||
        !Array.isArray(x.intelligence) ||
        !obj(x.leaders) ||
        !int(x.lastDay, -1)
    )
        return false;
    if (
        !tagRecord(x.diplomaticPoints, tags) ||
        !tagRecord(x.mobilized, tags) ||
        ![...tags].every(
            (tag) =>
                Object.hasOwn(x.diplomaticPoints as object, tag) &&
                Object.hasOwn(x.mobilized as object, tag),
        ) ||
        !provinceRecord(x.weather, ids) ||
        !x.intelligence.every(
            (m) =>
                obj(m) &&
                str(m.tag, 12) &&
                tags.has(m.tag) &&
                str(m.target, 12) &&
                tags.has(m.target) &&
                oneOf(m.mission, ['counterintelligence', 'military', 'disrupt', 'support']) &&
                num(m.priority, 0, 100),
        ) ||
        !Object.entries(x.leaders).every(
            ([id, l]) =>
                int(Number(id), 1) &&
                Number(id) < w.nextUnitId &&
                obj(l) &&
                str(l.name) &&
                num(l.skill) &&
                strings(l.traits),
        )
    )
        return false;
    const shipments = x.equipmentShipments;
    if (
        shipments !== undefined &&
        (!obj(shipments) ||
            !int(shipments.day) ||
            shipments.day > dayOf(w) ||
            !provinceRecord(shipments.ports, ids) ||
            !numericRecord(shipments.ports) ||
            !tagRecord(shipments.hulls, tags) ||
            !numericRecord(shipments.hulls))
    )
        return false;
    const fleet = (d: Record<string, unknown>) =>
        (d.fleet === undefined || int(d.fleet)) &&
        (d.hullLossCarry === undefined || num(d.hullLossCarry, 0, 1)) &&
        (d.hullsLost === undefined || int(d.hullsLost));
    const route = (r: unknown) => Array.isArray(r) && r.every((i) => int(i) && ids.has(i));
    const initialized = x.convoyFleetInitialized;
    if (!obj(initialized) || ![...tags].every((tag) => initialized[tag] === true)) return false;
    return (
        x.trades.every(
            (t) =>
                obj(t) &&
                str(t.from) &&
                str(t.to) &&
                tags.has(t.from) &&
                tags.has(t.to) &&
                t.from !== t.to &&
                [...MATERIALS, 'fuel', 'supplies'].some((k) => k === t.resource) &&
                num(t.amount, 0.000001) &&
                num(t.price, 0.000001) &&
                fleet(t) &&
                (t.route === undefined || route(t.route)) &&
                (t.mode === undefined || t.mode === 'land' || t.mode === 'sea') &&
                (t.reason === undefined || str(t.reason)) &&
                ['shipped', 'delivered', 'lost', 'paid', 'failedDays'].every(
                    (k) => t[k] === undefined || num(t[k]),
                ),
        ) &&
        x.convoys.every(
            (c) =>
                obj(c) &&
                str(c.tag) &&
                tags.has(c.tag) &&
                int(c.origin) &&
                ids.has(c.origin) &&
                int(c.dest) &&
                ids.has(c.dest) &&
                c.origin !== c.dest &&
                route(c.route) &&
                num(c.delivered) &&
                (c.shipped === undefined || num(c.shipped, c.delivered)) &&
                fleet(c),
        )
    );
}
