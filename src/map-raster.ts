import type { MapData, MapRaster } from './game';

/** Decode generated maps without storing millions of JSON integers. */
export function decodeMapData(
    data: Omit<MapData, 'raster'> & {
        raster?: MapRaster | { width: number; height: number; runs: number[] };
    },
): MapData {
    const raster = data.raster;
    if (!raster || !('runs' in raster)) return { ...data, raster };
    const { width, height, runs } = raster;
    if (
        !Number.isInteger(width) ||
        !Number.isInteger(height) ||
        width <= 0 ||
        height <= 0 ||
        width * height > 64_000_000 ||
        !Array.isArray(runs) ||
        runs.length % 2 !== 0
    )
        throw new Error('Invalid map raster');
    const ids = new Int32Array(width * height);
    const known = new Set(data.provinces.map((p) => p.id));
    let offset = 0;
    for (let i = 0; i < runs.length; i += 2) {
        const id = runs[i],
            count = runs[i + 1];
        if (!known.has(id) || !Number.isInteger(count) || count <= 0 || offset + count > ids.length)
            throw new Error('Invalid map raster run');
        ids.fill(id, offset, offset + count);
        offset += count;
    }
    if (offset !== ids.length) throw new Error('Incomplete map raster');
    return { ...data, raster: { width, height, ids } };
}

export const MAP_WIDTH = 1440;
export const MAP_HEIGHT = 600;
// Place the map seam in the North Pacific, not through eastern Siberia.
// Only rendering changes: simulation longitude and adjacency stay geographic.
export const WEST_LONGITUDE = -160;
export const wrap = (value: number, size: number) => ((value % size) + size) % size;
export const mapX = (longitude: number) => wrap(longitude - WEST_LONGITUDE, 360) * 4;
export const mapY = (latitude: number) => (84 - latitude) * 4;
export const longitudeAt = (x: number) => wrap(x / 4 + WEST_LONGITUDE + 180, 360) - 180;
export function rasterColumn(displayX: number, width: number) {
    return Math.min(
        width - 1,
        Math.floor(wrap(displayX / MAP_WIDTH + (WEST_LONGITUDE + 180) / 360, 1) * width),
    );
}
