import type { Province } from '../types';

/** Inclusive shortest route, with all starts seeded and numeric ID tie-breaking. */
export function orderedRoute(
    provinces: ReadonlyMap<number, Province>,
    starts: readonly number[],
    goals: ReadonlySet<number>,
    allowed: (province: Province, from: number) => boolean,
    orderedNeighbors?: ReadonlyMap<number, readonly number[]>,
): number[] | undefined {
    if (!starts.length || !goals.size) return;
    const queue = [...starts].sort((a, b) => a - b);
    const previous = new Map(queue.map((id) => [id, id]));
    let goal = queue.find((id) => goals.has(id));
    for (let i = 0; i < queue.length && goal === undefined; i++) {
        const id = queue[i];
        const neighbors = orderedNeighbors
            ? (orderedNeighbors.get(id) ?? [])
            : [...(provinces.get(id)?.neighbors ?? [])].sort((a, b) => a - b);
        for (const neighbor of neighbors) {
            const p = provinces.get(neighbor);
            if (!p || previous.has(neighbor) || !allowed(p, id)) continue;
            previous.set(neighbor, id);
            queue.push(neighbor);
            if (goal === undefined && goals.has(neighbor)) goal = neighbor;
        }
    }
    if (goal === undefined) return;
    const path = [goal];
    let parent = previous.get(goal);
    while (parent !== undefined && parent !== path.at(-1)) {
        path.push(parent);
        parent = previous.get(parent);
    }
    return path.reverse();
}
