import {
    SECTORS,
    type IndustryState,
    type ProductionLine,
    type Sector,
    type Sectors,
} from './industry-types';
import type { Nation, Province, World } from './types';
import { phaseRequirements, researchCatalog, researchGoalPath } from './research-system';

/** One establishment represents one unit of nominal daily work before modifiers. */
export const ESTABLISHMENT_WORK = 1;

/** Apportion the national rounded total, not each province independently. */
export function normalizeEstablishments(w: World, fresh: ReadonlySet<string>): void {
    const groups = new Map<string, { p: Province; sector: Sector; raw: number; count: number }[]>();
    for (const p of w.provinces) {
        if (!p.industry || !fresh.has(p.controller)) continue;
        const cells = groups.get(p.controller) ?? [];
        groups.set(p.controller, cells);
        for (const sector of SECTORS) {
            const raw = p.industry.installed[sector] / ESTABLISHMENT_WORK;
            cells.push({ p, sector, raw, count: Math.floor(raw) });
        }
    }
    for (const cells of groups.values()) {
        const raw = cells.reduce((sum, cell) => sum + cell.raw, 0);
        const target = raw > 0 ? Math.max(1, Math.round(raw)) : 0;
        let remaining = target - cells.reduce((sum, cell) => sum + cell.count, 0);
        cells.sort(
            (a, b) =>
                b.raw - b.count - (a.raw - a.count) ||
                a.p.id - b.p.id ||
                SECTORS.indexOf(a.sector) - SECTORS.indexOf(b.sector),
        );
        for (const cell of cells) {
            if (remaining > 0 && cell.raw > 0) {
                cell.count++;
                remaining--;
            }
            if (cell.p.industry) cell.p.industry.installed[cell.sector] = cell.count;
        }
        // A two-or-more establishment minor retains one viable armament cohort,
        // re-specializing an existing civilian cohort rather than minting capacity.
        if (
            target >= 2 &&
            !cells.some((c) => c.sector === 'armament' && c.p.industry!.installed.armament > 0)
        ) {
            const donor = cells
                .filter((c) => c.sector === 'civilian' && c.p.industry!.installed.civilian > 0)
                .sort(
                    (a, b) =>
                        b.p.industry!.installed.civilian - a.p.industry!.installed.civilian ||
                        b.raw - a.raw ||
                        a.p.id - b.p.id,
                )[0];
            if (donor) {
                donor.p.industry!.installed.civilian--;
                donor.p.industry!.installed.armament++;
            }
        }
    }
}

/** Sectors with outstanding physical maintenance or active prototype demand.
 * This is a pure demand signal, not another work budget.
 */
let capabilities: ReturnType<typeof researchCatalog> | undefined;
export function industrialServiceSectors(n: Nation): Set<Sector> {
    const services = new Set<Sector>();
    const i = n.industry;
    if (!i) return services;
    for (const [id, quantity] of Object.entries(i.damaged)) {
        const sector = i.models[id]?.sector;
        const recycling = i.maintenance
            .filter((j) => j.kind === 'recycle' && j.model === id)
            .reduce((sum, j) => sum + j.amount, 0);
        if (quantity > recycling && sector) services.add(sector);
    }
    for (const job of i.maintenance) {
        const sector = job.kind === 'recycle' ? 'civilian' : i.models[job.model]?.sector;
        if (sector) services.add(sector);
    }
    const research = n.researchSystem;
    if (research?.goals.some((g) => !g.paused)) {
        const queued = new Set(
            research.goals.filter((g) => !g.paused).flatMap((g) => researchGoalPath(n, g.id) ?? []),
        );
        for (const c of (capabilities ??= researchCatalog())) {
            const program = research.programs[c.id];
            if (!queued.has(c.id) || !program) continue;
            const sector = phaseRequirements(c, program).sector;
            if (sector) services.add(sector);
        }
    }
    return services;
}

export function lineEstablishments(line: ProductionLine): number {
    return Object.values(line.assignments).reduce((sum, count) => sum + count, 0);
}

export function eligibleCohort(p: Province, tag: string, sector: Sector): boolean {
    return (
        p.controller === tag &&
        p.terrain !== 'sea' &&
        !!p.industry &&
        (sector !== 'shipbuilding' || p.port > 0)
    );
}

type CommitmentFields = { id: number; province: number; sector: Sector; count: number };
export type EstablishmentCommitment = CommitmentFields &
    ({ kind: 'line'; rawKey: string } | { kind: 'retool' });

/** Ordered, disposable view of the v6 commitments; the line/project arrays still own all facts.
 * Availability reads canonical assignment keys, whereas save validation and settlement
 * enumerate even noncanonical numeric aliases accepted by the existing v6 format.
 */
export function* establishmentCommitments(
    state: IndustryState,
    canonicalProvince?: number,
): Generator<EstablishmentCommitment> {
    for (const l of state.lines) {
        const sector = state.models[l.model]?.sector;
        if (!sector) continue;
        const entries: [string, number][] =
            canonicalProvince === undefined
                ? Object.entries(l.assignments)
                : [[String(canonicalProvince), l.assignments[canonicalProvince] ?? 0]];
        for (const [rawKey, count] of entries)
            yield { kind: 'line', id: l.id, province: Number(rawKey), rawKey, sector, count };
    }
    for (const j of state.projects)
        if (
            j.kind === 'retool' &&
            j.from &&
            (canonicalProvince === undefined || j.province === canonicalProvince)
        )
            yield {
                kind: 'retool',
                id: j.id,
                province: j.province,
                sector: j.from,
                count: j.amount,
            };
}

function commitmentsByProvince(state: IndustryState): Map<number, EstablishmentCommitment[]> {
    const sites = new Map<number, EstablishmentCommitment[]>();
    for (const c of establishmentCommitments(state)) {
        const entries = sites.get(c.province) ?? [];
        entries.push(c);
        sites.set(c.province, entries);
    }
    return sites;
}

function freeCapacity(
    p: Province,
    sector: Sector,
    commitments: Iterable<EstablishmentCommitment>,
    excluding?: number,
): number {
    const rawKey = String(p.id);
    let count = p.industry!.installed[sector];
    for (const c of commitments)
        if (
            c.sector === sector &&
            (c.kind === 'retool' || (c.id !== excluding && c.rawKey === rawKey))
        )
            count -= c.count;
    return Math.max(0, count);
}

export function freeEstablishmentsAt(
    n: Nation,
    p: Province,
    sector: Sector,
    excluding?: number,
): number {
    return n.industry && eligibleCohort(p, n.tag, sector)
        ? freeCapacity(p, sector, establishmentCommitments(n.industry, p.id), excluding)
        : 0;
}

export function availableEstablishments(
    w: World,
    n: Nation,
    sector: Sector,
    excluding?: number,
): number {
    if (!n.industry) return 0;
    const sites = commitmentsByProvince(n.industry);
    let free = 0;
    for (const p of w.provinces)
        if (eligibleCohort(p, n.tag, sector))
            free += freeCapacity(p, sector, sites.get(p.id) ?? [], excluding);
    return free;
}

/** Current controlled physical inventory, independent of yesterday's work ledger. */
export function controlledEstablishments(w: World, tag: string, sector: Sector): number {
    return w.provinces.reduce(
        (sum, p) => sum + (eligibleCohort(p, tag, sector) ? p.industry!.installed[sector] : 0),
        0,
    );
}

/** Pure preview; preserve existing commitments first, then assign deterministic free cohorts. */
export function previewLineAssignments(
    w: World,
    n: Nation,
    sector: Sector,
    count: number,
    line?: ProductionLine,
): Record<number, number> | null {
    if (!Number.isSafeInteger(count) || count < 0 || !n.industry) return null;
    const assignments: Record<number, number> = {};
    const sites = commitmentsByProvince(n.industry);
    let remaining = count;
    const provinces = w.provinces
        .filter((p) => eligibleCohort(p, n.tag, sector))
        .sort((a, b) => a.id - b.id);
    for (const p of provinces) {
        const take = Math.min(
            remaining,
            line?.assignments[p.id] ?? 0,
            freeCapacity(p, sector, sites.get(p.id) ?? [], line?.id),
        );
        if (take > 0) assignments[p.id] = take;
        remaining -= take;
    }
    for (const p of provinces) {
        if (remaining <= 0) break;
        const take = Math.min(
            remaining,
            freeCapacity(p, sector, sites.get(p.id) ?? [], line?.id) - (assignments[p.id] ?? 0),
        );
        if (take > 0) assignments[p.id] = (assignments[p.id] ?? 0) + take;
        remaining -= Math.max(0, take);
    }
    return remaining === 0 ? assignments : null;
}

/** Capture changes ownership immediately, not at the following economic settlement. */
export function releaseSiteCommitments(w: World, p: Province, previous: string): void {
    const n = w.nations[previous];
    if (!n?.industry) return;
    for (const l of n.industry.lines) {
        if (l.assignments[p.id]) {
            delete l.assignments[p.id];
            l.bottleneck = 'Establishment lost';
        }
    }
    n.industry.projects = n.industry.projects.filter(
        (j) => j.province !== p.id || j.kind !== 'retool',
    );
}
/** Remove inaccessible commitments; never silently replace captured establishments. */
export function reconcileEstablishments(w: World): void {
    const provinces = new Map(w.provinces.map((p) => [p.id, p]));
    for (const n of Object.values(w.nations)) {
        const state = n.industry;
        if (!state) continue;
        state.projects = state.projects.filter((j) => {
            const p = provinces.get(j.province);
            return j.kind !== 'retool' || (!!p && p.controller === n.tag && p.owner === n.tag);
        });
        const conversions = new Map<number, Partial<Sectors>>();
        for (const c of establishmentCommitments(state)) {
            if (c.kind !== 'retool') continue;
            const counts = conversions.get(c.province) ?? {};
            counts[c.sector] = (counts[c.sector] ?? 0) + c.count;
            conversions.set(c.province, counts);
        }
        const committed = new Map<number, Partial<Sectors>>();
        for (const l of [...state.lines].sort((a, b) => a.id - b.id)) {
            const sector = state.models[l.model]?.sector;
            for (const [id, quantity] of Object.entries(l.assignments)) {
                const p = provinces.get(Number(id));
                if (!p || !sector || !eligibleCohort(p, n.tag, sector)) {
                    delete l.assignments[Number(id)];
                    continue;
                }
                const prior = committed.get(p.id) ?? {};
                const converting = conversions.get(p.id)?.[sector] ?? 0;
                const free = Math.max(
                    0,
                    (p.industry?.installed[sector] ?? 0) - converting - (prior[sector] ?? 0),
                );
                const count = Math.min(quantity, free);
                if (count > 0) {
                    l.assignments[p.id] = count;
                    prior[sector] = (prior[sector] ?? 0) + count;
                    committed.set(p.id, prior);
                } else delete l.assignments[p.id];
            }
        }
    }
}
