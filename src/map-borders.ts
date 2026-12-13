import { MAP_WIDTH as W, MAP_HEIGHT as H } from './map-raster';

export const MAX_MAP_ZOOM = 48;
export interface BorderPath {
    a: number;
    b: number;
    points: number[];
    bounds: [number, number, number, number];
}

const TILE = 32;
const columns = Math.ceil(W / TILE);
const rows = Math.ceil(H / TILE);

/** Remove staircase oscillation at sub-cell scale while leaving the common
 * junction coordinates untouched. The bounded filter cannot erase thin islands. */
export function smoothBorder(points: number[], cell = 0.4): number[] {
    if (points.length <= 4) return points.slice();
    let line = points.slice();
    for (let pass = 0; pass < 3; pass++) {
        const next = line.slice();
        for (let i = 2; i < line.length - 2; i += 2) {
            const x = (line[i - 2] + 2 * line[i] + line[i + 2]) / 4;
            const y = (line[i - 1] + 2 * line[i + 1] + line[i + 3]) / 4;
            const dx = x - points[i],
                dy = y - points[i + 1];
            const t = Math.min(1, (cell * 0.4) / Math.max(1e-8, Math.hypot(dx, dy)));
            next[i] = points[i] + dx * t;
            next[i + 1] = points[i + 1] + dy * t;
        }
        line = next;
    }
    return simplifyBorder(line, cell * 0.12);
}

/** Preserve shared endpoints, simplify internal vertices to a screen-scale tolerance. */
export function simplifyBorder(line: number[], tolerance: number): number[] {
    if (line.length <= 4) return line.slice();
    const keep = new Uint8Array(line.length / 2),
        stack = [0, line.length - 2];
    keep[0] = keep[keep.length - 1] = 1;
    const threshold = tolerance * tolerance;
    while (stack.length) {
        const b = stack.pop()!,
            a = stack.pop()!;
        const dx = line[b] - line[a],
            dy = line[b + 1] - line[a + 1],
            length = dx * dx + dy * dy;
        let far = -1,
            best = threshold;
        for (let i = a + 2; i < b; i += 2) {
            const x = line[i] - line[a],
                y = line[i + 1] - line[a + 1];
            const t = length ? Math.max(0, Math.min(1, (x * dx + y * dy) / length)) : 0;
            const distance = (x - t * dx) ** 2 + (y - t * dy) ** 2;
            if (distance > best) {
                best = distance;
                far = i;
            }
        }
        if (far >= 0) {
            keep[far / 2] = 1;
            stack.push(a, far, far, b);
        }
    }
    return line.filter((_, i) => keep[Math.floor(i / 2)]);
}

/** Extract each interface once from the display-oriented ID raster. The raster
 * remains the simulation source; all rendering and near-edge picking share curves. */
export class MapBorders {
    readonly paths: BorderPath[] = [];
    private readonly tiles = new Map<number, BorderPath[]>();
    private readonly provinces = new Map<number, BorderPath[]>();
    constructor(
        private readonly ids: Int32Array,
        private readonly width: number,
        private readonly height: number,
    ) {
        const stride = width + 1;
        const junctions = new Uint8Array(stride * (height + 1));
        const at = (x: number, y: number) =>
            x >= 0 && x < width && y >= 0 && y < height ? ids[y * width + x] : -1;
        for (let y = 0; y <= height; y++)
            for (let x = 0; x <= width; x++) {
                const a = at(x - 1, y - 1),
                    b = at(x, y - 1),
                    c = at(x - 1, y),
                    d = at(x, y);
                const count =
                    1 +
                    Number(b !== a) +
                    Number(c !== a && c !== b) +
                    Number(d !== a && d !== b && d !== c);
                if (count >= 3) junctions[y * stride + x] = 1;
            }
        const groups = new Map<string, { a: number; b: number; edges: number[] }>();
        const add = (a: number, b: number, u: number, v: number) => {
            if (a === b) return;
            if (a > b) [a, b] = [b, a];
            const key = a + ':' + b;
            let group = groups.get(key);
            if (!group) {
                group = { a, b, edges: [] };
                groups.set(key, group);
            }
            group.edges.push(u, v);
        };
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const i = y * width + x,
                    u = y * stride + x,
                    id = ids[i];
                add(id, x + 1 < width ? ids[i + 1] : -1, u + 1, u + stride + 1);
                add(id, y + 1 < height ? ids[i + width] : -1, u + stride, u + stride + 1);
                if (x === 0) add(-1, id, u, u + stride);
                if (y === 0) add(-1, id, u, u + 1);
            }
        for (const { a, b, edges } of groups.values()) {
            const nodes = new Map<number, number[]>();
            const link = (node: number, edge: number) => {
                const list = nodes.get(node);
                if (list) list.push(edge);
                else nodes.set(node, [edge]);
            };
            for (let i = 0; i < edges.length; i += 2) {
                link(edges[i], i);
                link(edges[i + 1], i);
            }
            const visited = new Uint8Array(edges.length / 2);
            const trace = (start: number, first: number) => {
                const points: number[] = [];
                const point = (n: number) =>
                    points.push(((n % stride) / width) * W, (Math.floor(n / stride) / height) * H);
                let node = start,
                    edge = first;
                point(node);
                while (!visited[edge / 2]) {
                    visited[edge / 2] = 1;
                    node = edges[edge] === node ? edges[edge + 1] : edges[edge];
                    point(node);
                    const next = nodes.get(node)!;
                    if (next.length !== 2 || junctions[node]) break;
                    const candidate = next.find((e) => !visited[e / 2]);
                    if (candidate === undefined) break;
                    edge = candidate;
                }
                const curve = smoothBorder(points, Math.min(W / width, H / height));
                let minX = W,
                    minY = H,
                    maxX = 0,
                    maxY = 0;
                for (let i = 0; i < curve.length; i += 2) {
                    minX = Math.min(minX, curve[i]);
                    maxX = Math.max(maxX, curve[i]);
                    minY = Math.min(minY, curve[i + 1]);
                    maxY = Math.max(maxY, curve[i + 1]);
                }
                const path: BorderPath = { a, b, points: curve, bounds: [minX, minY, maxX, maxY] };
                this.paths.push(path);
                for (const id of [a, b]) {
                    const list = this.provinces.get(id);
                    if (list) list.push(path);
                    else this.provinces.set(id, [path]);
                }
                for (
                    let y = Math.floor(minY / TILE);
                    y <= Math.min(rows - 1, Math.floor(maxY / TILE));
                    y++
                )
                    for (
                        let x = Math.floor(minX / TILE);
                        x <= Math.min(columns - 1, Math.floor(maxX / TILE));
                        x++
                    ) {
                        const key = y * columns + x,
                            list = this.tiles.get(key);
                        if (list) list.push(path);
                        else this.tiles.set(key, [path]);
                    }
            };
            for (const [node, incident] of nodes)
                if (incident.length !== 2 || junctions[node])
                    for (const edge of incident) if (!visited[edge / 2]) trace(node, edge);
            for (let i = 0; i < edges.length; i += 2) if (!visited[i / 2]) trace(edges[i], i);
        }
    }
    forProvince(id: number): readonly BorderPath[] {
        return this.provinces.get(id) ?? [];
    }
    query(left: number, top: number, right: number, bottom: number): BorderPath[] {
        const found = new Set<BorderPath>();
        for (
            let y = Math.max(0, Math.floor(top / TILE));
            y <= Math.min(rows - 1, Math.floor(bottom / TILE));
            y++
        )
            for (
                let x = Math.max(0, Math.floor(left / TILE));
                x <= Math.min(columns - 1, Math.floor(right / TILE));
                x++
            )
                for (const p of this.tiles.get(y * columns + x) ?? []) {
                    const [a, b, c, d] = p.bounds;
                    if (a <= right && c >= left && b <= bottom && d >= top) found.add(p);
                }
        return [...found];
    }
    contains(id: number, x: number, y: number): boolean {
        let inside = false;
        for (const { points, bounds } of this.forProvince(id)) {
            if (y < bounds[1] || y > bounds[3] || x > bounds[2]) continue;
            for (let i = 2; i < points.length; i += 2) {
                const ax = points[i - 2],
                    ay = points[i - 1],
                    bx = points[i],
                    by = points[i + 1];
                if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay))
                    inside = !inside;
            }
        }
        return inside;
    }
    pick(x: number, y: number): number {
        const col = Math.floor((x / W) * this.width),
            row = Math.floor((y / H) * this.height);
        if (col < 0 || row < 0 || col >= this.width || row >= this.height) return -1;
        const original = this.ids[row * this.width + col],
            candidates = new Set([original]);
        for (let j = Math.max(0, row - 1); j <= Math.min(this.height - 1, row + 1); j++)
            for (let i = Math.max(0, col - 1); i <= Math.min(this.width - 1, col + 1); i++)
                candidates.add(this.ids[j * this.width + i]);
        if (candidates.size === 1) return original;
        for (const id of candidates) if (id >= 0 && this.contains(id, x, y)) return id;
        return original;
    }
}
