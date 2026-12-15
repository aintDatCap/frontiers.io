import { hasMilitaryAccess } from '../politics/campaign';
import type { Convoy } from '../politics/strategy';
import type { Nation, Province, World } from '../types';

export const convoyDeliveredCapacity = (c: Convoy) =>
    Math.max(0, Math.min(c.delivered, (c.fleet ?? 0) * 2));

/** One directed, capital-connected logistics graph for supplies and replacements.
 * Each reachable province retains its actual chain of delivered convoy links.
 */
export function landSupplyPaths(
    w: World,
    n: Nation,
    provinces: ReadonlyMap<number, Province>,
    convoys: readonly Convoy[],
): Map<number, Convoy[]> {
    const path = new Map<number, Convoy[]>();
    const queue: number[] = [];
    const seed = (id: number, via: Convoy[] = []) => {
        const p = provinces.get(id);
        if (
            !p ||
            p.terrain === 'sea' ||
            path.has(id) ||
            p.infrastructure <= 0 ||
            !hasMilitaryAccess(w, n.tag, p.controller)
        )
            return false;
        path.set(id, via);
        queue.push(id);
        return true;
    };
    seed(n.capital);
    let cursor = 0;
    const spread = () => {
        for (; cursor < queue.length; cursor++)
            for (const id of provinces.get(queue[cursor])!.neighbors)
                seed(id, path.get(queue[cursor])!);
    };
    spread();
    let changed = true;
    while (changed) {
        changed = false;
        for (const c of convoys) {
            const a = provinces.get(c.origin),
                b = provinces.get(c.dest);
            if (
                c.tag !== n.tag ||
                !a ||
                !b ||
                !path.has(a.id) ||
                path.has(b.id) ||
                convoyDeliveredCapacity(c) <= 0 ||
                a.controller !== n.tag ||
                b.controller !== n.tag ||
                a.port <= 0 ||
                b.port <= 0 ||
                c.route.length < 3 ||
                c.route[0] !== a.id ||
                c.route.at(-1) !== b.id ||
                !c.route
                    .slice(1)
                    .every(
                        (id, i) =>
                            provinces.get(c.route[i])?.neighbors.includes(id) &&
                            (id === b.id || provinces.get(id)?.terrain === 'sea'),
                    )
            )
                continue;
            if (seed(b.id, [...path.get(a.id)!, c])) {
                changed = true;
                spread();
            }
        }
    }
    return path;
}
