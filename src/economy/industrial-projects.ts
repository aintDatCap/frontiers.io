import { MATERIALS, SECTORS, type IndustryProject, type Sector } from './industry-types';
import { allocateConversionWork, allocateWork, createSite, industry } from './industrial-core';
import { freeEstablishmentsAt, industrialServiceSectors } from './industry-establishments';
import { note, type Nation, type Province, type World } from '../types';
const total = (p: Province) => SECTORS.reduce((s, k) => s + (p.industry?.installed[k] ?? 0), 0);
const tech = (n: Nation, id: string) => Math.min(20, Math.max(0, n.tech[id] ?? 0));
export type IndustryProjectRequest = Omit<IndustryProject, 'id' | 'progress' | 'work'>;
const PROJECT_KINDS: IndustryProject['kind'][] = [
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
];
const compatible = (from: Sector, to: Sector): boolean =>
    from !== to && from !== 'shipbuilding' && to !== 'shipbuilding';
const projectCost: Record<IndustryProject['kind'], number> = {
    expand: 65,
    retool: 30,
    extract: 30,
    hydro: 50,
    power: 25,
    refinery: 35,
    syntheticFuel: 65,
    syntheticRubber: 65,
    storage: 2,
    repair: 20,
};
export function industrialProjectWork(request: IndustryProjectRequest): number {
    return (
        request.amount *
        projectCost[request.kind] *
        (request.kind === 'retool' && (request.from === 'aircraft' || request.sector === 'aircraft')
            ? 1.5
            : 1)
    );
}
export function queueIndustryProject(
    w: World,
    tag: string,
    request: IndustryProjectRequest,
): boolean {
    const n = w.nations[tag],
        p = w.provinces.find((p) => p.id === request.province);
    if (
        !n ||
        !n.industry ||
        !p ||
        p.terrain === 'sea' ||
        p.controller !== tag ||
        p.owner !== tag ||
        !PROJECT_KINDS.includes(request.kind) ||
        !Number.isFinite(request.amount) ||
        request.amount <= 0 ||
        request.amount > 100
    )
        return false;
    const s = industry(n),
        site = p.industry ?? createSite(p, p.id === n.capital);
    const same = s.projects.filter((j) => j.province === p.id);
    const { kind, amount, sector, from, material } = request;
    if (s.projects.length >= 128) return false;
    if (kind === 'expand' || kind === 'retool') {
        if (!Number.isSafeInteger(amount)) return false;
        if (!sector || !SECTORS.includes(sector) || (sector === 'shipbuilding' && p.port <= 0))
            return false;
        if (kind === 'retool') {
            if (!from || !SECTORS.includes(from) || !compatible(from, sector)) return false;
            if (amount > freeEstablishmentsAt(n, p, from)) return false;
        }
    }
    if (kind === 'extract') {
        if (!material || !MATERIALS.includes(material)) return false;
        const d = site.deposits[material],
            pending = same
                .filter((j) => j.kind === 'extract' && j.material === material)
                .reduce((a, j) => a + j.amount, 0);
        if (d.developed + pending + amount > d.potential + 1e-9) return false;
    }
    if (
        kind === 'hydro' &&
        site.hydro +
            amount +
            same.filter((j) => j.kind === 'hydro').reduce((a, j) => a + j.amount, 0) >
            site.hydroPotential + 1e-9
    )
        return false;
    if (kind === 'syntheticFuel' && tech(n, 'synthetic_fuel') === 0) return false;
    if (kind === 'syntheticRubber' && tech(n, 'synthetic_rubber') === 0) return false;
    if (
        kind === 'repair' &&
        (site.damage <= 0 ||
            amount > total(p) * site.damage + 1e-9 ||
            same.some((j) => j.kind === 'repair'))
    )
        return false;
    p.industry = site;
    s.projects.push({
        kind,
        province: p.id,
        amount,
        ...(sector ? { sector } : {}),
        ...(from ? { from } : {}),
        ...(material ? { material } : {}),
        id: s.nextId++,
        progress: 0,
        work: industrialProjectWork(request),
    });
    return true;
}
export function cancelIndustryProject(w: World, tag: string, id: number): boolean {
    const n = w.nations[tag];
    if (!n?.industry) return false;
    const s = industry(n),
        i = s.projects.findIndex((j) => j.id === id);
    if (i < 0) return false;
    s.projects.splice(i, 1); // Spent work and materials are sunk.
    return true;
}
function completeProject(p: Province, j: IndustryProject): boolean {
    const s = p.industry;
    if (!s) return false;
    switch (j.kind) {
        case 'expand':
            if (!j.sector || (j.sector === 'shipbuilding' && p.port <= 0)) return false;
            s.installed[j.sector] += j.amount;
            break;
        case 'retool':
            if (
                !j.sector ||
                !j.from ||
                !compatible(j.from, j.sector) ||
                s.installed[j.from] + 1e-9 < j.amount
            )
                return false;
            s.installed[j.from] = Math.max(0, s.installed[j.from] - j.amount);
            s.installed[j.sector] += j.amount;
            break;
        case 'extract':
            if (
                !j.material ||
                s.deposits[j.material].developed + j.amount >
                    s.deposits[j.material].potential + 1e-9
            )
                return false;
            s.deposits[j.material].developed = Math.min(
                s.deposits[j.material].potential,
                s.deposits[j.material].developed + j.amount,
            );
            break;
        case 'hydro':
            if (s.hydro + j.amount > s.hydroPotential + 1e-9) return false;
            s.hydro = Math.min(s.hydroPotential, s.hydro + j.amount);
            break;
        case 'repair':
            s.damage = Math.max(0, s.damage - j.amount / Math.max(1, total(p)));
            break;
        case 'power':
        case 'refinery':
        case 'syntheticFuel':
        case 'syntheticRubber':
        case 'storage':
            s[j.kind] += j.amount;
            break;
    }
    return true;
}
export function runIndustryProjects(
    w: World,
    n: Nation,
    provinces: ReadonlyMap<number, Province>,
): void {
    const state = industry(n);
    const services = industrialServiceSectors(n);
    // Construction and routine physical services share unassigned work.
    // Keep a bounded portion for repair/prototype demand that settles later.
    const constructionWork = { ...state.freeWork };
    for (const sector of services) constructionWork[sector] *= 0.5;
    state.projects = state.projects.filter((j) => {
        const p = provinces.get(j.province);
        if (!p || !p.industry || p.controller !== n.tag || p.owner !== n.tag) return true;
        if (j.kind === 'repair' && p.industry.damage <= 0) return false;
        const requested = Math.min(
            j.work - j.progress,
            j.amount *
                (j.kind === 'storage' ? 0.1 : 1.2) *
                (1 + Math.min(0.2, 0.02 * tech(n, 'construction'))),
        );
        const recipe = { metal: 0.55, coal: 0.12, energy: 0.5, money: 0.65 };
        let work = 0;
        if (j.kind === 'retool') work = allocateConversionWork(n, j, requested, recipe);
        else {
            for (const sector of SECTORS) {
                if (sector === 'shipbuilding' || work >= requested) continue;
                const done = allocateWork(
                    n,
                    sector,
                    Math.min(requested - work, constructionWork[sector]),
                    recipe,
                    'industrial project ' + j.id,
                );
                constructionWork[sector] -= done;
                work += done;
            }
        }
        j.progress = Math.min(j.work, j.progress + work);
        if (j.progress + 1e-9 < j.work) return true;
        if (!completeProject(p, j)) return true;
        note(w, n.tag + ': completed ' + j.kind + ' at ' + p.name);
        return false;
    });
}
