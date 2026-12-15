import { releaseSiteCommitments } from '../economy/industry-establishments';
import { clearResearchGoals } from '../economy/research-system';
import { applyPersonnelDamage, cancelProduction } from '../personnel/manpower';
import { leadershipShare, missionOf } from '../types';
import { issueMovementRoute, reconcileMovementOrders } from '../command/military';
import { reconcileOperations } from '../command/operations';
import { reconcilePlanOrders } from '../command/plans';
import type { World, Nation, Province, Unit } from '../types';
import { dailyIndustrialAI } from '../economy/industrial-ai';

const key = (a: string, b: string) => [a, b].sort().join(':');
const clamp = (x: number, min = 0, max = 100) => Math.max(min, Math.min(max, x));
const hostile = (w: World, a: string, b: string) => a !== b && w.wars.includes(key(a, b));
const active = (w: World, t: string) =>
    w.provinces.some((p) => p.owner === t && p.controller === t && p.terrain !== 'sea');
const hasFaction = (n: Nation) => !!n.faction && n.faction !== 'none' && n.faction !== 'neutral';
const allies = (a: Nation, b: Nation) => hasFaction(a) && a.faction === b.faction;
const enemies = (wars: Set<string>, tag: string) => {
    const result = new Set<string>();
    for (const war of wars) {
        const [a, b] = war.split(':');
        if (a === tag && b !== tag) result.add(b);
        else if (b === tag && a !== tag) result.add(a);
    }
    return result;
};
function append<K, V>(index: Map<K, V[]>, key: K, value: V) {
    const values = index.get(key);
    if (values) values.push(value);
    else index.set(key, [value]);
}
function landIndexes(w: World) {
    const owned = new Map<string, Province[]>(),
        controlled = new Map<string, Province[]>();
    const home = new Map<string, Province[]>(),
        activeTags = new Set<string>();
    for (const p of w.provinces) {
        if (p.terrain === 'sea') continue;
        append(owned, p.owner, p);
        append(controlled, p.controller, p);
        if (p.owner === p.controller) {
            append(home, p.owner, p);
            activeTags.add(p.owner);
        }
    }
    return { owned, controlled, home, activeTags };
}
function relation(a: Nation, b: Nation, delta: number) {
    a.relations[b.tag] = clamp((a.relations[b.tag] ?? 0) + delta, -100, 100);
    b.relations[a.tag] = clamp((b.relations[a.tag] ?? 0) + delta, -100, 100);
}
function addWar(w: World, a: Nation, b: Nation, wars?: Set<string>): boolean {
    const k = key(a.tag, b.tag);
    if (a.tag === b.tag || allies(a, b) || (wars ? wars.has(k) : w.wars.includes(k))) return false;
    w.wars.push(k);
    wars?.add(k);
    relation(a, b, -100);
    w.log.push(a.tag + ' declared war on ' + b.tag);
    return true;
}
export function declareWar(w: World, a: string, b: string): boolean {
    const x = w.nations[a],
        y = w.nations[b];
    if (!x || !y || a === b || hostile(w, a, b) || allies(x, y) || !active(w, a) || !active(w, b))
        return false;
    return addWar(w, x, y);
}
export function peace(w: World, a: string, b: string): boolean {
    if (!w.nations[a] || !w.nations[b] || a === b || !hostile(w, a, b)) return false;
    w.wars = w.wars.filter((k) => k !== key(a, b));
    for (const p of w.provinces) {
        if ((p.owner === a && p.controller === b) || (p.owner === b && p.controller === a)) {
            releaseSiteCommitments(w, p, p.controller);
            p.controller = p.owner;
        }
    }
    reconcileMovementOrders(w);
    reconcileOperations(w);
    reconcilePlanOrders(w);
    relation(w.nations[a], w.nations[b], 20);
    w.log.push(a + ' made peace with ' + b);
    return true;
}
function influenceIndexed(
    w: World,
    a: string,
    b: string,
    activeTags: Set<string>,
    wars: Set<string>,
): boolean {
    const x = w.nations[a],
        y = w.nations[b];
    if (
        !x ||
        !y ||
        a === b ||
        wars.has(key(a, b)) ||
        x.resources.money < 2 ||
        !activeTags.has(a) ||
        !activeTags.has(b)
    )
        return false;
    x.resources.money -= 2;
    relation(x, y, 5);
    if (
        hasFaction(x) &&
        !hasFaction(y) &&
        (y.relations[a] ?? 0) >= 80 &&
        y.neutrality <= 50 &&
        enemies(wars, b).size === 0
    ) {
        y.faction = x.faction;
        w.log.push(b + ' joined ' + x.faction);
        // A new member enters its faction's existing external wars.
        // Existing members still declare wars explicitly (including historical events).
        const opponents = new Set<string>();
        for (const ally of Object.values(w.nations)) {
            if (ally.tag === b || !allies(x, ally) || !activeTags.has(ally.tag)) continue;
            for (const enemy of enemies(wars, ally.tag)) opponents.add(enemy);
        }
        for (const tag of [...opponents].sort()) {
            const enemy = w.nations[tag];
            if (enemy && activeTags.has(tag)) addWar(w, y, enemy, wars);
        }
    }
    return true;
}
export function influence(w: World, a: string, b: string): boolean {
    return influenceIndexed(w, a, b, landIndexes(w).activeTags, new Set(w.wars));
}
export function dailyPolitics(w: World) {
    const nations = Object.values(w.nations).sort((a, b) => a.tag.localeCompare(b.tag));
    const { owned, activeTags } = landIndexes(w);
    const wars = new Set(w.wars);
    const activeNations = nations.filter((n) => activeTags.has(n.tag));
    for (const n of activeNations) {
        const domestic = n.spies[n.tag] ?? 0;
        n.dissent = clamp(n.dissent - domestic * 0.02);
        n.unity = clamp(n.unity + domestic * 0.01 - n.dissent * 0.005);
        n.neutrality = clamp(n.neutrality - 0.01);
        let target: Nation | undefined;
        const foes = enemies(wars, n.tag);
        const espionage = Math.max(0, n.leadership * leadershipShare(n, 'espionage')) * 0.02;
        n.spies[n.tag] = clamp(domestic + espionage / 2, 0, 10);
        for (const t of activeNations) {
            if (t.tag === n.tag || allies(n, t)) continue;
            if (!target || (n.relations[t.tag] ?? 0) < (n.relations[target.tag] ?? 0)) target = t;
        }
        if (target) n.spies[target.tag] = clamp((n.spies[target.tag] ?? 0) + espionage / 2, 0, 10);
        for (const tag of foes) {
            const t = w.nations[tag];
            if (!t || !activeTags.has(tag) || allies(n, t)) continue;
            const net = Math.max(0, (n.spies[tag] ?? 0) - (t.spies[tag] ?? 0));
            t.unity = clamp(t.unity - net * 0.01);
        }
    }
    for (const n of nations) {
        const lands = owned.get(n.tag) ?? [];
        const foes = enemies(wars, n.tag);
        if (!foes.size || !lands.length) continue;
        let total = 0,
            lostVP = 0,
            lostCount = 0;
        const occupiers = new Map<string, number>();
        for (const p of lands) {
            const vp = Math.max(0, p.vp);
            total += vp;
            if (foes.has(p.controller)) {
                lostVP += vp;
                lostCount++;
                occupiers.set(p.controller, (occupiers.get(p.controller) ?? 0) + 1);
            }
        }
        if (
            !lostCount ||
            (total > 0 ? lostVP / total < Math.max(0.1, n.unity / 100) : lostCount !== lands.length)
        )
            continue;
        const victor = [...occupiers.keys()]
            .sort()
            .sort((a, b) => occupiers.get(b)! - occupiers.get(a)!)[0];
        for (const p of lands) {
            const next = occupiers.has(p.controller) ? p.controller : victor;
            if (next !== p.controller) releaseSiteCommitments(w, p, p.controller);
            p.owner = next;
            p.controller = p.owner;
            append(owned, p.owner, p);
        }
        owned.delete(n.tag);
        for (const u of w.units) if (u.tag === n.tag) applyPersonnelDamage(w, u, 100, 'surrender');
        w.units = w.units.filter((u) => u.tag !== n.tag);
        for (const k of wars) if (k.split(':').includes(n.tag)) wars.delete(k);
        w.wars = [...wars];
        n.faction = '';
        for (const j of [...n.production]) cancelProduction(n, j.id);
        n.resources.manpower = 0;
        clearResearchGoals(w, n.tag);
        reconcilePlanOrders(w);
        w.log.push(n.tag + ' surrendered to ' + victor);
    }
}

// A reverse multi-source search finds the nearest enemy frontier through friendly
// land. Each province is visited at most once per nation, rather than running a
// full pathfinder for every failed target and every idle division.
function frontierRoutes(
    n: Nation,
    foes: Set<string>,
    controlled: Map<string, Province[]>,
    provinces: Map<number, Province>,
    incoming: Map<number, number[]>,
    nations: Record<string, Nation>,
) {
    const friendly = (p: Province) =>
        p.controller === n.tag ||
        (!foes.has(p.controller) && !!nations[p.controller] && allies(n, nations[p.controller]));
    const next = new Map<number, number>(),
        distance = new Map<number, number>();
    const queue: number[] = [];
    const goals = [...foes].flatMap((tag) => controlled.get(tag) ?? []).sort((a, b) => a.id - b.id);
    for (const p of goals) {
        if (nations[p.controller] && allies(n, nations[p.controller])) continue;
        distance.set(p.id, 0);
        queue.push(p.id);
    }
    for (let i = 0; i < queue.length; i++) {
        const id = queue[i];
        for (const from of incoming.get(id) ?? []) {
            const p = provinces.get(from)!;
            if (distance.has(from) || !friendly(p)) continue;
            next.set(from, id);
            distance.set(from, distance.get(id)! + 1);
            queue.push(from);
        }
    }
    return { next, distance };
}
export function dailyAI(w: World) {
    const { controlled, home, activeTags } = landIndexes(w);
    const wars = new Set(w.wars);
    const nations = Object.values(w.nations).sort((a, b) => a.tag.localeCompare(b.tag));
    const activeNations = nations.filter((n) => activeTags.has(n.tag));
    const provinces = new Map<number, Province>(),
        incoming = new Map<number, number[]>();
    for (const p of w.provinces) if (p.terrain !== 'sea') provinces.set(p.id, p);
    for (const p of provinces.values())
        for (const id of p.neighbors) {
            if (provinces.has(id)) append(incoming, id, p.id);
        }
    for (const neighbors of incoming.values()) neighbors.sort((a, b) => a - b);
    const idle = new Map<string, Unit[]>();
    const formations = new Map<string, Unit[]>();
    for (const u of w.units) append(formations, u.tag, u);
    for (const u of w.units)
        if (
            u.kind === 'land' &&
            !u.order.length &&
            !missionOf(u) &&
            (!u.command || u.command.authority.kind === 'ai') &&
            u.organization >= 20 &&
            u.strength > 0
        )
            append(idle, u.tag, u);
    for (const n of activeNations) {
        const foes = enemies(wars, n.tag);
        if (n.ai && n.tag !== w.player && foes.size) {
            n.laws.mobilization = 'mobilized';
            if (['volunteer', 'one-year'].includes(n.laws.conscription))
                n.laws.conscription = 'two-year';
        }
        const lands = home.get(n.tag) ?? [];
        if (n.industry) dailyIndustrialAI(w, n, lands, formations.get(n.tag) ?? [], foes.size > 0);
        if (!n.ai || n.tag === w.player) continue;
        const units = idle.get(n.tag) ?? [];
        if (units.length && foes.size) {
            const { next, distance } = frontierRoutes(
                n,
                foes,
                controlled,
                provinces,
                incoming,
                w.nations,
            );
            for (const u of units) {
                if (u.strength < 50 || (n.resources.manpower === 0 && u.strength < 75)) continue;
                const p = provinces.get(u.province);
                if (!p) continue;
                let step = next.get(p.id);
                // Stranded units may start outside friendly control: only step to an
                // adjacent reachable province, not through neutral territory.
                if (step === undefined) {
                    for (const id of p.neighbors) {
                        if (id === p.id || !distance.has(id)) continue;
                        if (
                            step === undefined ||
                            distance.get(id)! < distance.get(step)! ||
                            (distance.get(id) === distance.get(step) && id < step)
                        )
                            step = id;
                    }
                }
                const route: number[] = [];
                while (step !== undefined) {
                    route.push(step);
                    step = next.get(step);
                }
                if (route.length && route[route.length - 1] !== p.id) {
                    issueMovementRoute(w, n.tag, u.id, route, { kind: 'ai' });
                }
            }
        }
        if (Math.floor(w.hour / 24) % 7 === 0 && n.resources.money >= 2) {
            let friend: Nation | undefined;
            for (const t of activeNations) {
                if (
                    t.tag === n.tag ||
                    wars.has(key(n.tag, t.tag)) ||
                    allies(n, t) ||
                    (hasFaction(n) && hasFaction(t)) ||
                    (n.relations[t.tag] ?? 0) <= 0
                )
                    continue;
                if (!friend || (n.relations[t.tag] ?? 0) > (n.relations[friend.tag] ?? 0))
                    friend = t;
            }
            if (friend) influenceIndexed(w, n.tag, friend.tag, activeTags, wars);
        }
    }
}
