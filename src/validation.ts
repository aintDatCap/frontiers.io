import {
    MATERIALS,
    SECTORS,
    STOCKS,
    RESERVE_POLICIES,
    INDUSTRIAL_MANAGEMENT,
    PRODUCTION_PRIORITIES,
} from './industry-types';
import { INPUTS } from './industrial-core';
import { validateResearch } from './research-system';
import { EQUIPMENT_CATALOG, equipmentRequirements } from './equipment';
import { BUILD_ITEMS, buildPersonnel } from './economy';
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
            !num(n.reinforcementBudget, 0, 100) ||
            !numericRecord(n.leadershipBudget, 0, 100) ||
            !leadershipKeys.every((k) => Object.hasOwn(n.leadershipBudget, k)) ||
            typeof n.ai !== 'boolean' ||
            !Array.isArray(n.production)
        )
            return fail('nation ' + tag);
        if (!int(n.resources.manpower) || !validManpower(n.manpower))
            return fail('manpower ' + tag);
        if (
            new Set(n.production.map((j) => j.id)).size !== n.production.length ||
            !validIndustry(n) ||
            !n.researchSystem ||
            !validateResearch(n)
        )
            return fail('industry ' + tag);
        for (const j of n.production)
            if (
                !obj(j) ||
                !int(j.id) ||
                (j.priority !== undefined && ![25, 50, 75].includes(j.priority)) ||
                !str(j.item) ||
                !num(j.progress) ||
                !num(j.cost, 0.00001) ||
                !num(j.days, 0.00001) ||
                !int(j.province) ||
                (j.deploymentHQ !== undefined &&
                    (!int(j.deploymentHQ, 1) ||
                        j.deploymentHQ >= w.nextUnitId ||
                        !['land', 'hq'].includes(
                            BUILD_ITEMS.find((b) => b.id === j.item)?.kind ?? '',
                        ))) ||
                (j.reserve !== undefined &&
                    (typeof j.reserve !== 'boolean' ||
                        (j.reserve &&
                            BUILD_ITEMS.find((b) => b.id === j.item)?.kind !== 'land'))) ||
                (j.reservedPersonnel !== undefined &&
                    (!int(j.reservedPersonnel) ||
                        j.reservedPersonnel !==
                            (BUILD_ITEMS.find((b) => b.id === j.item)
                                ? buildPersonnel(
                                      BUILD_ITEMS.find((b) => b.id === j.item)!,
                                      j.reserve,
                                  )
                                : 0)))
            )
                return fail('production job');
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
    for (const p of w.provinces)
        if (p.neighbors.some((n) => !ids.has(n) || n === p.id)) return fail('invalid adjacency');
    for (const n of Object.values(w.nations))
        if (
            !ids.has(n.capital) ||
            n.production.some((j) => !ids.has(j.province)) ||
            n.industry!.projects.some((j) => !ids.has(j.province)) ||
            Object.keys(n.industry!.docks).some((id) => !ids.has(Number(id)))
        )
            return fail('invalid capital or build site');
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
            !num(u.experience, 0, 100)
        )
            return fail('formation ' + String(u?.id));
        if (!validFormationGear(u.equipment, w.nations[u.tag], u.brigades))
            return fail('formation equipment ' + u.id);
        units.add(u.id);
    }
    for (const k of w.wars) {
        const [a, b, ...rest] = k.split(':');
        if (rest.length || a >= b || !tags.has(a) || !tags.has(b)) return fail('war key');
    }
    if (!validTradeState(w, tags, ids)) return fail('trade or convoy state');
    if (new Set(w.wars).size !== w.wars.length) return fail('duplicate war');
    if (w.units.some((u) => u.id >= w.nextUnitId)) return fail('formation counter');
    return w;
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
    if (!obj(x) || !validSectors(x.installed) || !obj(x.deposits)) return false;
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
        !Object.keys(EQUIPMENT_CATALOG).every((id) => Object.hasOwn(x.models, id)) ||
        !RESERVE_POLICIES.includes(x.reservePolicy) ||
        !obj(x.grossDemand) ||
        Object.hasOwn(x, 'reserve') ||
        Object.hasOwn(x, 'automation') ||
        !obj(x.scarcity) ||
        !int(x.nextId, 1) ||
        !INDUSTRIAL_MANAGEMENT.includes(x.management) ||
        (x.productionPriority !== undefined &&
            !PRODUCTION_PRIORITIES.includes(x.productionPriority)) ||
        !obj(x.tradePolicy) ||
        !INDUSTRIAL_MANAGEMENT.includes(x.tradePolicy.management) ||
        !num(x.tradePolicy.dailyBudget, 0, 10000) ||
        !num(x.tradePolicy.minReliability, 0, 1)
    )
        return false;
    if (
        !int(x.lastDay, -1) ||
        !obj(x.civilianPolicy) ||
        !['supply', 'investment', 'training'].every((k) =>
            num(x.civilianPolicy[k as keyof typeof x.civilianPolicy], 0, 1),
        ) ||
        !obj(x.docks) ||
        !Object.entries(x.docks).every(
            ([k, d]) =>
                int(Number(k)) && obj(d) && num(d.effective) && num(d.used, 0, d.effective + 1e-6),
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
            !num(l.capacity) ||
            !num(l.priority, 0, 100) ||
            !num(l.efficiency, 0, 1) ||
            !num(l.experience, 0, 1) ||
            !num(l.retool) ||
            !num(l.carry, 0, 1) ||
            !int(l.produced) ||
            !int(l.output) ||
            !['meet-demand', 'build-reserves', 'continuous', 'fixed-order'].includes(l.goal) ||
            (l.goal === 'fixed-order') !== (l.target !== null) ||
            (l.target !== null && !int(l.target)) ||
            Object.hasOwn(l, 'stockTarget') ||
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
            !num(p.amount, 0.000001) ||
            !num(p.work, 0.000001) ||
            !num(p.progress, 0, p.work) ||
            ((p.kind === 'expand' || p.kind === 'retool') &&
                (!p.sector || !SECTORS.includes(p.sector))) ||
            (p.kind === 'retool' &&
                (!p.from || !SECTORS.includes(p.from) || p.from === p.sector)) ||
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
        !Object.values(x.weather).every((v) =>
            ['clear', 'rain', 'snow', 'storm'].includes(String(v)),
        ) ||
        !Array.isArray(x.intelligence) ||
        !obj(x.leaders) ||
        !int(x.lastDay, -1)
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
                fleet(c),
        )
    );
}
