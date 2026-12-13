import type { MapData } from './game';
import type { Province, MapProvince, Resource, Terrain, Unit } from './types';

// Schema 1 from scripts/import-hoi3.py. The raster contains big-endian
// 24-bit province IDs, not the original HOI3 definition colours.
// History is a dated snapshot; terrain and special adjacency rules are
// partial approximations (no terrain bitmap or canal permissions).
// Missing water metadata must not turn every unowned province into sea.
type Obj = Record<string, unknown>;
const object = (v: unknown): Obj =>
    v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
const num = (v: unknown, fallback = 0): number => {
    if (typeof v !== 'number' && (typeof v !== 'string' || !v.trim())) return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
};
const idOf = (v: unknown): number => {
    const n = num(v, -1);
    return Number.isInteger(n) && n > 0 && n < 0x1000000 ? n : -1;
};
const tagOf = (v: unknown): string =>
    typeof v === 'string' && /^[A-Z0-9]{3}$/.test(v) && !['---', 'XXX', 'REB'].includes(v) ? v : '';
const nonnegative = (v: unknown): number => Math.max(0, num(v));
const level = (v: unknown): number => Math.min(10, nonnegative(v));
const pairs = (v: unknown): [unknown, unknown][] =>
    Array.isArray(v)
        ? v.filter((x): x is [unknown, unknown] => Array.isArray(x) && x.length === 2)
        : [];
const values = (v: unknown): unknown[] =>
    pairs(v)
        .filter(([k]) => k === null)
        .map(([, value]) => value);
const rule = (v: unknown, key: string): unknown => pairs(v).find(([k]) => k === key)?.[1];
function terrainOf(v: unknown): Terrain | undefined {
    switch (typeof v === 'string' ? v.toLowerCase().trim() : '') {
        case 'plains':
        case 'plain':
        case 'grassland':
            return 'plains';
        case 'forest':
        case 'woods':
            return 'forest';
        case 'mountain':
        case 'mountains':
        case 'hills':
        case 'hill':
            return 'mountain';
        case 'urban':
        case 'city':
            return 'urban';
        case 'desert':
            return 'desert';
        case 'jungle':
            return 'jungle';
        case 'marsh':
        case 'swamp':
        case 'wetlands':
            return 'marsh';
        case 'sea':
        case 'ocean':
        case 'water':
        case 'lake':
            return 'sea';
        case 'arctic':
        case 'tundra':
            return 'plains';
        default:
            return undefined;
    }
}
function terrainOverrides(rules: unknown): Map<number, Terrain> {
    const out = new Map<number, Terrain>();
    function visit(block: unknown) {
        for (const [k, v] of pairs(block)) {
            if (!Array.isArray(v)) continue;
            const t = terrainOf(k);
            if (t)
                for (const value of values(rule(v, 'terrain_override'))) {
                    const id = idOf(value);
                    if (id > 0) out.set(id, t);
                }
            visit(v);
        }
    }
    visit(rules);
    return out;
}
async function decodeRaster(
    blob: Blob,
    width: number,
    height: number,
    known: Set<number>,
): Promise<Int32Array> {
    // Avoid embedded colour-profile conversion, alpha premultiplication and scaling.
    const bitmap = await createImageBitmap(blob, {
        colorSpaceConversion: 'none',
        premultiplyAlpha: 'none',
    });
    try {
        if (bitmap.width !== width || bitmap.height !== height)
            throw Error('Local map raster dimensions differ');
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw Error('Canvas 2D unavailable');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bitmap, 0, 0);
        const rgba = ctx.getImageData(0, 0, width, height).data;
        const ids = new Int32Array(width * height);
        for (let i = 0, j = 0; i < ids.length; i++, j += 4) {
            const id = (rgba[j] << 16) | (rgba[j + 1] << 8) | rgba[j + 2];
            ids[i] = rgba[j + 3] === 255 && known.has(id) ? id : -1;
        }
        return ids;
    } finally {
        bitmap.close();
    }
}

const brigadeKinds: Record<Unit['kind'], readonly string[]> = {
    land: [
        'infantry',
        'armor',
        'motorized',
        'artillery',
        'militia',
        'mountain',
        'engineer',
        'anti_tank',
        'cavalry',
        'paratrooper',
        'marine',
    ],
    air: ['fighter', 'bomber'],
    naval: ['destroyer', 'cruiser', 'battleship', 'submarine'],
    hq: ['hq'],
};
const bounded = (v: unknown, fallback: number) => Math.min(100, Math.max(0, num(v, fallback)));
export function importedUnits(
    value: unknown,
    provinces: ReadonlyMap<number, Province>,
    capitals: Record<string, number>,
): Unit[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const result: Unit[] = [];
    const accepted = new Map<number, Unit>();
    for (const raw of value) {
        const u = object(raw),
            id = idOf(u.id),
            province = idOf(u.province),
            tag = tagOf(u.tag);
        const kind = u.kind;
        if (kind !== 'land' && kind !== 'air' && kind !== 'naval' && kind !== 'hq') continue;
        const p = provinces.get(province);
        if (
            id <= 0 ||
            accepted.has(id) ||
            !tag ||
            !Object.prototype.hasOwnProperty.call(capitals, tag) ||
            !p
        )
            continue;
        if ((kind === 'land' || kind === 'hq') && p.terrain === 'sea') continue;
        if (kind === 'air' && p.terrain === 'sea') continue;
        if (kind === 'naval' && p.terrain !== 'sea' && p.port <= 0) continue;
        const brigades = Array.isArray(u.brigades)
            ? u.brigades.filter(
                  (b): b is string => typeof b === 'string' && brigadeKinds[kind].includes(b),
              )
            : [];
        if (!brigades.length) continue;
        // Importer emits parents before children; only existing same-country HQ
        // references are accepted, preventing dangling links and cycles.
        const parent = accepted.get(idOf(u.parent));
        const unit: Unit = {
            id,
            tag,
            province,
            kind,
            brigades,
            name: typeof u.name === 'string' && u.name.trim() ? u.name : kind,
            strength: bounded(u.strength, 100),
            organization: bounded(u.organization, 100),
            supply: bounded(u.supply, 100),
            fuel: bounded(u.fuel, 100),
            experience: bounded(u.experience, 0),
            order: [],
            progress: 0,
            parent: parent?.tag === tag && parent.kind === 'hq' ? parent.id : null,
        };
        accepted.set(id, unit);
        result.push(unit);
    }
    return result;
}
function snapshotDate(value: unknown): string | undefined {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
    const time = Date.parse(value + 'T00:00:00Z');
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
        ? value
        : undefined;
}
export async function loadLocalMap(): Promise<
    (MapData & { initialUnits?: Unit[]; date?: string }) | null
> {
    try {
        // Check metadata first; a static server may return index.html for missing files.
        const response = await fetch('/local/map.json');
        if (!response.ok) return null;
        const data = object(await response.json());
        const width = num(data.width),
            height = num(data.height);
        if (
            data.schema !== 1 ||
            !Number.isInteger(width) ||
            !Number.isInteger(height) ||
            width <= 0 ||
            height <= 0 ||
            width * height > 64_000_000 ||
            !Array.isArray(data.provinces)
        )
            return null;

        const raw = new Map<number, Obj>();
        for (const item of data.provinces) {
            const p = object(item),
                id = idOf(p.id);
            if (id > 0 && !raw.has(id)) raw.set(id, p);
        }
        if (!raw.size) return null;

        // HOI3 commonly uses a scalar first-sea ID. Also accept explicit ID
        // lists; do not treat an explicit list as a numeric boundary.
        const seaRule = rule(data.mapRules, 'sea_starts');
        const seaStart = idOf(seaRule);
        const water = new Set(
            [...values(seaRule), ...values(rule(data.mapRules, 'lakes'))]
                .map(idOf)
                .filter((id) => id > 0),
        );
        const overrides = terrainOverrides(data.terrainRules);
        const provinces: MapProvince[] = [];
        for (const [id, p] of raw) {
            const h = object(p.history);
            const c = Array.isArray(p.centroid) ? p.centroid : [];
            const cx = num(c[0], -1),
                cy = num(c[1], -1);
            // Definitions that do not occupy any pixel cannot be placed or selected.
            if (cx < 0 || cx >= width || cy < 0 || cy >= height || num(p.pixels, 1) <= 0) continue;
            const owner = tagOf(h.owner);
            const controller = tagOf(h.controller) || owner;
            const explicit = terrainOf(h.terrain) ?? terrainOf(p.terrain) ?? overrides.get(id);
            const landHistory = !!(
                owner ||
                controller ||
                (explicit && explicit !== 'sea') ||
                [
                    'ic',
                    'industry',
                    'infra',
                    'infrastructure',
                    'points',
                    'manpower',
                    'naval_base',
                    'air_base',
                ].some((k) => nonnegative(h[k]) > 0)
            );
            const sea =
                explicit === 'sea' ||
                (!landHistory && (water.has(id) || (seaStart > 0 && id >= seaStart)));
            const resources: Partial<Record<Resource, number>> = {};
            for (const [target, aliases] of [
                ['energy', ['energy']],
                ['metal', ['metal']],
                ['rares', ['rare_materials', 'rares']],
                ['oil', ['crude_oil', 'oil']],
                ['manpower', ['manpower']],
                ['fuel', ['fuel']],
                ['supplies', ['supplies']],
                ['money', ['money']],
            ] as const) {
                const value = aliases.map((key) => h[key]).find((v) => v !== undefined);
                if (value !== undefined) resources[target] = nonnegative(value);
            }
            provinces.push({
                id,
                name: typeof p.name === 'string' && p.name.trim() ? p.name : String(id),
                owner: sea ? '' : owner,
                controller: sea ? '' : controller,
                terrain: sea ? 'sea' : (explicit ?? 'plains'),
                x: (cx / width) * 360 - 180,
                y: 84 - (cy / height) * 150,
                neighbors: [],
                ic: nonnegative(h.industry ?? h.ic),
                vp: nonnegative(h.points ?? h.victory_points ?? h.vp),
                infrastructure: sea ? 0 : level(h.infra ?? h.infrastructure) * 10,
                port: level(h.naval_base ?? h.port),
                airbase: level(h.air_base ?? h.airbase),
                fort: level(h.land_fort ?? h.fort),
                resources,
                supply: 0,
            });
        }
        const byId = new Map(provinces.map((p) => [p.id, p]));
        const edges = new Map(provinces.map((p) => [p.id, new Set<number>()]));
        function link(a: number, b: number, enabled = true) {
            if (a === b || !byId.has(a) || !byId.has(b)) return;
            if (enabled) {
                edges.get(a)!.add(b);
                edges.get(b)!.add(a);
            } else {
                edges.get(a)!.delete(b);
                edges.get(b)!.delete(a);
            }
        }
        for (const p of provinces) {
            const n = raw.get(p.id)?.neighbors;
            if (Array.isArray(n)) for (const v of n) link(p.id, idOf(v));
        }
        if (Array.isArray(data.specialAdjacencyRows))
            for (const row of data.specialAdjacencyRows) {
                if (!Array.isArray(row)) continue;
                const a = idOf(row[0]),
                    b = idOf(row[1]),
                    kind = String(row[2] ?? '')
                        .trim()
                        .toLowerCase();
                if (kind === 'impassable') link(a, b, false);
                else if (['land', 'sea', 'strait', 'river', 'canal'].includes(kind)) link(a, b);
            }
        for (const p of provinces) p.neighbors = [...edges.get(p.id)!].sort((a, b) => a - b);

        const names: Record<string, string> = {},
            capitals: Record<string, number> = {};
        const owned = new Map<string, MapProvince[]>();
        for (const p of provinces)
            if (p.owner && p.terrain !== 'sea') {
                const list = owned.get(p.owner) ?? [];
                list.push(p);
                owned.set(p.owner, list);
            }
        const countries = object(data.countries);
        for (const [tag, country] of Object.entries(countries)) {
            if (!tagOf(tag)) continue;
            const n = object(country);
            names[tag] = typeof n.name === 'string' && n.name.trim() ? n.name : tag;
        }
        // newWorld instantiates every tag in capitals. Do not spawn dormant
        // countries that have no territory; choose an owned fallback if needed.
        for (const [tag, list] of owned) {
            names[tag] ??= tag;
            const declared = byId.get(idOf(object(object(countries[tag]).history).capital));
            const best = list.reduce((a, b) =>
                b.vp > a.vp || (b.vp === a.vp && (b.ic > a.ic || (b.ic === a.ic && b.id < a.id)))
                    ? b
                    : a,
            );
            capitals[tag] =
                declared?.owner === tag && declared.terrain !== 'sea' ? declared.id : best.id;
        }
        if (!Object.keys(capitals).length) return null;

        const image = await fetch('/local/province-ids.png');
        if (!image.ok) return null;
        const ids = await decodeRaster(await image.blob(), width, height, new Set(byId.keys()));
        if (!ids.some((id) => id > 0)) return null;
        return {
            provinces,
            names,
            capitals,
            raster: { width, height, ids },
            source: 'local-hoi3',
            date: snapshotDate(data.date),
            initialUnits: importedUnits(data.initialUnits, byId, capitals),
        };
    } catch {
        // Absent, invalid or undecodable assets leave the built-in map usable.
        return null;
    }
}
