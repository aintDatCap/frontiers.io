/** Deterministic world assets from the existing geography and approved Blender rules.
 * The categorical atlas stores only neighbor-slot patterns, never country colors. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { decodeMapData, rasterColumn, MAP_WIDTH as W, MAP_HEIGHT as H } from '../src/map-raster';
import { MapBorders } from '../src/map-borders';
import {
    AtlasSurface,
    ATLAS_TILE,
    ATLAS_COLS,
    ATLAS_ROWS,
    ATLAS_BUDGET,
    ATLAS_LEVELS,
    ATLAS_STRIDES,
    HEIGHT_SCALE,
    COAST_BYTES,
    geometryIdentity,
    levelCounts,
    type AtlasChunk,
    type AtlasStride,
    type AtlasManifest,
} from '../src/atlas-surface';

const out = process.argv[2] ?? 'public/atlas';
mkdirSync(out, { recursive: true });
const hash = (data: Buffer | string | Uint8Array) =>
    createHash('sha256').update(data).digest('hex');
const fileHash = (path: string) => hash(readFileSync(path));
const data = decodeMapData(JSON.parse(readFileSync('public/map.json', 'utf8')));
const raster = data.raster!;
const { width, height } = raster;
if (width !== 3600 || height !== 1500) throw Error('Unsupported canonical raster size');
const ids = Int32Array.from(raster.ids);
const display = new Int32Array(width * height);
for (let x = 0; x < width; x++) {
    const source = rasterColumn(((x + 0.5) * W) / width, width);
    for (let y = 0; y < height; y++) display[y * width + x] = ids[y * width + source];
}
const land = new Map(data.provinces.map((p) => [p.id, p.terrain !== 'sea']));
const rawHeight = readFileSync(join(out, 'height.raw')),
    rawPaint = readFileSync(join(out, 'paint.raw'));
if (rawHeight.length !== (W + 1) * (H + 1) * 2 || rawPaint.length !== W * H * 4)
    throw Error('Wrong generated height/paint size');
const heights = new Uint16Array((W + 1) * (H + 1));
for (let i = 0; i < heights.length; i++) heights[i] = rawHeight.readUInt16LE(i * 2);
const sample = (x: number, y: number) => heights[y * (W + 1) + x] / HEIGHT_SCALE;
const chunkInfo: { chunk: AtlasChunk; errors: Map<number, number>; coast: number; land: number }[] =
    [];
for (let y = 0; y < ATLAS_ROWS; y++)
    for (let x = 0; x < ATLAS_COLS; x++) {
        const left = x * ATLAS_TILE,
            top = y * ATLAS_TILE,
            right = left + ATLAS_TILE,
            bottom = top + ATLAS_TILE;
        const bounds: [number, number, number, number] = [left, top, right, bottom];
        const errors = new Map<number, number>();
        let coast = 0,
            landCount = 0;
        for (let j = top; j < bottom; j++)
            for (let i = left; i < right; i++) {
                const ix = Math.floor((i / W) * width),
                    iy = Math.floor((j / H) * height);
                const here = land.get(display[iy * width + ix]);
                if (here) landCount++;
                if (
                    here !== land.get(display[iy * width + Math.min(width - 1, ix + 2)]) ||
                    here !== land.get(display[Math.min(height - 1, iy + 2) * width + ix])
                )
                    coast++;
            }
        for (const stride of ATLAS_STRIDES) {
            let sum = 0,
                max = 0;
            for (let j = top; j < bottom; j++)
                for (let i = left; i < right; i++) {
                    const a = left + Math.floor((i - left) / stride) * stride,
                        b = top + Math.floor((j - top) / stride) * stride;
                    const fx = (i - a) / stride,
                        fy = (j - b) / stride;
                    const A = sample(a, b),
                        B = sample(a + stride, b),
                        C = sample(a, b + stride),
                        D = sample(a + stride, b + stride);
                    const h =
                        fx + fy <= 1
                            ? A + (B - A) * fx + (C - A) * fy
                            : D + (C - D) * (1 - fx) + (B - D) * (1 - fy);
                    const error = Math.abs(h - sample(i, j));
                    sum += error * error;
                    max = Math.max(max, error);
                }
            errors.set(stride, Math.sqrt(sum / (ATLAS_TILE * ATLAS_TILE)) + 0.35 * max);
        }
        const coarse = { stride: 12 as const, ...levelCounts(bounds, 12), sha256: '' };
        chunkInfo.push({
            chunk: {
                x,
                y,
                bounds,
                levels: {
                    strategic: { ...coarse },
                    operational: { ...coarse },
                    tactical: { ...coarse },
                },
            },
            errors,
            coast,
            land: landCount,
        });
    }
const chunks = chunkInfo.map((v) => v.chunk);
for (const lod of ['operational', 'tactical'] as const) {
    const previous = lod === 'operational' ? 'strategic' : 'operational';
    for (const c of chunks) c.levels[lod] = { ...c.levels[previous] };
    let total = chunks.reduce((s, c) => s + c.levels[lod].triangles, 0);
    for (;;) {
        let best:
            { chunk: AtlasChunk; stride: AtlasStride; priority: number; cost: number } | undefined;
        for (const v of chunkInfo) {
            const from = v.chunk.levels[lod].stride;
            const next = ATLAS_STRIDES[ATLAS_STRIDES.indexOf(from) + 1];
            if (!next || (lod === 'operational' && next === 1)) continue;
            const cost =
                levelCounts(v.chunk.bounds, next).triangles - v.chunk.levels[lod].triangles;
            if (total + cost > ATLAS_BUDGET[lod]) continue;
            const benefit =
                v.errors.get(from)! -
                v.errors.get(next)! +
                (v.coast / 3600) * 0.35 +
                (v.land / 3600) * 0.018;
            if (benefit < 0.002) continue;
            const priority = benefit / Math.sqrt(cost);
            if (!best || priority > best.priority)
                best = { chunk: v.chunk, stride: next, priority, cost };
        }
        if (!best) break;
        best.chunk.levels[lod] = {
            stride: best.stride,
            ...levelCounts(best.chunk.bounds, best.stride),
            sha256: '',
        };
        total += best.cost;
    }
}
const coast = Buffer.alloc(COAST_BYTES * ATLAS_LEVELS.length);
const surface = new AtlasSurface(heights, chunks, coast);
// Integral image of canonical water, padded for neighboring categorical slots.
const pitch = width + 1;
const wet = new Uint32Array(pitch * (height + 1));
for (let y = 0; y < height; y++) {
    let sum = 0;
    for (let x = 0; x < width; x++) {
        sum += land.get(display[y * width + x]) ? 0 : 1;
        wet[(y + 1) * pitch + x + 1] = wet[y * pitch + x + 1] + sum;
    }
}
const hasWater = (x: number, y: number, r: number, b: number) => {
    const l = Math.max(0, Math.floor((x * width) / W) - 1),
        t = Math.max(0, Math.floor((y * height) / H) - 1);
    const R = Math.min(width, Math.ceil((r * width) / W) + 1),
        B = Math.min(height, Math.ceil((b * height) / H) + 1);
    return wet[B * pitch + R] - wet[B * pitch + l] - wet[t * pitch + R] + wet[t * pitch + l] > 0;
};
for (const c of chunks)
    for (const lod of ATLAS_LEVELS) {
        const [l, t, r, b] = c.bounds,
            step = c.levels[lod].stride;
        for (let y = t; y < b; y += step)
            for (let x = l; x < r; x += step) {
                if (!hasWater(x, y, x + step, y + step)) continue;
                for (const [X, Y] of [
                    [x, y],
                    [x + step, y],
                    [x, y + step],
                    [x + step, y + step],
                ])
                    surface.constrainCoast(c, X, Y, lod);
            }
    }
const totals = { strategic: 0, operational: 0, tactical: 0 };
for (const c of chunks)
    for (const lod of ATLAS_LEVELS) {
        const l = c.levels[lod],
            b = surface.buffers(c.bounds, lod, l.stride);
        const digest = createHash('sha256');
        for (const a of [b.positions, b.normals, b.uv, b.indices])
            digest.update(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
        l.sha256 = digest.digest('hex');
        totals[lod] += l.triangles;
    }
console.log(
    'Indexed LOD totals',
    totals,
    'stride distribution',
    ATLAS_LEVELS.map((l) =>
        ATLAS_STRIDES.map((s) => chunks.filter((c) => c.levels[l].stride === s).length),
    ),
);

// Compress categorical 8x8 patches by unique relative neighbor-slot patterns.
// For each canonical cell use the exact same candidate order and shared
// smoothed border parity as MapBorders.pick. No interpolation of IDs or colors.
const borders = new MapBorders(display, width, height);
const lookup = Buffer.alloc(width * height * 4);
const patterns: Buffer[] = [Buffer.alloc(64, 4)];
const patternIds = new Map<string, number>([[patterns[0].toString('base64'), 0]]);
const cellW = W / width,
    cellH = H / height;
let patched = 0;
for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
        const cell = row * width + col,
            id = display[cell],
            offset = cell * 4;
        lookup[offset + 3] = land.get(id) ? 255 : 0;
        const slots = new Map<number, number>();
        slots.set(id, 4);
        for (let j = Math.max(0, row - 1); j <= Math.min(height - 1, row + 1); j++)
            for (let i = Math.max(0, col - 1); i <= Math.min(width - 1, col + 1); i++) {
                const v = display[j * width + i];
                if (!slots.has(v)) slots.set(v, (j - row + 1) * 3 + i - col + 1);
            }
        if (slots.size === 1) continue;
        const patch = Buffer.alloc(64, 255);
        const x0 = col * cellW;
        const xSamples = Array.from({ length: 8 }, (_, i) => (col + (i + 0.5) / 8) * cellW);
        let remaining = 64;
        for (const [candidate, slot] of slots) {
            if (candidate < 0) continue;
            const paths = borders.forProvince(candidate);
            for (let sy = 0; sy < 8; sy++) {
                const y = (row + (sy + 0.5) / 8) * cellH;
                let parity = 0;
                for (const { points, bounds } of paths) {
                    if (y < bounds[1] || y > bounds[3] || x0 > bounds[2]) continue;
                    for (let i = 2; i < points.length; i += 2) {
                        const ax = points[i - 2],
                            ay = points[i - 1],
                            bx = points[i],
                            by = points[i + 1];
                        if (ay > y === by > y) continue;
                        const cross = ax + ((y - ay) * (bx - ax)) / (by - ay);
                        let n = 0;
                        while (n < 8 && xSamples[n] < cross) n++;
                        parity ^= (1 << n) - 1;
                    }
                }
                for (let sx = 0; sx < 8; sx++) {
                    const k = sy * 8 + sx;
                    if (patch[k] === 255 && parity & (1 << sx)) {
                        patch[k] = slot;
                        remaining--;
                    }
                }
            }
            if (!remaining) break;
        }
        if (remaining) for (let k = 0; k < 64; k++) if (patch[k] === 255) patch[k] = 4;
        if (patch.every((v) => v === 4)) continue;
        const key = patch.toString('base64');
        let index = patternIds.get(key);
        if (index === undefined) {
            index = patterns.length;
            patterns.push(patch);
            patternIds.set(key, index);
        }
        lookup[offset] = index & 255;
        lookup[offset + 1] = (index >>> 8) & 255;
        lookup[offset + 2] = (index >>> 16) & 255;
        patched++;
    }
    if (row % 250 === 0) console.log('Mask row', row, 'patterns', patterns.length);
}
const tilesPerRow = Math.min(512, Math.ceil(Math.sqrt(patterns.length)));
const patternWidth = tilesPerRow * 8,
    patternHeight = Math.ceil(patterns.length / tilesPerRow) * 8;
if (patternHeight > 4096) throw Error('Pattern atlas exceeds texture limit');
const patternPixels = Buffer.alloc(patternWidth * patternHeight, 4);
for (let p = 0; p < patterns.length; p++)
    for (let y = 0; y < 8; y++) {
        const x = (p % tilesPerRow) * 8,
            Y = Math.floor(p / tilesPerRow) * 8 + y;
        patterns[p].copy(patternPixels, Y * patternWidth + x, y * 8, y * 8 + 8);
    }
console.log(
    'Categorical cells',
    patched,
    'unique patches',
    patterns.length,
    'texture',
    patternWidth,
    patternHeight,
);
const assets = {} as AtlasManifest['assets'];
for (const [name, raw] of Object.entries({
    height: rawHeight,
    coast,
    paint: rawPaint,
    lookup,
    patterns: patternPixels,
}) as [keyof AtlasManifest['assets'], Buffer][]) {
    const compressed = gzipSync(raw, { level: 9 });
    writeFileSync(join(out, name + '.bin'), compressed);
    assets[name] = { bytes: compressed.length, rawBytes: raw.length, sha256: hash(compressed) };
}
const manifest: AtlasManifest = {
    version: 1,
    source: 'fallback',
    raster: {
        width,
        height,
        sha256: hash(Buffer.from(ids.buffer)),
        geometrySha256: hash(geometryIdentity(data.provinces)),
    },
    inputs: {
        map: fileHash('public/map.json'),
        elevation: fileHash('public/elevation.bin'),
        rivers: fileHash('public/rivers.json'),
    },
    conventions: {
        bounds: [0, 0, W, H],
        heightScale: HEIGHT_SCALE,
        diagonal: 'top-right to bottom-left',
        uv: 'x/1440,1-y/600',
        style: 'sculpted-v2',
    },
    patterns: {
        width: patternWidth,
        height: patternHeight,
        count: patterns.length,
        tilesPerRow,
        subcells: 8,
    },
    assets,
    totals,
    chunks,
};
const manifestText = JSON.stringify(manifest, null, 2) + '\n';
writeFileSync(join(out, 'manifest.json'), manifestText);
writeFileSync(join(out, 'manifest.sha256'), hash(manifestText) + '\n');
console.log('Assets', assets);
