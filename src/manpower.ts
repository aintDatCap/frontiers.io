import { occupationModifiers } from './government';
import { applyEquipmentDamage, refundJobEquipment, refundUnitEquipment } from './equipment';
import { activeOperations } from './types';
import { reconcilePlanMembership } from './plans';
import type { CampaignState } from './campaign';
import { landSupplyPaths } from './logistics-network';
import { ensureStrategy } from './strategy';
import type { Nation, Province, Unit, World, ProductionJob } from './types';
import { seedPopulation, populationAt } from './population';

import { establishment } from './personnel-establishment';
export { establishment, BRIGADE_PERSONNEL } from './personnel-establishment';
export const CONSCRIPTION: Readonly<Record<string, number>> = {
    volunteer: 0.005,
    'one-year': 0.015,
    'two-year': 0.025,
    'three-year': 0.05,
    service: 0.1,
    emergency: 0.2,
};
export type LossCause = 'combat' | 'attrition' | 'surrender';
export interface PersonnelLosses {
    killed: number;
    wounded: number;
    captured: number;
    missing: number;
    attrition: number;
}
export interface PersonnelSnapshot {
    day: number;
    available: number;
    deployed: number;
    training: number;
    casualties: number;
}
export interface BattlePersonnelLoss {
    province: number;
    kind: Unit['kind'];
    startHour: number;
    lastHour: number;
    count: number;
}
export interface DamageAttribution {
    opponent: string;
    province: number;
    weight: number;
}
export interface ManpowerState {
    losses: PersonnelLosses;
    byKind: Record<Unit['kind'], number>;
    byOpponent?: Record<string, number>;
    byTheater?: Record<string, number>;
    battles?: BattlePersonnelLoss[];
    recovering: { day: number; count: number }[];
    recovered: number;
    killedCarry?: number;
    missingCarry?: number;
    recoveryCarry?: number;
    carry: number;
    lastRecruitment: number;
    lastDay: number;
    history: PersonnelSnapshot[];
}
export const blankManpower = (): ManpowerState => ({
    losses: { killed: 0, wounded: 0, captured: 0, missing: 0, attrition: 0 },
    byKind: { land: 0, air: 0, naval: 0, hq: 0 },
    byOpponent: {},
    byTheater: {},
    battles: [],
    recovering: [],
    recovered: 0,
    carry: 0,
    lastRecruitment: 0,
    lastDay: -1,
    history: [],
});
export const manpowerState = (n: Nation) => (n.manpower ??= blankManpower());
export const personnel = (u: Unit) =>
    Math.round((establishment(u.brigades) * Math.max(0, Math.min(100, u.strength))) / 100);
export const setPersonnel = (u: Unit, count: number) => {
    u.strength =
        (100 * Math.max(0, Math.min(establishment(u.brigades), Math.round(count)))) /
        establishment(u.brigades);
};
export const targetPersonnel = (n: Nation, u: Unit) =>
    Math.round(
        establishment(u.brigades) * (u.reserve && n.laws.mobilization !== 'mobilized' ? 0.6 : 1),
    );
export const casualties = (s: ManpowerState) =>
    s.losses.killed + s.losses.wounded + s.losses.captured + s.losses.missing;
export const unavailableLosses = (s: ManpowerState) => casualties(s) - s.recovered;
export function formatManpower(value: number): string {
    const n = Math.round(value);
    const scaled = (divisor: number, suffix: string) =>
        (n / divisor).toFixed(1).replace(/\.0$/, '') + suffix;
    return Math.abs(n) >= 999950000
        ? scaled(1e9, 'B')
        : Math.abs(n) >= 999950
          ? scaled(1e6, 'M')
          : Math.abs(n) >= 1000
            ? scaled(1000, 'k')
            : String(n);
}
export function populationTotals(
    w: World,
    n: Nation,
    controlled: readonly Province[] = w.provinces,
    occupation: (p: Province) => number = (p) => occupationModifiers(w, p).manpower,
) {
    let population = 0,
        effective = 0;
    for (const p of controlled) {
        if (p.terrain === 'sea' || p.controller !== n.tag) continue;
        const count = populationAt(w, p);
        population += count;
        effective +=
            count *
            (p.coreTag === n.tag
                ? 1
                : p.owner === n.tag
                  ? 0.05
                  : Math.min(0.05, Math.max(0, occupation(p))));
    }
    return {
        population,
        recruitable: Math.floor(effective * (CONSCRIPTION[n.laws.conscription] ?? 0.015)),
    };
}
export const trainingPersonnel = (n: Nation) =>
    n.production.reduce((sum, j) => sum + (j.reservedPersonnel ?? 0), 0);
export const deployedPersonnel = (units: readonly Unit[]) =>
    units.reduce((sum, u) => sum + personnel(u), 0);
export function initializeManpower(w: World, importedTags: ReadonlySet<string> = new Set()): void {
    seedPopulation(w);
    const groups = new Map<string, Unit[]>();
    for (const u of w.units) {
        const group = groups.get(u.tag) ?? [];
        group.push(u);
        groups.set(u.tag, group);
        if (
            w.provinces.length > 1000 &&
            w.scenario === '1936' &&
            !importedTags.has(u.tag) &&
            u.kind === 'land' &&
            u.id % 3 === 0
        ) {
            u.reserve = true;
            setPersonnel(u, Math.round(establishment(u.brigades) * 0.6));
        }
    }
    const omitted = new Set<number>();
    for (const n of Object.values(w.nations)) {
        if (n.manpower) continue;
        n.manpower = blankManpower();
        const { recruitable } = populationTotals(w, n);
        const units = groups.get(n.tag) ?? [];
        const imported = importedTags.has(n.tag);
        // Generated orders of battle leave at least a quarter of the draft pool
        // undeployed. Explicit imported formations retain their composition.
        const budget = Math.floor(recruitable * (imported ? 1 : 0.75));
        let deployed = deployedPersonnel(units);
        if (deployed > budget) {
            deployed = 0;
            for (const u of units) {
                const remaining = budget - deployed;
                let count = personnel(u);
                // Prefer a fighting formation over a headquarters alone.
                if (
                    !imported &&
                    u.kind === 'hq' &&
                    remaining < count + establishment(['infantry'])
                ) {
                    omitted.add(u.id);
                    continue;
                }
                if (
                    count > remaining &&
                    !imported &&
                    u.kind === 'land' &&
                    u.brigades.includes('infantry')
                ) {
                    const brigadeCount = Math.round(
                        (establishment(['infantry']) * u.strength) / 100,
                    );
                    if (brigadeCount <= remaining) {
                        u.brigades = ['infantry'];
                        u.name = u.name.replace(/Division$/, 'Brigade');
                        count = personnel(u);
                    }
                }
                if (count > remaining || count === 0) omitted.add(u.id);
                else deployed += count;
            }
        }
        n.resources.manpower = Math.floor(Math.max(0, recruitable - deployed) * 0.65);
    }
    if (omitted.size) {
        w.units = w.units.filter((u) => !omitted.has(u.id));
        for (const u of w.units) if (u.parent !== null && omitted.has(u.parent)) u.parent = null;
    }
}
const validReservationAmount = (amount: number) => Number.isSafeInteger(amount) && amount >= 0;

/** Reserve a homogeneous batch of distinct fresh orders before publishing any of them. */
export function reserveNewPersonnel(
    n: Nation,
    jobs: readonly ProductionJob[],
    amount: number,
): boolean {
    if (!validReservationAmount(amount)) return false;
    let available = n.resources.manpower;
    for (const job of jobs) {
        if (job.reservedPersonnel !== undefined || available < amount) return false;
        available -= amount;
    }
    n.resources.manpower = available;
    for (const job of jobs) job.reservedPersonnel = amount;
    return true;
}
export function reservePersonnel(n: Nation, job: ProductionJob, amount: number): boolean {
    if (!validReservationAmount(amount)) return false;
    if (job.reservedPersonnel !== undefined) return job.reservedPersonnel === amount;
    return reserveNewPersonnel(n, [job], amount);
}
export function cancelProduction(n: Nation, id: number): boolean {
    const job = n.production.find((j) => j.id === id);
    if (!job) return false;
    refundJobEquipment(n, job);
    n.resources.manpower += job.reservedPersonnel ?? 0;
    n.production = n.production.filter((j) => j.id !== id);
    return true;
}
export function reinforcePersonnel(n: Nation, u: Unit, percent: number): number {
    const before = personnel(u);
    const count = Math.max(
        0,
        Math.min(
            targetPersonnel(n, u) - before,
            Math.floor((establishment(u.brigades) * percent) / 100 + 1e-8),
            Math.floor(n.resources.manpower),
        ),
    );
    if (!count) return 0;
    n.resources.manpower -= count;
    setPersonnel(u, before + count);
    // Incoming personnel have baseline training, not the experience of veterans.
    u.experience = (u.experience * before + Math.min(u.experience, 20) * count) / (before + count);
    return (count * 100) / establishment(u.brigades);
}
export function commandRoot(u: Unit, units: ReadonlyMap<number, Unit>): number {
    let root = u.kind === 'hq' ? u.id : 0,
        parent = u.parent;
    const seen = new Set([u.id]);
    while (parent !== null && !seen.has(parent)) {
        const next = units.get(parent);
        if (!next || next.tag !== u.tag || next.kind !== 'hq') break;
        root = parent;
        seen.add(parent);
        parent = next.parent;
    }
    return root;
}
/** Fresh capital/convoy connectivity; buffered unit supply alone is not reachability. */
export function replacementReach(w: World, n: Nation): ReadonlySet<number> {
    return new Set(
        landSupplyPaths(
            w,
            n,
            new Map(w.provinces.map((p) => [p.id, p])),
            ensureStrategy(w).convoys,
        ).keys(),
    );
}

export function canReceiveReplacements(
    u: Unit,
    p: Province | undefined,
    reach: ReadonlySet<number>,
): boolean {
    return (
        !!p &&
        u.strength > 0 &&
        u.supply > 0 &&
        reach.has(p.id) &&
        (u.kind !== 'naval' || (p.controller === u.tag && p.port > 0)) &&
        (u.kind !== 'air' || p.airbase > 0)
    );
}

export function reinforcementPriority(u: Unit, units: ReadonlyMap<number, Unit>): number {
    let next: Unit | undefined = u;
    const seen = new Set<number>();
    while (
        next &&
        !seen.has(next.id) &&
        next.tag === u.tag &&
        next.strength > 0 &&
        (next.id === u.id || next.kind === 'hq')
    ) {
        if (next.reinforcementPriority !== undefined) return next.reinforcementPriority;
        seen.add(next.id);
        next = next.parent === null ? undefined : units.get(next.parent);
    }
    return 1;
}
export function recordCombatAttribution(
    w: World,
    u: Unit,
    count: number,
    sources: readonly DamageAttribution[],
): void {
    if (!count || !sources.length) return;
    const n = w.nations[u.tag];
    if (!n) return;
    const state = manpowerState(n),
        opponents = (state.byOpponent ??= {}),
        battles = (state.battles ??= []);
    const total = sources.reduce((sum, s) => sum + s.weight, 0);
    if (total <= 0) return;
    let previous = 0,
        cumulative = 0;
    for (const src of sources) {
        cumulative += src.weight;
        const target = Math.min(count, Math.round((count * cumulative) / total));
        const attributed = target - previous;
        previous = target;
        if (!attributed) continue;
        opponents[src.opponent] = (opponents[src.opponent] ?? 0) + attributed;
        let battle: BattlePersonnelLoss | undefined;
        for (let i = battles.length - 1; i >= 0; i--) {
            const b = battles[i];
            if (b.province === src.province && b.kind === u.kind && w.hour - b.lastHour <= 24) {
                battle = b;
                break;
            }
        }
        if (!battle) {
            battle = {
                province: src.province,
                kind: u.kind,
                startHour: w.hour,
                lastHour: w.hour,
                count: 0,
            };
            battles.push(battle);
        }
        battle.lastHour = w.hour;
        battle.count += attributed;
    }
    if (battles.length > 256) battles.splice(0, battles.length - 256);
}
export function applyPersonnelDamage(
    w: World,
    u: Unit,
    percent: number,
    cause: LossCause,
    theater?: number,
    captor?: string,
): number {
    if (!Number.isFinite(percent) || percent <= 0) return 0;
    const before = personnel(u);
    const terminal =
        Math.round((establishment(u.brigades) * Math.max(0, u.strength - percent)) / 100) === 0;
    applyEquipmentDamage(w, u, terminal ? Math.max(percent, u.strength) : percent, cause, captor);
    u.strength = Math.max(0, u.strength - percent);
    if (personnel(u) === 0) u.strength = 0;
    const count = before - personnel(u),
        n = w.nations[u.tag];
    if (count <= 0 || !n) return 0;
    const s = manpowerState(n),
        l = s.losses;
    s.byKind[u.kind] += count;
    const root = String(theater ?? commandRoot(u, new Map(w.units.map((v) => [v.id, v]))));
    const byTheater = (s.byTheater ??= {});
    byTheater[root] = (byTheater[root] ?? 0) + count;
    if (cause === 'surrender') {
        l.captured += count;
        return count;
    }
    const k = count * (cause === 'attrition' ? 0.15 : 0.25) + (s.killedCarry ?? 0);
    const killed = Math.min(count, Math.floor(k));
    s.killedCarry = k - killed;
    const m = (cause === 'combat' ? count * 0.05 : 0) + (s.missingCarry ?? 0);
    const missing = Math.min(count - killed, Math.floor(m));
    s.missingCarry = m - missing;
    const wounded = count - killed - missing;
    l.killed += killed;
    l.missing += missing;
    l.wounded += wounded;
    if (cause === 'attrition') l.attrition += count; // subset, not additive
    const recovery =
        wounded * Math.min(0.85, 0.55 + 0.03 * (n.tech.medicine ?? 0)) + (s.recoveryCarry ?? 0);
    const returning = Math.min(wounded, Math.floor(recovery));
    s.recoveryCarry = recovery - returning;
    if (returning) {
        const day = Math.floor(w.hour / 24) + 30;
        const last = s.recovering.at(-1);
        if (last?.day === day) last.count += returning;
        else s.recovering.push({ day, count: returning });
    }
    return count;
}
export function dailyRecruitment(
    w: World,
    n: Nation,
    controlled: Province[],
    units: Unit[],
    occupation: (p: Province) => number,
): void {
    const s = manpowerState(n),
        day = Math.floor(w.hour / 24);
    if (s.lastDay === day) return;
    s.lastDay = day;
    n.resources.manpower = Math.floor(Math.max(0, n.resources.manpower));
    const before = n.resources.manpower;
    s.recovering = s.recovering.filter((r) => {
        if (r.day > day) return true;
        n.resources.manpower += r.count;
        s.recovered += r.count;
        return false;
    });
    const { recruitable } = populationTotals(w, n, controlled, occupation);
    const deployed = deployedPersonnel(units),
        training = trainingPersonnel(n);
    const headroom =
        recruitable - deployed - training - unavailableLosses(s) - n.resources.manpower;
    const mobilized = n.laws.mobilization === 'mobilized';
    const rate = recruitable / (mobilized ? 180 : 540);
    const amount = Math.max(0, Math.min(headroom, rate + s.carry));
    const gain = Math.floor(amount);
    s.carry = amount - gain;
    n.resources.manpower += gain;
    // Lower laws release unassigned personnel gradually, never delete deployed people.
    if (headroom < 0)
        n.resources.manpower -= Math.min(n.resources.manpower, Math.ceil(-headroom / 90));
    s.lastRecruitment = n.resources.manpower - before;
    if (!s.history.length || day - s.history[s.history.length - 1].day >= 30) {
        s.history.push({
            day,
            available: n.resources.manpower,
            deployed,
            training,
            casualties: casualties(s),
        });
        if (s.history.length > 180) s.history.shift();
    }
}
export function disbandUnit(w: World, id: number): boolean {
    const u = w.units.find((u) => u.id === id),
        n = u && w.nations[u.tag];
    if (
        !u ||
        !n ||
        u.order.length ||
        !w.provinces.some((p) => p.id === u.province && p.controller === u.tag)
    )
        return false;
    if (activeOperations(w).some((o) => o.unitId === id || o.carrier === id)) return false;
    const campaign = (w as World & { campaign?: CampaignState }).campaign;
    if (campaign?.observation) delete campaign.observation.units[id];
    refundUnitEquipment(n, u);
    n.resources.manpower += personnel(u);
    w.units = w.units.filter((v) => v.id !== id);
    for (const v of w.units) if (v.parent === id) v.parent = null;
    reconcilePlanMembership(w);
    return true;
}
export function manpowerSummary(w: World, n: Nation) {
    const nationalPopulation = w.provinces.reduce(
        (sum, p) => sum + (p.owner === n.tag ? populationAt(w, p) : 0),
        0,
    );
    const units = w.units.filter((u) => u.tag === n.tag),
        s = n.manpower ?? blankManpower();
    const byKind = { land: 0, air: 0, naval: 0, hq: 0 };
    let replacements = 0;
    for (const u of units) {
        byKind[u.kind] += personnel(u);
        replacements += Math.max(0, targetPersonnel(n, u) - personnel(u));
    }
    return {
        ...populationTotals(w, n),
        nationalPopulation,
        byKind,
        replacements,
        training: trainingPersonnel(n),
        available: n.resources.manpower,
        daily: s.lastRecruitment,
        casualties: casualties(s),
        recovering: s.recovering.reduce((a, b) => a + b.count, 0),
    };
}
