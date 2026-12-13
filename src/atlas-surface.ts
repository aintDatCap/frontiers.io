import { MAP_WIDTH as W, MAP_HEIGHT as H } from './map-raster';
import { mapLod, type MapLod } from './map-lod';

export const ATLAS_TILE = 60;
export const ATLAS_COLS = W / ATLAS_TILE;
export const ATLAS_ROWS = H / ATLAS_TILE;
export const HEIGHT_SCALE = 4096;
export const COAST_BYTES = Math.ceil((W * (H + 1)) / 8);
export const ATLAS_HEIGHT_LIMIT = 10;
export const ATLAS_LEVELS = ['strategic', 'operational', 'tactical'] as const;
export const ATLAS_BUDGET = { strategic: 12000, operational: 108000, tactical: 432000 } as const;
export const ATLAS_STRIDES = [12, 6, 2, 1] as const;
export type AtlasStride = (typeof ATLAS_STRIDES)[number];
export type AtlasBounds = [number, number, number, number];
export interface AtlasLevel {
    stride: AtlasStride;
    vertices: number;
    triangles: number;
    bytes: number;
    sha256: string;
}
export interface AtlasChunk {
    x: number;
    y: number;
    bounds: AtlasBounds;
    levels: Record<MapLod, AtlasLevel>;
}
export interface AtlasAsset {
    bytes: number;
    rawBytes: number;
    sha256: string;
}
export interface AtlasManifest {
    version: 1;
    source: 'fallback';
    raster: { width: number; height: number; sha256: string; geometrySha256: string };
    inputs: { map: string; elevation: string; rivers: string };
    conventions: {
        bounds: AtlasBounds;
        heightScale: number;
        diagonal: string;
        uv: string;
        style: string;
    };
    patterns: {
        width: number;
        height: number;
        count: number;
        tilesPerRow: number;
        subcells: number;
    };
    assets: Record<'height' | 'paint' | 'lookup' | 'patterns' | 'coast', AtlasAsset>;
    totals: Record<MapLod, number>;
    chunks: AtlasChunk[];
}
export function geometryIdentity(
    provinces: readonly {
        id: number;
        terrain: string;
        x: number;
        y: number;
        neighbors: number[];
    }[],
) {
    return JSON.stringify(
        [...provinces]
            .sort((a, b) => a.id - b.id)
            .map((p) => [p.id, p.terrain, p.x, p.y, p.neighbors]),
    );
}
export function levelCounts(bounds: AtlasBounds, stride: AtlasStride) {
    const cols = (bounds[2] - bounds[0]) / stride,
        rows = (bounds[3] - bounds[1]) / stride;
    const vertices = (cols + 1) * (rows + 1),
        triangles = cols * rows * 2;
    return { vertices, triangles, bytes: vertices * 32 + triangles * 6 };
}
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const mod = (n: number, m: number) => ((n % m) + m) % m;

/** One immutable height representation for geometry, camera ray, borders, rivers and anchors.
 * A band is globally active; within it, finer tile edges interpolate the adjacent
 * coarser tile's exact shared samples and normals. No skirts or independent DEM. */
export class AtlasSurface {
    constructor(
        readonly heights: Uint16Array,
        readonly chunks: readonly AtlasChunk[],
        readonly coast: Uint8Array,
    ) {}
    chunk(x: number, y: number) {
        return this.chunks[
            clamp(Math.floor(y / ATLAS_TILE), 0, ATLAS_ROWS - 1) * ATLAS_COLS +
                clamp(Math.floor(x / ATLAS_TILE), 0, ATLAS_COLS - 1)
        ];
    }
    private raw(x: number, y: number, lod: MapLod) {
        const X = mod(x, W),
            Y = clamp(y, 0, H);
        const bit = Y * W + X;
        if (this.coast[ATLAS_LEVELS.indexOf(lod) * COAST_BYTES + (bit >> 3)] & (1 << (bit & 7)))
            return 0;
        return this.heights[Y * (W + 1) + X] / HEIGHT_SCALE;
    }
    /** Offline support constraint for wet cells and stitched edges. */
    constrainCoast(chunk: AtlasChunk, x: number, y: number, lod: MapLod) {
        const edge = this.edge(chunk, x, y, lod);
        const mark = (X: number, Y: number) => {
            const bit = Y * W + mod(X, W);
            this.coast[ATLAS_LEVELS.indexOf(lod) * COAST_BYTES + (bit >> 3)] |= 1 << (bit & 7);
        };
        if (edge) {
            mark(edge[0], edge[1]);
            mark(edge[2], edge[3]);
        } else mark(x, y);
    }
    private edge(
        chunk: AtlasChunk,
        x: number,
        y: number,
        lod: MapLod,
    ): [number, number, number, number, number] | undefined {
        const [left, top, right, bottom] = chunk.bounds;
        let other: AtlasChunk | undefined;
        let vertical = false;
        if ((x === left || x === right) && y > top && y < bottom) {
            other =
                this.chunks[
                    chunk.y * ATLAS_COLS + mod(chunk.x + (x === left ? -1 : 1), ATLAS_COLS)
                ];
            vertical = true;
        } else if ((y === top || y === bottom) && x > left && x < right) {
            const row = chunk.y + (y === top ? -1 : 1);
            if (row >= 0 && row < ATLAS_ROWS) other = this.chunks[row * ATLAS_COLS + chunk.x];
        }
        if (!other) return;
        const stride = Math.max(chunk.levels[lod].stride, other.levels[lod].stride);
        const value = vertical ? y : x;
        const start = Math.floor(value / stride) * stride;
        if (value === start) return;
        return vertical
            ? [x, start, x, start + stride, (value - start) / stride]
            : [start, y, start + stride, y, (value - start) / stride];
    }
    vertexHeight(chunk: AtlasChunk, x: number, y: number, lod: MapLod) {
        const edge = this.edge(chunk, x, y, lod);
        if (!edge) return this.raw(x, y, lod);
        const [ax, ay, bx, by, t] = edge;
        return Math.fround(this.raw(ax, ay, lod) * (1 - t) + this.raw(bx, by, lod) * t);
    }
    private rawNormal(x: number, y: number, lod: MapLod): [number, number, number] {
        const step = lod === 'strategic' ? 6 : lod === 'operational' ? 2 : 1;
        const dx = (this.raw(x + step, y, lod) - this.raw(x - step, y, lod)) / (2 * step);
        const dy = (this.raw(x, y + step, lod) - this.raw(x, y - step, lod)) / (2 * step);
        const length = Math.hypot(dx, dy, 1);
        return [-dx / length, dy / length, 1 / length];
    }
    vertexNormal(chunk: AtlasChunk, x: number, y: number, lod: MapLod): [number, number, number] {
        const edge = this.edge(chunk, x, y, lod);
        if (!edge) return this.rawNormal(x, y, lod);
        const [ax, ay, bx, by, t] = edge;
        const a = this.rawNormal(ax, ay, lod),
            b = this.rawNormal(bx, by, lod);
        return [a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t, a[2] * (1 - t) + b[2] * t];
    }
    heightAt(x: number, y: number, zoom: number) {
        if (x < 0 || x > W || y < 0 || y > H) return 0;
        const lod = mapLod(zoom);
        const tile = this.chunk(x, y),
            stride = tile.levels[lod].stride;
        const [left, top, right, bottom] = tile.bounds;
        const ix = Math.min(right - stride, left + Math.floor((x - left) / stride) * stride);
        const iy = Math.min(bottom - stride, top + Math.floor((y - top) / stride) * stride);
        const fx = (x - ix) / stride,
            fy = (y - iy) / stride;
        const a = this.vertexHeight(tile, ix, iy, lod),
            b = this.vertexHeight(tile, ix + stride, iy, lod);
        const c = this.vertexHeight(tile, ix, iy + stride, lod),
            d = this.vertexHeight(tile, ix + stride, iy + stride, lod);
        return fx + fy <= 1
            ? a + (b - a) * fx + (c - a) * fy
            : d + (c - d) * (1 - fx) + (b - d) * (1 - fy);
    }
    /** Clip a flat ribbon to the actual active terrain triangles before lifting.
     * Each output triangle is coplanar with the surface plus the constant offset. */
    drapePolygon(polygon: readonly (readonly [number, number])[], lod: MapLod, offset: number) {
        const minX = Math.min(...polygon.map((p) => p[0])),
            maxX = Math.max(...polygon.map((p) => p[0]));
        const minY = Math.min(...polygon.map((p) => p[1])),
            maxY = Math.max(...polygon.map((p) => p[1]));
        const zoom = lod === 'tactical' ? 48 : lod === 'operational' ? 8 : 1;
        type Point = readonly [number, number];
        const clip = (poly: readonly Point[], a: Point, b: Point) => {
            const out: Point[] = [];
            const side = (p: Point) =>
                (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
            for (let i = 0; i < poly.length; i++) {
                const p = poly[i],
                    q = poly[(i + 1) % poly.length],
                    u = side(p),
                    v = side(q);
                if (u >= 0) out.push(p);
                if (u >= 0 !== v >= 0) {
                    const t = u / (u - v);
                    out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
                }
            }
            return out;
        };
        const vertices: number[] = [];
        for (
            let cy = clamp(Math.floor(minY / ATLAS_TILE), 0, ATLAS_ROWS - 1);
            cy <= clamp(Math.floor(maxY / ATLAS_TILE), 0, ATLAS_ROWS - 1);
            cy++
        )
            for (
                let cx = clamp(Math.floor(minX / ATLAS_TILE), 0, ATLAS_COLS - 1);
                cx <= clamp(Math.floor(maxX / ATLAS_TILE), 0, ATLAS_COLS - 1);
                cx++
            ) {
                const tile = this.chunks[cy * ATLAS_COLS + cx],
                    step = tile.levels[lod].stride;
                const [l, t, r, b] = tile.bounds;
                for (
                    let y = Math.max(t, Math.floor(minY / step) * step);
                    y < Math.min(b, maxY);
                    y += step
                )
                    for (
                        let x = Math.max(l, Math.floor(minX / step) * step);
                        x < Math.min(r, maxX);
                        x += step
                    ) {
                        const a: Point = [x, y],
                            b: Point = [x + step, y],
                            c: Point = [x, y + step],
                            d: Point = [x + step, y + step];
                        for (const tri of [
                            [a, b, c],
                            [b, d, c],
                        ]) {
                            let poly = polygon;
                            for (let k = 0; k < 3 && poly.length; k++)
                                poly = clip(poly, tri[k], tri[(k + 1) % 3]);
                            for (let k = 1; k + 1 < poly.length; k++) {
                                const [u, v, w] = [poly[0], poly[k], poly[k + 1]];
                                if (
                                    Math.abs(
                                        (v[0] - u[0]) * (w[1] - u[1]) -
                                            (v[1] - u[1]) * (w[0] - u[0]),
                                    ) < 1e-10
                                )
                                    continue;
                                for (const [X, Y] of [u, v, w])
                                    vertices.push(X, -Y, this.heightAt(X, Y, zoom) + offset);
                            }
                        }
                    }
            }
        return vertices;
    }
    /** Exact piecewise-linear orthographic ray: inspect every horizontal grid edge
     * and cell diagonal, from the camera side, including occluded peaks. */
    unprojectY(x: number, projected: number, tilt: number, zoom: number) {
        const tangent = Math.tan(tilt);
        if (tangent < 0.000001 || x < 0 || x > W) return projected;
        const lod = mapLod(zoom);
        const f = (y: number) => y - this.heightAt(x, y, zoom) * tangent - projected;
        let upper = projected + ATLAS_HEIGHT_LIMIT * tangent;
        const lower = projected;
        const solve = (a: number, b: number) => {
            const fa = f(a),
                fb = f(b);
            if (Math.abs(fa) < 1e-9) return a;
            if (fa * fb <= 0 && Math.abs(fa - fb) > 1e-12) return a + ((b - a) * fa) / (fa - fb);
            return undefined;
        };
        while (upper > lower + 1e-9) {
            const bottom = Math.max(lower, Math.ceil(upper - 1e-9) - 1);
            const midpoint = (upper + bottom) / 2;
            if (midpoint >= 0 && midpoint <= H) {
                const tile = this.chunk(x, midpoint),
                    step = tile.levels[lod].stride;
                const cellX = Math.min(tile.bounds[2] - step, Math.floor(x / step) * step);
                const cellY = Math.min(tile.bounds[3] - step, Math.floor(midpoint / step) * step);
                const diagonal = cellY + step - (x - cellX);
                if (diagonal < upper && diagonal > bottom) {
                    const hit = solve(upper, diagonal) ?? solve(diagonal, bottom);
                    if (hit !== undefined) return hit;
                } else {
                    const hit = solve(upper, bottom);
                    if (hit !== undefined) return hit;
                }
            } else {
                const hit = solve(upper, bottom);
                if (hit !== undefined) return hit;
            }
            upper = bottom;
        }
        return projected;
    }
    /** Shared global UVs, indexed triangles with the same diagonal as heightAt. */
    buffers(bounds: AtlasBounds, lod: MapLod, stride: AtlasStride) {
        const [left, top, right, bottom] = bounds;
        const cols = (right - left) / stride,
            rows = (bottom - top) / stride;
        const { vertices, triangles } = levelCounts(bounds, stride);
        const positions = new Float32Array(vertices * 3),
            normals = new Float32Array(vertices * 3);
        const uv = new Float32Array(vertices * 2),
            indices = new Uint16Array(triangles * 3);
        for (let r = 0; r <= rows; r++)
            for (let c = 0; c <= cols; c++) {
                const x = left + c * stride,
                    y = top + r * stride,
                    i = r * (cols + 1) + c,
                    tile = this.chunk(x, y);
                positions.set([x, -y, this.vertexHeight(tile, x, y, lod)], i * 3);
                normals.set(this.vertexNormal(tile, x, y, lod), i * 3);
                uv.set([x / W, 1 - y / H], i * 2);
            }
        let offset = 0;
        for (let r = 0; r < rows; r++)
            for (let c = 0; c < cols; c++) {
                const a = r * (cols + 1) + c,
                    b = a + 1,
                    d = a + cols + 1;
                indices.set([a, d, b, b, d, d + 1], offset);
                offset += 6;
            }
        return { positions, normals, uv, indices };
    }
}
