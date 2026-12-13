import type { MapRaster } from './game';
import type { World } from './types';
import { MAP_WIDTH as W, MAP_HEIGHT as H } from './map-raster';
import {
    AtlasSurface,
    ATLAS_COLS,
    ATLAS_ROWS,
    ATLAS_TILE,
    ATLAS_LEVELS,
    ATLAS_BUDGET,
    ATLAS_STRIDES,
    ATLAS_HEIGHT_LIMIT,
    HEIGHT_SCALE,
    COAST_BYTES,
    geometryIdentity,
    levelCounts,
    type AtlasManifest,
    type AtlasAsset,
} from './atlas-surface';

export type RiverLines = number[][][];
export interface AtlasAssets {
    manifest: AtlasManifest;
    surface: AtlasSurface;
    paint: Uint8Array;
    lookup: Uint8Array;
    patterns: Uint8Array;
    rivers: RiverLines;
}
const digestPattern = /^[0-9a-f]{64}$/;
export function validateAtlasManifest(m: AtlasManifest) {
    if (
        !m ||
        m.version !== 1 ||
        m.source !== 'fallback' ||
        m.raster?.width !== 3600 ||
        m.raster?.height !== 1500 ||
        !digestPattern.test(m.raster.sha256) ||
        !digestPattern.test(m.raster.geometrySha256) ||
        !digestPattern.test(m.inputs?.map) ||
        !digestPattern.test(m.inputs?.elevation) ||
        !digestPattern.test(m.inputs?.rivers) ||
        m.conventions?.heightScale !== HEIGHT_SCALE ||
        m.conventions?.style !== 'sculpted-v2' ||
        m.conventions?.diagonal !== 'top-right to bottom-left' ||
        m.conventions?.uv !== 'x/1440,1-y/600' ||
        m.conventions?.bounds?.join(',') !== [0, 0, W, H].join(',')
    )
        throw Error('Invalid Strategic Atlas identity or conventions');
    const p = m.patterns;
    if (
        !p ||
        p.subcells !== 8 ||
        !Number.isInteger(p.tilesPerRow) ||
        p.tilesPerRow < 1 ||
        p.tilesPerRow > 512 ||
        p.width !== p.tilesPerRow * 8 ||
        !Number.isInteger(p.count) ||
        p.count < 1 ||
        p.height !== Math.ceil(p.count / p.tilesPerRow) * 8 ||
        p.height > 4096
    )
        throw Error('Invalid categorical atlas dimensions');
    const sizes = {
        height: (W + 1) * (H + 1) * 2,
        coast: COAST_BYTES * ATLAS_LEVELS.length,
        paint: W * H * 4,
        lookup: m.raster.width * m.raster.height * 4,
        patterns: p.width * p.height,
    };
    for (const [name, size] of Object.entries(sizes) as [keyof typeof sizes, number][]) {
        const a = m.assets?.[name];
        if (
            !a ||
            a.rawBytes !== size ||
            !Number.isInteger(a.bytes) ||
            a.bytes < 18 ||
            a.bytes > size + 65536 ||
            !digestPattern.test(a.sha256)
        )
            throw Error('Invalid atlas asset metadata: ' + name);
    }
    if (!Array.isArray(m.chunks) || m.chunks.length !== ATLAS_COLS * ATLAS_ROWS)
        throw Error('Incomplete atlas chunks');
    const totals = { strategic: 0, operational: 0, tactical: 0 };
    for (let i = 0; i < m.chunks.length; i++) {
        const c = m.chunks[i],
            x = i % ATLAS_COLS,
            y = Math.floor(i / ATLAS_COLS);
        const bounds = [x * ATLAS_TILE, y * ATLAS_TILE, (x + 1) * ATLAS_TILE, (y + 1) * ATLAS_TILE];
        if (c.x !== x || c.y !== y || c.bounds?.join(',') !== bounds.join(','))
            throw Error('Invalid chunk bounds');
        let previous = 12;
        for (const lod of ATLAS_LEVELS) {
            const l = c.levels?.[lod];
            if (
                !l ||
                !ATLAS_STRIDES.includes(l.stride) ||
                l.stride > previous ||
                (lod === 'strategic' && l.stride !== 12) ||
                (lod === 'operational' && l.stride === 1) ||
                !digestPattern.test(l.sha256)
            )
                throw Error('Invalid chunk LOD');
            const expected = levelCounts(c.bounds, l.stride);
            if (
                l.vertices !== expected.vertices ||
                l.triangles !== expected.triangles ||
                l.bytes !== expected.bytes
            )
                throw Error('Invalid chunk counts');
            previous = l.stride;
            totals[lod] += l.triangles;
        }
    }
    for (const lod of ATLAS_LEVELS)
        if (totals[lod] !== m.totals?.[lod] || totals[lod] > ATLAS_BUDGET[lod])
            throw Error('Atlas triangle budget exceeded');
    return m;
}
async function sha256(bytes: ArrayBuffer) {
    if (!globalThis.crypto?.subtle)
        throw Error('Atlas verification requires a secure browser context');
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
        b.toString(16).padStart(2, '0'),
    ).join('');
}
async function getBytes(path: string, signal?: AbortSignal) {
    const response = await fetch(path, { signal });
    if (!response.ok) throw Error(path + ': ' + response.status);
    return response.arrayBuffer();
}
async function checkedAsset(name: string, asset: AtlasAsset, signal?: AbortSignal) {
    const compressed = await getBytes('/atlas/' + name + '.bin', signal);
    if (compressed.byteLength !== asset.bytes || (await sha256(compressed)) !== asset.sha256)
        throw Error('Atlas asset checksum mismatch: ' + name);
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
    const reader = stream.getReader();
    const result = new Uint8Array(asset.rawBytes);
    let offset = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (offset + value.length > result.length)
                throw Error('Atlas decompression size exceeded: ' + name);
            result.set(value, offset);
            offset += value.length;
        }
    } finally {
        await reader.cancel();
    }
    if (offset !== result.length) throw Error('Atlas asset truncated: ' + name);
    return result;
}
function validateRivers(data: unknown): RiverLines {
    if (
        !Array.isArray(data) ||
        data.some(
            (line) =>
                !Array.isArray(line) ||
                line.length < 2 ||
                line.some(
                    (p) =>
                        !Array.isArray(p) ||
                        p.length !== 2 ||
                        !Number.isFinite(p[0]) ||
                        !Number.isFinite(p[1]) ||
                        Math.abs(p[0]) > 180 ||
                        Math.abs(p[1]) > 90,
                ),
        )
    )
        throw Error('Invalid atlas rivers');
    return data as RiverLines;
}
export async function loadAtlas(
    world: World,
    raster: MapRaster,
    signal?: AbortSignal,
): Promise<AtlasAssets> {
    if (world.mapSource && world.mapSource !== 'fallback')
        throw Error('Imported geography uses the compatible flat renderer');
    const response = await fetch('/atlas/manifest.json', { signal });
    if (!response.ok) throw Error('Strategic Atlas manifest unavailable');
    const manifestBytes = await response.arrayBuffer();
    const expected = new TextDecoder()
        .decode(await getBytes('/atlas/manifest.sha256', signal))
        .trim();
    if ((await sha256(manifestBytes)) !== expected) throw Error('Atlas manifest checksum mismatch');
    const manifest = validateAtlasManifest(
        JSON.parse(new TextDecoder().decode(manifestBytes)) as AtlasManifest,
    );
    if (
        raster.width !== manifest.raster.width ||
        raster.height !== manifest.raster.height ||
        raster.ids.length !== raster.width * raster.height
    )
        throw Error('Atlas does not match map dimensions');
    // Canonical source is validated before allocating any second GL context.
    const rawIds = new ArrayBuffer(raster.ids.length * 4),
        idView = new DataView(rawIds);
    for (let i = 0; i < raster.ids.length; i++) idView.setInt32(i * 4, raster.ids[i], true);
    const identity = new TextEncoder().encode(geometryIdentity(world.provinces));
    const [rasterHash, geometryHash] = await Promise.all([sha256(rawIds), sha256(identity.buffer)]);
    if (rasterHash !== manifest.raster.sha256 || geometryHash !== manifest.raster.geometrySha256)
        throw Error('Atlas does not match canonical map identity');
    const [height, coast, paint, lookup, patterns, riverBytes] = await Promise.all([
        checkedAsset('height', manifest.assets.height, signal),
        checkedAsset('coast', manifest.assets.coast, signal),
        checkedAsset('paint', manifest.assets.paint, signal),
        checkedAsset('lookup', manifest.assets.lookup, signal),
        checkedAsset('patterns', manifest.assets.patterns, signal),
        getBytes('/rivers.json', signal),
    ]);
    if ((await sha256(riverBytes)) !== manifest.inputs.rivers)
        throw Error('Atlas rivers checksum mismatch');
    const rivers = validateRivers(JSON.parse(new TextDecoder().decode(riverBytes)));
    const heights = new Uint16Array(height.length / 2),
        view = new DataView(height.buffer);
    for (let i = 0; i < heights.length; i++) {
        heights[i] = view.getUint16(i * 2, true);
        if (heights[i] > ATLAS_HEIGHT_LIMIT * HEIGHT_SCALE)
            throw Error('Out-of-range atlas height');
    }
    for (let y = 0; y <= H; y++)
        if (heights[y * (W + 1)] !== heights[y * (W + 1) + W])
            throw Error('Atlas periodic seam mismatch');
    for (let i = 0; i < lookup.length; i += 4) {
        const index = lookup[i] + lookup[i + 1] * 256 + lookup[i + 2] * 65536;
        if (index >= manifest.patterns.count || (lookup[i + 3] !== 0 && lookup[i + 3] !== 255))
            throw Error('Invalid atlas categorical lookup');
    }
    for (const slot of patterns) if (slot > 8) throw Error('Invalid atlas neighbor slot');
    return {
        manifest,
        surface: new AtlasSurface(heights, manifest.chunks, coast),
        paint,
        lookup,
        patterns,
        rivers,
    };
}
