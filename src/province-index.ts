import type { Province, World } from './types';

// Province identity is stable during a campaign; a replacement array gets a new index.
// Live fields stay on the canonical province objects.
const indexes = new WeakMap<Province[], Map<number, Province>>();

export function provinceIndex(w: World): ReadonlyMap<number, Province> {
    let index = indexes.get(w.provinces);
    if (!index || index.size !== w.provinces.length) {
        index = new Map(w.provinces.map((p) => [p.id, p]));
        indexes.set(w.provinces, index);
    }
    return index;
}
