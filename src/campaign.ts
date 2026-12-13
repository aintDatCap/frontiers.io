import { provinceIndustrialCapacity } from './industrial-core';
import { clearResearchGoals } from './research-system';
import { queueIndustryProject } from './industrial-projects';
import { cancelProduction } from './manpower';
import {
    atWar,
    clearUnitCommand,
    dateOf,
    note,
    warKey,
    type World,
    type Nation,
    type Unit,
    type Province,
} from './types';
import { declareWar, peace } from './diplomacy';
import { reconcilePlanOrders } from './plans';

type Policy = 'civilian' | 'mobilization' | 'industry' | 'logistics';
type Pact = 'nonaggression' | 'access' | 'guarantee' | 'lend-lease';
type Goal = 'capital' | 'liberation';
export interface Agreement {
    kind: Pact;
    from: string;
    to: string;
    since: number;
    expires: number | null;
    delivered: number;
}
export interface WarGoal {
    from: string;
    to: string;
    kind: Goal;
    province: number;
    achieved: boolean;
}
export interface WarStats {
    strengthLost: number;
    unitsLost: number;
    landLost: number;
    landGained: number;
    industrialCapacityLost: number;
    victoryPointsLost: number;
    navalUnitsLost: number;
    airUnitsLost: number;
    aidReceived: number;
    aidSent: number;
}
interface Observation {
    units: Record<number, { tag: string; kind: Unit['kind']; strength: number }>;
    provinces: Record<number, { controller: string; ic: number; vp: number }>;
}
export interface CampaignState {
    version: 1;
    startedDay: number;
    lastDay: number;
    lastStatsHour: number;
    completed: Record<string, number>;
    alignment: Record<string, Record<string, number>>;
    threat: Record<string, number>;
    agreements: Agreement[];
    warGoals: WarGoal[];
    policies: Record<string, Policy>;
    statistics: Record<string, WarStats>;
    observation: Observation | null;
    knownWars: string[];
    end: null | {
        hour: number;
        reason: 'defeat' | 'victory' | 'time-limit';
        winner: string | null;
    };
    hadWar: boolean;
    opponents: string[];
}
const dayOf = (w: World) => Math.floor(w.hour / 24);
const clamp = (v: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v));
const hasFaction = (n: Nation) => !!n.faction && n.faction !== 'neutral' && n.faction !== 'none';
const allied = (a: Nation, b: Nation) => hasFaction(a) && a.faction === b.faction;
const activeTags = (w: World) =>
    new Set(
        w.provinces
            .filter((p) => p.terrain !== 'sea' && p.owner === p.controller)
            .map((p) => p.owner),
    );
const enemies = (w: World, tag: string) =>
    w.wars.flatMap((k) => {
        const [a, b] = k.split(':');
        return a === tag ? [b] : b === tag ? [a] : [];
    });
const blankStats = (): WarStats => ({
    strengthLost: 0,
    unitsLost: 0,
    landLost: 0,
    landGained: 0,
    industrialCapacityLost: 0,
    victoryPointsLost: 0,
    navalUnitsLost: 0,
    airUnitsLost: 0,
    aidReceived: 0,
    aidSent: 0,
});
function stats(s: CampaignState, tag: string) {
    return (s.statistics[tag] ??= blankStats());
}
export function ensureCampaign(w: World): CampaignState {
    const x = w as World & { campaign?: CampaignState };
    if (x.campaign) return x.campaign;
    const opponents = enemies(w, w.player);
    x.campaign = {
        version: 1,
        startedDay: dayOf(w),
        lastDay: -1,
        lastStatsHour: -1,
        completed: {},
        alignment: {},
        threat: {},
        agreements: [],
        warGoals: [],
        policies: {},
        statistics: {},
        observation: null,
        knownWars: [...w.wars],
        end: null,
        hadWar: opponents.length > 0,
        opponents,
    };
    recordWarStats(w);
    return x.campaign;
}
const relation = (a: Nation, b: Nation, delta: number) => {
    a.relations[b.tag] = clamp((a.relations[b.tag] ?? 0) + delta, -100, 100);
    b.relations[a.tag] = clamp((b.relations[a.tag] ?? 0) + delta, -100, 100);
};
const affinity = (s: CampaignState, tag: string, faction: string, delta: number) => {
    const row = (s.alignment[tag] ??= {});
    row[faction] = clamp((row[faction] ?? 0) + delta);
};
const raiseThreat = (s: CampaignState, tag: string, delta: number) => {
    s.threat[tag] = clamp((s.threat[tag] ?? 0) + delta);
};
const validAgreement = (a: Agreement, day: number) => a.expires === null || a.expires > day;
const pactBetween = (s: CampaignState, a: string, b: string, day: number) =>
    s.agreements.some(
        (p) =>
            p.kind === 'nonaggression' &&
            validAgreement(p, day) &&
            warKey(p.from, p.to) === warKey(a, b),
    );
export function hasMilitaryAccess(w: World, visitor: string, host: string): boolean {
    const a = w.nations[visitor],
        b = w.nations[host];
    if (!a || !b || atWar(w, visitor, host)) return false;
    return (
        visitor === host ||
        allied(a, b) ||
        ensureCampaign(w).agreements.some(
            (p) =>
                p.kind === 'access' &&
                p.from === host &&
                p.to === visitor &&
                validAgreement(p, dayOf(w)),
        )
    );
}
function campaignWar(w: World, a: string, b: string): boolean {
    const s = ensureCampaign(w);
    if (pactBetween(s, a, b, dayOf(w)) || !declareWar(w, a, b)) return false;
    raiseThreat(s, a, 15);
    if (!s.knownWars.includes(warKey(a, b))) s.knownWars.push(warKey(a, b));
    // Only wars initiated by this API have a reliable aggressor.
    for (const g of s.agreements.filter(
        (p) => p.kind === 'guarantee' && p.to === b && p.from !== a && validAgreement(p, dayOf(w)),
    )) {
        if (!pactBetween(s, g.from, a, dayOf(w)) && declareWar(w, g.from, a)) {
            if (!s.knownWars.includes(warKey(g.from, a))) s.knownWars.push(warKey(g.from, a));
            note(w, g.from + ' honored its guarantee of ' + b);
        }
    }
    const opponents = enemies(w, w.player);
    if (opponents.length) {
        s.hadWar = true;
        s.opponents = [...new Set([...s.opponents, ...opponents])].sort();
    }
    return true;
}
export interface Decision {
    id: string;
    name: string;
    description: string;
    tag?: string;
    date?: string;
    expires?: string;
    automatic?: boolean;
}
export const DECISIONS: Decision[] = [
    {
        id: 'industrial-program',
        name: 'Industrial investment',
        description: 'Spend 50 money and 50 metal to add one IC to a controlled home province.',
    },
    {
        id: 'mobilize-reserves',
        name: 'Mobilize reserves',
        description:
            'Spend 20 supplies, change mobilization and conscription laws, and reduce neutrality.',
    },
    {
        id: 'civilian-government',
        name: 'Civilian cabinet',
        description: 'Adopt civilian policy and improve domestic stability.',
    },
    {
        id: 'industrial-minister',
        name: 'Industrial cabinet',
        description: 'Adopt industrial policy, increasing daily energy-to-metal conversion.',
    },
    {
        id: 'logistics-minister',
        name: 'Logistics cabinet',
        description: 'Adopt logistics policy, converting energy into supplies daily.',
    },
    {
        id: 'austrian-union',
        name: 'Austrian union',
        description:
            'A peaceful negotiated union if Austria is AI-controlled, friendly and unoccupied.',
        tag: 'GER',
        date: '1938-03-12',
        expires: '1939-09-01',
        automatic: true,
    },
    {
        id: 'rearmament',
        name: 'Rearmament program',
        description: 'Commit German resources to military mobilization and industry.',
        tag: 'GER',
        date: '1936-03-07',
        expires: '1938-01-01',
        automatic: true,
    },
    {
        id: 'eastern-pact',
        name: 'Eastern nonaggression agreement',
        description: 'Negotiate a temporary German–Soviet nonaggression agreement.',
        tag: 'GER',
        date: '1939-08-23',
        expires: '1939-09-01',
        automatic: true,
    },
    {
        id: 'american-aid',
        name: 'Emergency Allied aid',
        description: 'Authorize US supply and fuel assistance to Britain.',
        tag: 'USA',
        date: '1941-03-11',
        expires: '1943-01-01',
        automatic: true,
    },
    {
        id: 'wartime-coalition',
        name: 'Wartime coalition',
        description: 'Strengthen British national unity and adopt war economy.',
        tag: 'ENG',
        date: '1940-05-10',
        expires: '1942-01-01',
        automatic: true,
    },
];
function pay(n: Nation, money: number, metal = 0, supplies = 0): boolean {
    if (n.resources.money < money || n.resources.metal < metal || n.resources.supplies < supplies)
        return false;
    n.resources.money -= money;
    n.resources.metal -= metal;
    n.resources.supplies -= supplies;
    return true;
}
function homeProvince(w: World, n: Nation): Province | undefined {
    const home = w.provinces.filter(
        (p) => p.terrain !== 'sea' && p.owner === n.tag && p.controller === n.tag,
    );
    return home.find((p) => p.id === n.capital) ?? home.sort((a, b) => a.id - b.id)[0];
}
function setPolicy(s: CampaignState, n: Nation, policy: Policy): boolean {
    if (s.policies[n.tag] === policy || !pay(n, 10)) return false;
    s.policies[n.tag] = policy;
    if (policy === 'civilian') {
        n.dissent = clamp(n.dissent - 3);
        n.unity = clamp(n.unity + 2);
    }
    return true;
}
export function takeDecision(w: World, tag: string, id: string): boolean {
    const s = ensureCampaign(w),
        n = w.nations[tag],
        d = DECISIONS.find((x) => x.id === id),
        key = tag + ':' + id;
    if (
        !n ||
        !d ||
        s.end ||
        Object.hasOwn(s.completed, key) ||
        (d.tag && d.tag !== tag) ||
        !activeTags(w).has(tag)
    )
        return false;
    const date = dateOf(w).toISOString().slice(0, 10);
    if ((d.date && date < d.date) || (d.expires && date >= d.expires)) return false;
    switch (id) {
        case 'industrial-program': {
            const p = homeProvince(w, n);
            if (
                !p ||
                !queueIndustryProject(w, tag, {
                    kind: 'expand',
                    province: p.id,
                    sector: 'civilian',
                    amount: 1,
                })
            )
                return false;
            break;
        }
        case 'mobilize-reserves':
            if (n.laws.mobilization === 'mobilized' || !pay(n, 0, 0, 20)) return false;
            n.laws.mobilization = 'mobilized';
            if (['volunteer', 'one-year'].includes(n.laws.conscription))
                n.laws.conscription = 'two-year';
            n.neutrality = clamp(n.neutrality - 10);
            s.policies[tag] = 'mobilization';
            raiseThreat(s, tag, 5);
            break;
        case 'civilian-government':
            if (!setPolicy(s, n, 'civilian')) return false;
            break;
        case 'industrial-minister':
            if (!setPolicy(s, n, 'industry')) return false;
            break;
        case 'logistics-minister':
            if (!setPolicy(s, n, 'logistics')) return false;
            break;
        case 'rearmament': {
            const p = homeProvince(w, n);
            if (
                !p ||
                !queueIndustryProject(w, tag, {
                    kind: 'expand',
                    province: p.id,
                    sector: 'armament',
                    amount: 1,
                })
            )
                return false;
            n.laws.economy = 'full';
            n.neutrality = clamp(n.neutrality - 10);
            raiseThreat(s, tag, 8);
            break;
        }
        case 'austrian-union': {
            const a = w.nations.AUS,
                lands = w.provinces.filter((p) => p.owner === 'AUS' && p.terrain !== 'sea');
            if (
                !a?.ai ||
                !lands.length ||
                lands.some((p) => p.controller !== 'AUS') ||
                enemies(w, 'AUS').length ||
                enemies(w, tag).length ||
                (hasFaction(a) && !allied(a, n)) ||
                (a.relations[tag] ?? 0) < 30 ||
                !pay(n, 30)
            )
                return false;
            for (const p of lands) {
                p.owner = tag;
                p.controller = tag;
            }
            if (a.industry && n.industry) {
                for (const [id, m] of Object.entries(a.industry.models))
                    n.industry.models[id] ??= m;
                for (const j of [...a.production]) cancelProduction(a, j.id);
                for (const field of ['inventory', 'damaged'] as const)
                    for (const [id, count] of Object.entries(a.industry[field])) {
                        n.industry[field][id] = (n.industry[field][id] ?? 0) + count;
                        delete a.industry[field][id];
                    }
                a.industry.lines = [];
                a.industry.projects = [];
            }
            for (const u of w.units)
                if (u.tag === 'AUS') {
                    u.tag = tag;
                    clearUnitCommand(u);
                }
            for (const j of [...a.production]) cancelProduction(a, j.id);
            for (const p of lands) if (p.coreTag === 'AUS') p.coreTag = tag;
            for (const r of Object.keys(a.resources) as (keyof Nation['resources'])[]) {
                n.resources[r] += a.resources[r];
                a.resources[r] = 0;
            }
            a.faction = '';
            a.production = [];
            clearResearchGoals(w, a.tag);
            reconcilePlanOrders(w);
            raiseThreat(s, tag, 10);
            break;
        }
        case 'eastern-pact':
            if (!diplomacyAction(w, tag, 'SOV', 'nonaggression')) return false;
            break;
        case 'american-aid':
            if (!diplomacyAction(w, tag, 'ENG', 'lend-lease')) return false;
            break;
        case 'wartime-coalition':
            if (!enemies(w, tag).length || !pay(n, 20)) return false;
            n.unity = clamp(n.unity + 8);
            n.dissent = clamp(n.dissent - 5);
            n.laws.economy = 'war';
            break;
        default:
            return false;
    }
    s.completed[key] = w.hour;
    note(w, tag + ' enacted ' + d.name);
    return true;
}

export const DIPLO_ACTIONS = [
    { id: 'align', name: 'Align toward faction' },
    { id: 'join-faction', name: 'Join faction' },
    { id: 'nonaggression', name: 'Nonaggression pact' },
    { id: 'access', name: 'Request military access' },
    { id: 'guarantee', name: 'Guarantee independence' },
    { id: 'lend-lease', name: 'Send lend-lease' },
    { id: 'cancel-agreements', name: 'Cancel bilateral agreements' },
    { id: 'declare-war', name: 'Declare war' },
    { id: 'peace', name: 'Negotiate peace' },
    { id: 'war-goal-capital', name: 'Capture enemy capital' },
    { id: 'war-goal-liberation', name: 'Liberate occupied territory' },
] as const;
export function diplomacyAction(w: World, tag: string, target: string, action: string): boolean {
    const s = ensureCampaign(w),
        a = w.nations[tag],
        b = w.nations[target],
        day = dayOf(w);
    if (!a || !b || tag === target || s.end) return false;
    const active = activeTags(w);
    if (!active.has(tag) || !active.has(target)) return false;
    const war = atWar(w, tag, target),
        rel = b.relations[tag] ?? 0;
    if (action === 'declare-war') {
        if (a.neutrality > Math.max(50, s.threat[target] ?? 0)) return false;
        return campaignWar(w, tag, target);
    }
    if (action === 'peace') {
        if (!war || (!b.ai && !a.ai) || !peace(w, tag, target)) return false;
        return true;
    }
    if (action === 'war-goal-capital' || action === 'war-goal-liberation') {
        if (!war) return false;
        const kind: Goal = action === 'war-goal-capital' ? 'capital' : 'liberation';
        const p =
            kind === 'capital'
                ? w.provinces.find((p) => p.id === b.capital && p.owner === target)
                : w.provinces
                      .filter(
                          (p) => p.terrain !== 'sea' && p.owner === tag && p.controller === target,
                      )
                      .sort((a, b) => b.vp - a.vp || a.id - b.id)[0];
        if (
            !p ||
            p.terrain === 'sea' ||
            p.controller === tag ||
            s.warGoals.some(
                (g) => g.from === tag && g.to === target && g.kind === kind && g.province === p.id,
            ) ||
            !pay(a, 5)
        )
            return false;
        s.warGoals.push({ from: tag, to: target, kind, province: p.id, achieved: false });
        return true;
    }
    if (action === 'cancel-agreements') {
        const old = s.agreements.length;
        s.agreements = s.agreements.filter(
            (p) =>
                !(
                    (p.from === tag && p.to === target) ||
                    (p.kind === 'nonaggression' && p.from === target && p.to === tag) ||
                    (p.kind === 'access' && p.from === target && p.to === tag)
                ),
        );
        if (old === s.agreements.length) return false;
        relation(a, b, -10);
        return true;
    }
    if (war) return false;
    if (action === 'align') {
        if (!hasFaction(b) || hasFaction(a) || !pay(a, 2)) return false;
        affinity(s, tag, b.faction, 10);
        relation(a, b, 3);
        return true;
    }
    if (action === 'join-faction') {
        if (
            hasFaction(a) ||
            !hasFaction(b) ||
            rel < 30 ||
            (s.alignment[tag]?.[b.faction] ?? 0) < 50 ||
            a.neutrality > 60 ||
            enemies(w, tag).length
        )
            return false;
        const opponents = new Set(
            Object.values(w.nations)
                .filter((n) => allied(n, b))
                .flatMap((n) => enemies(w, n.tag)),
        );
        if ([...opponents].some((t) => pactBetween(s, tag, t, day))) return false;
        if (!pay(a, 10)) return false;
        a.faction = b.faction;
        for (const t of [...opponents].sort())
            if (w.nations[t] && !allied(a, w.nations[t])) campaignWar(w, tag, t);
        note(w, tag + ' joined ' + a.faction);
        return true;
    }
    if (
        action !== 'nonaggression' &&
        action !== 'access' &&
        action !== 'guarantee' &&
        action !== 'lend-lease'
    )
        return false;
    const kind: Pact = action;
    const from = kind === 'access' ? target : tag,
        to = kind === 'access' ? tag : target;
    if (
        s.agreements.some(
            (p) =>
                p.kind === kind &&
                validAgreement(p, day) &&
                (kind === 'nonaggression'
                    ? warKey(p.from, p.to) === warKey(from, to)
                    : p.from === from && p.to === to),
        )
    )
        return false;
    const historicalPact =
        tag === 'GER' &&
        target === 'SOV' &&
        dateOf(w).toISOString().slice(0, 10) >= '1939-08-23' &&
        dateOf(w).toISOString().slice(0, 10) < '1939-09-01';
    const historicalAid =
        tag === 'USA' && target === 'ENG' && dateOf(w).toISOString().slice(0, 10) >= '1941-03-11';
    if (
        (kind === 'nonaggression' && rel < 0 && !historicalPact) ||
        (kind === 'access' && rel < 30 && !allied(a, b)) ||
        (kind === 'guarantee' && rel < 10) ||
        (kind === 'lend-lease' && rel < 20 && !allied(a, b) && !historicalAid)
    )
        return false;
    if (kind === 'lend-lease' && (a.resources.supplies < 10 || a.resources.fuel < 5)) return false;
    if (!pay(a, kind === 'guarantee' ? 10 : 5)) return false;
    const expiry = kind === 'nonaggression' ? day + 365 : kind === 'access' ? day + 180 : null;
    s.agreements.push({ kind, from, to, since: day, expires: expiry, delivered: 0 });
    relation(a, b, kind === 'lend-lease' ? 5 : 10);
    note(w, tag + ' established ' + kind + ' with ' + target);
    return true;
}

// Observation-based losses, not exact battle casualties or cause attribution.
// Call before the first tick to establish a baseline, and after simulation steps.
export function recordWarStats(w: World): void {
    const s = ensureCampaign(w);
    const old = s.observation;
    const units: Observation['units'] = {},
        provinces: Observation['provinces'] = {};
    for (const u of w.units) {
        units[u.id] = { tag: u.tag, kind: u.kind, strength: u.strength };
        const prev = old?.units[u.id];
        if (prev && prev.tag === u.tag)
            stats(s, u.tag).strengthLost += Math.max(0, prev.strength - u.strength);
    }
    if (old)
        for (const [id, u] of Object.entries(old.units))
            if (!units[Number(id)]) {
                const t = stats(s, u.tag);
                t.unitsLost++;
                t.strengthLost += Math.max(0, u.strength);
                if (u.kind === 'naval') t.navalUnitsLost++;
                if (u.kind === 'air') t.airUnitsLost++;
            }
    for (const p of w.provinces) {
        if (p.terrain === 'sea') continue;
        provinces[p.id] = { controller: p.controller, ic: provinceIndustrialCapacity(p), vp: p.vp };
        const prev = old?.provinces[p.id];
        if (!prev) continue;
        if (prev.controller !== p.controller) {
            if (w.nations[prev.controller]) {
                const t = stats(s, prev.controller);
                t.landLost++;
                t.industrialCapacityLost += Math.max(0, prev.ic);
                t.victoryPointsLost += Math.max(0, prev.vp);
            }
            if (w.nations[p.controller]) stats(s, p.controller).landGained++;
        } else if (w.nations[p.controller])
            stats(s, p.controller).industrialCapacityLost += Math.max(
                0,
                prev.ic - provinceIndustrialCapacity(p),
            );
    }
    s.observation = { units, provinces };
    s.lastStatsHour = w.hour;
}
function transfer(a: Nation, b: Nation, r: 'supplies' | 'fuel', amount: number): number {
    const n = Math.max(0, Math.min(amount, a.resources[r]));
    a.resources[r] -= n;
    b.resources[r] += n;
    return n;
}
export function dailyCampaign(w: World): void {
    const s = ensureCampaign(w),
        day = dayOf(w);
    if (s.lastDay === day || s.end) return;
    s.lastDay = day;
    const active = activeTags(w),
        date = dateOf(w).toISOString().slice(0, 10);
    const oldWars = new Set(s.knownWars);
    for (const war of w.wars)
        if (!oldWars.has(war)) {
            // Legacy callers do not encode aggressor direction; count tension on both sides.
            for (const tag of war.split(':')) if (w.nations[tag]) raiseThreat(s, tag, 5);
        }
    s.knownWars = [...w.wars];
    s.agreements = s.agreements.filter(
        (p) =>
            validAgreement(p, day) &&
            active.has(p.from) &&
            active.has(p.to) &&
            !atWar(w, p.from, p.to),
    );
    const map = new Map(w.provinces.map((p) => [p.id, p]));
    for (const p of s.agreements) {
        const a = w.nations[p.from],
            b = w.nations[p.to];
        if (!a || !b) continue;
        if (p.kind === 'lend-lease') {
            const amount = transfer(a, b, 'supplies', 5) + transfer(a, b, 'fuel', 2);
            p.delivered += amount;
            stats(s, p.from).aidSent += amount;
            stats(s, p.to).aidReceived += amount;
        } else if (p.kind === 'access') {
            // Existing movement code must call hasMilitaryAccess; already-hosted units receive supplies.
            for (const u of w.units)
                if (u.tag === p.to && map.get(u.province)?.controller === p.from) {
                    const amount = Math.max(0, Math.min(1, 100 - u.supply, a.resources.supplies));
                    a.resources.supplies -= amount;
                    u.supply += amount;
                    p.delivered += amount;
                }
        }
    }
    for (const n of Object.values(w.nations).sort((a, b) => a.tag.localeCompare(b.tag))) {
        if (!active.has(n.tag)) continue;
        if (hasFaction(n)) affinity(s, n.tag, n.faction, 1);
        raiseThreat(s, n.tag, -0.02);
        const policy = s.policies[n.tag];
        if (policy === 'civilian') n.dissent = clamp(n.dissent - 0.03);
        if (policy === 'mobilization' && enemies(w, n.tag).length) n.unity = clamp(n.unity + 0.01);
    }
    for (const d of DECISIONS)
        if (d.automatic && d.tag && d.date && date >= d.date && w.nations[d.tag]?.ai) {
            const eventDay = Math.floor(
                (Date.parse(d.date + 'T00:00:00Z') - Date.UTC(1936, 0, 1)) / 86400000,
            );
            // Do not replay historical decisions predating the loaded scenario.
            if (eventDay >= s.startedDay) takeDecision(w, d.tag, d.id);
        }
    for (const g of s.warGoals) {
        if (g.achieved) continue;
        const p = map.get(g.province),
            a = w.nations[g.from];
        if (p && a && p.controller === g.from) {
            g.achieved = true;
            a.unity = clamp(a.unity + 3);
            note(w, g.from + ' achieved ' + g.kind + ' war goal');
        }
    }
    recordWarStats(w);
    const player = w.nations[w.player];
    if (!player) return;
    const opponents = enemies(w, w.player);
    if (opponents.length) s.hadWar = true;
    s.opponents = [...new Set([...s.opponents, ...opponents])].sort();
    const owned = new Set(w.provinces.filter((p) => p.terrain !== 'sea').map((p) => p.owner));
    if (!owned.has(w.player)) s.end = { hour: w.hour, reason: 'defeat', winner: null };
    else if (
        s.hadWar &&
        s.opponents.length &&
        s.opponents.every((t) => !owned.has(t)) &&
        !opponents.length
    )
        s.end = {
            hour: w.hour,
            reason: 'victory',
            winner: hasFaction(player) ? player.faction : player.tag,
        };
    else if (date >= '1948-01-01') s.end = { hour: w.hour, reason: 'time-limit', winner: null };
    if (s.end) note(w, 'Campaign ended: ' + s.end.reason);
}
