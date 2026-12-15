import type { Unit, World } from '../types';

/** Physical HQs represent group ownership. The hierarchy cannot issue orders. */
export function ownCommandGroup(w: World, tag: string, id: number): Unit | undefined {
    return w.units.find((u) => u.id === id && u.tag === tag && u.kind === 'hq' && u.strength > 0);
}
export function belongsToGroup(
    w: World,
    unit: Unit,
    groupId: number,
    byId = new Map(w.units.map((u) => [u.id, u])),
): boolean {
    if (unit.kind !== 'land' || unit.strength <= 0) return false;
    const seen = new Set([unit.id]);
    let id = unit.parent;
    while (id !== null && !seen.has(id)) {
        const parent = byId.get(id);
        if (!parent || parent.kind !== 'hq' || parent.tag !== unit.tag || parent.strength <= 0)
            return false;
        if (id === groupId) return true;
        seen.add(id);
        id = parent.parent;
    }
    return false;
}
