import { note, type World, type Nation, type Province } from './types';

// Original political simulation, not historical party rosters or game formulas.
export const IDEOLOGIES = ['democratic', 'socialist', 'authoritarian'] as const;
export type Ideology = (typeof IDEOLOGIES)[number];
export type Regime = 'parliamentary' | 'single-party' | 'executive';
export const PARTIES = [
    { id: 'liberal', name: 'Liberal coalition', ideology: 'democratic' },
    { id: 'conservative', name: 'Conservative coalition', ideology: 'democratic' },
    { id: 'labour', name: 'Labour coalition', ideology: 'socialist' },
    { id: 'communist', name: 'Communist party', ideology: 'socialist' },
    { id: 'nationalist', name: 'Nationalist bloc', ideology: 'authoritarian' },
    { id: 'traditionalist', name: 'Traditionalist bloc', ideology: 'authoritarian' },
] as const;
export type PartyId = (typeof PARTIES)[number]['id'];
export const MINISTER_ROLES = ['interior', 'finance', 'defence', 'science'] as const;
export type MinisterRole = (typeof MINISTER_ROLES)[number];
export interface GovernmentModifiers {
    industry: number;
    research: number;
    supply: number;
    organization: number;
    consumerDemand: number;
    dissentDaily: number;
}
export interface MinisterOption {
    id: string;
    name: string;
    role: MinisterRole;
    modifiers: Partial<GovernmentModifiers>;
}
export const MINISTERS: readonly MinisterOption[] = [
    {
        id: 'mediator',
        name: 'Coalition mediator',
        role: 'interior',
        modifiers: { dissentDaily: -0.025 },
    },
    {
        id: 'administrator',
        name: 'Public administrator',
        role: 'interior',
        modifiers: { consumerDemand: 0.94 },
    },
    {
        id: 'industrialist',
        name: 'Industrial specialist',
        role: 'finance',
        modifiers: { industry: 1.08, consumerDemand: 1.03 },
    },
    {
        id: 'accountant',
        name: 'Budget specialist',
        role: 'finance',
        modifiers: { industry: 1.02, consumerDemand: 0.95 },
    },
    { id: 'logistician', name: 'Supply specialist', role: 'defence', modifiers: { supply: 1.1 } },
    {
        id: 'organizer',
        name: 'Staff organizer',
        role: 'defence',
        modifiers: { organization: 1.08 },
    },
    {
        id: 'engineer',
        name: 'Applied research specialist',
        role: 'science',
        modifiers: { research: 1.07 },
    },
    {
        id: 'educator',
        name: 'Education specialist',
        role: 'science',
        modifiers: { research: 1.04, dissentDaily: -0.01 },
    },
];
export const OCCUPATION_POLICIES = {
    local: {
        name: 'Local administration',
        industry: 0.4,
        resources: 0.55,
        manpower: 0.2,
        targetResistance: 15,
    },
    supervised: {
        name: 'Supervised administration',
        industry: 0.65,
        resources: 0.75,
        manpower: 0.1,
        targetResistance: 35,
    },
    extraction: {
        name: 'Resource extraction',
        industry: 0.8,
        resources: 0.9,
        manpower: 0.02,
        targetResistance: 65,
    },
} as const;
export type OccupationPolicy = keyof typeof OCCUPATION_POLICIES;
export interface PartyState {
    popularity: number;
    organization: number;
}
export interface ElectionResult {
    day: number;
    winner: PartyId;
    votes: Record<PartyId, number>;
}
export interface NationalGovernment {
    regime: Regime;
    rulingParty: PartyId;
    parties: Record<PartyId, PartyState>;
    ministers: Record<MinisterRole, string | null>;
    politicalCapital: number;
    nextElectionDay: number | null;
    lastElection: ElectionResult | null;
    occupationPolicy: OccupationPolicy;
}
export interface OccupationState {
    owner: string;
    controller: string;
    resistance: number;
}
export interface GovernmentState {
    version: 1;
    lastDay: number;
    nations: Record<string, NationalGovernment>;
    occupations: Record<number, OccupationState>;
}
export interface OccupationModifiers {
    industry: number;
    resources: number;
    manpower: number;
    supply: number;
    resistance: number;
}
const clamp = (n: number, lo = 0, hi = 100) =>
    Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
const dayOf = (w: World) => Math.floor(w.hour / 24);
const termDays = 1461;
const party = (id: string) => PARTIES.find((p) => p.id === id);
const validPolicy = (id: string): id is OccupationPolicy => Object.hasOwn(OCCUPATION_POLICIES, id);
const sortedTags = (w: World) => Object.keys(w.nations).sort();

function normalize(values: Record<PartyId, number>): Record<PartyId, number> {
    const clean = PARTIES.map((p) => clamp(values[p.id]));
    const sum = clean.reduce((a, b) => a + b, 0);
    return Object.fromEntries(
        PARTIES.map((p, i) => [p.id, sum > 0 ? (100 * clean[i]) / sum : 100 / PARTIES.length]),
    ) as Record<PartyId, number>;
}
function initialGovernment(n: Nation, day: number): NationalGovernment {
    // Broad scenario defaults; do not infer individual historical party shares.
    const faction = n.faction.toLowerCase();
    const socialist = n.tag === 'SOV' || faction.includes('comintern');
    const authoritarian =
        ['GER', 'ITA', 'JAP', 'SPA', 'POR'].includes(n.tag) || faction.includes('axis');
    const regime: Regime = socialist
        ? 'single-party'
        : authoritarian
          ? 'executive'
          : 'parliamentary';
    const rulingParty: PartyId = socialist
        ? 'communist'
        : authoritarian
          ? 'nationalist'
          : 'conservative';
    const parties = Object.fromEntries(
        PARTIES.map((p) => [
            p.id,
            {
                popularity: p.id === rulingParty ? 45 : 11,
                organization: p.id === rulingParty ? 55 : 25,
            },
        ]),
    ) as Record<PartyId, PartyState>;
    return {
        regime,
        rulingParty,
        parties,
        ministers: {
            interior: 'mediator',
            finance: 'accountant',
            defence: 'logistician',
            science: 'engineer',
        },
        politicalCapital: 30,
        nextElectionDay: regime === 'parliamentary' ? day + 365 : null,
        lastElection: null,
        occupationPolicy: 'local',
    };
}
export function ensureGovernment(w: World): GovernmentState {
    const host = w as World & { government?: GovernmentState };
    const s = (host.government ??= {
        version: 1,
        lastDay: dayOf(w) - 1,
        nations: {},
        occupations: {},
    });
    for (const tag of sortedTags(w))
        if (!Object.hasOwn(s.nations, tag))
            s.nations[tag] = initialGovernment(w.nations[tag], dayOf(w));
    return s;
}
export function rulingIdeology(w: World, tag: string): Ideology | undefined {
    const g = ensureGovernment(w).nations[tag];
    return g ? party(g.rulingParty)?.ideology : undefined;
}
function pay(g: NationalGovernment, cost: number): boolean {
    if (!Number.isFinite(g.politicalCapital) || g.politicalCapital < cost) return false;
    g.politicalCapital -= cost;
    return true;
}
function activeGovernment(w: World, tag: string): NationalGovernment | undefined {
    if (
        !Object.hasOwn(w.nations, tag) ||
        !w.provinces.some((p) => p.terrain !== 'sea' && p.owner === tag && p.controller === tag)
    )
        return;
    return ensureGovernment(w).nations[tag];
}
// A campaign improves organization, not guaranteed votes. Support then drifts daily.
export function organizeParty(w: World, tag: string, id: string): boolean {
    const g = activeGovernment(w, tag),
        p = party(id);
    if (!g || !p || g.parties[p.id].organization >= 100 || !pay(g, 5)) return false;
    g.parties[p.id].organization = clamp(g.parties[p.id].organization + 10);
    return true;
}
export function appointMinister(w: World, tag: string, role: string, id: string): boolean {
    const g = activeGovernment(w, tag),
        m = MINISTERS.find((m) => m.id === id && m.role === role);
    if (!g || !m || g.ministers[m.role] === id || !pay(g, 8)) return false;
    g.ministers[m.role] = id;
    note(w, tag + ' appointed ' + m.name);
    return true;
}
export function setOccupationPolicy(w: World, tag: string, id: string): boolean {
    const g = activeGovernment(w, tag);
    if (!g || !validPolicy(id) || g.occupationPolicy === id || !pay(g, 10)) return false;
    g.occupationPolicy = id;
    note(w, tag + ' adopted ' + OCCUPATION_POLICIES[id].name);
    return true;
}
export function governmentModifiers(w: World, tag: string): GovernmentModifiers {
    const result: GovernmentModifiers = {
        industry: 1,
        research: 1,
        supply: 1,
        organization: 1,
        consumerDemand: 1,
        dissentDaily: 0,
    };
    const g = ensureGovernment(w).nations[tag];
    if (!g) return result;
    for (const role of MINISTER_ROLES) {
        const m = MINISTERS.find((m) => m.id === g.ministers[role] && m.role === role);
        if (!m) continue;
        for (const key of Object.keys(m.modifiers) as (keyof GovernmentModifiers)[]) {
            const value = m.modifiers[key]!;
            if (key === 'dissentDaily') result[key] += value;
            else result[key] *= value;
        }
    }
    return result;
}
function occupied(w: World, p: Province): boolean {
    return (
        p.terrain !== 'sea' && p.controller !== p.owner && Object.hasOwn(w.nations, p.controller)
    );
}
function occupationTarget(w: World, p: Province, g: NationalGovernment, garrison: number): number {
    const policy = OCCUPATION_POLICIES[g.occupationPolicy] ?? OCCUPATION_POLICIES.local;
    return clamp(policy.targetResistance + clamp(p.vp, 0, 20) * 0.5 - garrison, 0, 90);
}
// Multipliers are applied to *daily flows*, never stored IC/resources or infrastructure.
export function occupationModifiers(w: World, p: Province): OccupationModifiers {
    if (!occupied(w, p))
        return { industry: 1, resources: 1, manpower: 1, supply: 1, resistance: 0 };
    const s = ensureGovernment(w),
        g = s.nations[p.controller];
    const policy = OCCUPATION_POLICIES[g.occupationPolicy] ?? OCCUPATION_POLICIES.local;
    const previous = s.occupations[p.id];
    const resistance =
        previous?.controller === p.controller && previous.owner === p.owner
            ? clamp(previous.resistance)
            : 15;
    const efficiency = 1 - resistance / 200;
    return {
        industry: policy.industry * efficiency,
        resources: policy.resources * efficiency,
        manpower: policy.manpower * efficiency,
        supply: 1 - resistance / 150,
        resistance,
    };
}
export function holdElection(w: World, tag: string): boolean {
    const g = activeGovernment(w, tag),
        day = dayOf(w);
    if (!g || g.regime !== 'parliamentary' || g.nextElectionDay === null || day < g.nextElectionDay)
        return false;
    const raw = Object.fromEntries(
        PARTIES.map((p) => [
            p.id,
            clamp(g.parties[p.id].popularity) * (0.8 + 0.004 * clamp(g.parties[p.id].organization)),
        ]),
    ) as Record<PartyId, number>;
    const votes = normalize(raw);
    const winner = [...PARTIES].sort(
        (a, b) => votes[b.id] - votes[a.id] || a.id.localeCompare(b.id),
    )[0].id;
    g.rulingParty = winner;
    g.lastElection = { day, winner, votes };
    g.nextElectionDay = day + termDays;
    g.politicalCapital = clamp(g.politicalCapital + 10);
    note(w, tag + ' election won by ' + party(winner)!.name);
    return true;
}
export function dailyGovernment(w: World): void {
    const s = ensureGovernment(w),
        day = dayOf(w);
    if (day <= s.lastDay) return;
    s.lastDay = day;
    const active = new Set<string>(),
        garrisons = new Map<number, number>();
    for (const p of w.provinces)
        if (p.terrain !== 'sea' && p.owner === p.controller) active.add(p.owner);
    const map = new Map(w.provinces.map((p) => [p.id, p]));
    for (const u of w.units) {
        const p = map.get(u.province);
        if (u.kind === 'land' && p?.controller === u.tag && occupied(w, p)) {
            const strength = clamp(u.strength) / 100;
            garrisons.set(p.id, Math.min(45, (garrisons.get(p.id) ?? 0) + strength * 12));
        }
    }
    const occupations: Record<number, OccupationState> = {};
    for (const p of w.provinces) {
        if (!occupied(w, p)) continue;
        const g = s.nations[p.controller],
            old = s.occupations[p.id];
        const previous =
            old?.owner === p.owner && old.controller === p.controller ? clamp(old.resistance) : 15;
        const target = occupationTarget(w, p, g, garrisons.get(p.id) ?? 0);
        occupations[p.id] = {
            owner: p.owner,
            controller: p.controller,
            resistance: clamp(previous + (target - previous) * 0.05, 0, 90),
        };
    }
    s.occupations = occupations;
    for (const tag of sortedTags(w)) {
        if (!active.has(tag)) continue;
        const n = w.nations[tag],
            g = s.nations[tag],
            dissent = clamp(n.dissent);
        g.politicalCapital = clamp(
            g.politicalCapital + 0.2 + 0.002 * clamp(n.unity) - 0.002 * dissent,
        );
        const raw = {} as Record<PartyId, number>;
        for (const p of PARTIES) {
            const ps = g.parties[p.id],
                incumbent = p.id === g.rulingParty;
            ps.organization = clamp(clamp(ps.organization) + (incumbent ? 0.035 : -0.025));
            const target =
                ps.organization * (incumbent ? 1.12 - dissent / 100 : 0.85 + dissent / 200) + 5;
            raw[p.id] = clamp(clamp(ps.popularity) + (target - clamp(ps.popularity)) * 0.008);
        }
        const normalized = normalize(raw);
        for (const p of PARTIES) g.parties[p.id].popularity = normalized[p.id];
        const legitimacy = g.parties[g.rulingParty].popularity;
        n.dissent = clamp(
            dissent + governmentModifiers(w, tag).dissentDaily + (50 - legitimacy) * 0.0007,
        );
        holdElection(w, tag);
    }
}
