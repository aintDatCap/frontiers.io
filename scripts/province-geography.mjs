import { Delaunay } from 'd3-delaunay';

// Rasterize country polygons with even-odd scanlines, then partition each
// country's pixels into seeded irregular Voronoi provinces. Longitude is periodic.
export function geography(shapes, province, tagAt) {
    const scale = 10,
        width = 360 * scale,
        height = 150 * scale;
    const mask = new Uint16Array(width * height),
        tags = ['SEA'],
        tagIds = new Map([['SEA', 0]]);
    const tagId = (tag) => {
        if (!tagIds.has(tag)) {
            tagIds.set(tag, tags.length);
            tags.push(tag);
        }
        return tagIds.get(tag);
    };
    function unwrapRing(ring, reference) {
        let previous = reference ?? ring[0][0];
        return ring.map(([lon, lat]) => {
            lon += 360 * Math.round((previous - lon) / 360);
            previous = lon;
            return [lon, lat];
        });
    }
    for (const shape of shapes) {
        // TopoJSON occasionally joins +180 and -180 within a ring. Treat these
        // as adjacent coordinates instead of drawing an edge across the globe.
        const exterior = unwrapRing(shape.rings[0]);
        const rings = [exterior, ...shape.rings.slice(1).map((r) => unwrapRing(r, exterior[0][0]))];
        const first = Math.max(0, Math.ceil((84 - shape.b[3]) * scale - 0.5));
        const last = Math.min(height - 1, Math.floor((84 - shape.b[1]) * scale - 0.5));
        for (let row = first; row <= last; row++) {
            const y = 84 - (row + 0.5) / scale,
                crossings = [];
            for (const ring of rings)
                for (let i = 1; i < ring.length; i++) {
                    const [ax, ay] = ring[i - 1],
                        [bx, by] = ring[i];
                    if (ay > y !== by > y) crossings.push(ax + ((bx - ax) * (y - ay)) / (by - ay));
                }
            crossings.sort((a, b) => a - b);
            for (let i = 0; i + 1 < crossings.length; i += 2) {
                const left = Math.ceil((crossings[i] + 180) * scale - 0.5);
                const right = Math.floor((crossings[i + 1] + 180) * scale - 0.5);
                for (let x = left; x <= right; x++) {
                    const col = ((x % width) + width) % width;
                    mask[row * width + col] = tagId(tagAt(shape, -180 + (col + 0.5) / scale, y));
                }
            }
        }
    }
    const cells = [],
        land = [],
        byTag = tags.map(() => []);
    const hash = (n) => {
        n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
        n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };
    function seedTiles(step, sea) {
        for (let top = 0; top < height; top += step)
            for (let left = 0; left < width; left += step) {
                const key = top * width + left;
                const cx = left + step * (0.2 + 0.6 * hash(key + 9)),
                    cy = top + step * (0.2 + 0.6 * hash(key + 41));
                const best = new Map();
                for (let y = top; y < Math.min(top + step, height); y++)
                    for (let x = left; x < Math.min(left + step, width); x++) {
                        const tag = mask[y * width + x];
                        if ((tag === 0) !== sea) continue;
                        const d = (x - cx) ** 2 + (y - cy) ** 2;
                        if (!best.has(tag) || d < best.get(tag).d) best.set(tag, { x, y, d });
                    }
                for (const [tag, { x, y }] of best) {
                    const lon = -180 + (x + 0.5) / scale,
                        lat = 84 - (y + 0.5) / scale;
                    const p = province(
                        cells.length,
                        tags[tag] +
                            ' ' +
                            (Math.floor(y / scale) + 1) +
                            '-' +
                            (Math.floor(x / scale) + 1),
                        tags[tag],
                        sea ? 'sea' : terrainAt(lon, lat),
                        lon,
                        lat,
                    );
                    cells.push(p);
                    if (!sea) land.push(p);
                    byTag[tag].push({ x, y, id: p.id });
                }
            }
    }
    seedTiles(scale, false);
    seedTiles(scale * 4, true);
    const indices = byTag.map((seeds) => {
        const copies = seeds.flatMap((p) => [
            { ...p, x: p.x - width },
            p,
            { ...p, x: p.x + width },
        ]);
        return {
            copies,
            tree: Delaunay.from(
                copies,
                (p) => p.x,
                (p) => p.y,
            ),
            hint: 0,
        };
    });
    const ids = new Int32Array(mask.length);
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            const i = y * width + x,
                entry = indices[mask[i]];
            const dx = Math.sin(y * 0.19 + x * 0.11) * 0.72 + Math.sin(y * 0.43 - x * 0.07) * 0.45;
            const dy = Math.sin(x * 0.17 - y * 0.09) * 0.72 + Math.sin(x * 0.41 + y * 0.12) * 0.45;
            entry.hint = entry.tree.find(x + dx, y + dy, entry.hint);
            ids[i] = entry.copies[entry.hint].id;
        }
    for (const seeds of byTag) for (const p of seeds) ids[p.y * width + p.x] = p.id;
    // Split disconnected parts, including islands and inland sea pockets.
    // Never allow units to teleport between disconnected pieces of a province.
    const visited = new Uint8Array(ids.length);
    const queue = new Int32Array(ids.length);
    const anchors = cells.map(
        (p) => Math.floor((84 - p.y) * scale) * width + Math.floor((p.x + 180) * scale),
    );
    for (let start = 0; start < ids.length; start++) {
        if (visited[start]) continue;
        const id = ids[start];
        let length = 1,
            anchored = false;
        queue[0] = start;
        visited[start] = 1;
        const enqueue = (i) => {
            if (!visited[i] && ids[i] === id) {
                visited[i] = 1;
                queue[length++] = i;
            }
        };
        for (let i = 0; i < length; i++) {
            const n = queue[i],
                x = n % width,
                y = Math.floor(n / width);
            if (n === anchors[id]) anchored = true;
            enqueue(y * width + ((x + 1) % width));
            enqueue(y * width + ((x + width - 1) % width));
            if (y > 0) enqueue(n - width);
            if (y + 1 < height) enqueue(n + width);
        }
        if (!anchored) {
            const center = queue[Math.floor(length / 2)],
                x = -180 + ((center % width) + 0.5) / scale,
                y = 84 - (Math.floor(center / width) + 0.5) / scale;
            const original = cells[id],
                sea = original.terrain === 'sea';
            const p = province(
                cells.length,
                original.owner + ' ' + (Math.floor(84 - y) + 1) + '-' + (Math.floor(x + 180) + 1),
                original.owner,
                sea ? 'sea' : terrainAt(x, y),
                x,
                y,
            );
            cells.push(p);
            if (!sea) land.push(p);
            for (let i = 0; i < length; i++) ids[queue[i]] = p.id;
        }
    }
    const adjacency = cells.map(() => new Set());
    const link = (a, b) => {
        if (a !== b) {
            adjacency[a].add(b);
            adjacency[b].add(a);
        }
    };
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            const i = y * width + x;
            link(ids[i], ids[y * width + ((x + 1) % width)]);
            if (y + 1 < height) link(ids[i], ids[i + width]);
        }
    for (const p of cells) p.neighbors = [...adjacency[p.id]].sort((a, b) => a - b);
    const runs = [];
    let current = ids[0],
        count = 0;
    for (const id of ids) {
        if (id !== current) {
            runs.push(current, count);
            current = id;
            count = 0;
        }
        count++;
    }
    runs.push(current, count);
    return { cells, land, raster: { width, height, runs } };
}

// Broad terrain belts; generated gameplay terrain, not measured elevation.
export function terrainAt(x, y) {
    const ridge = (a, b, sx, sy) => ((x - a) / sx) ** 2 + ((y - b) / sy) ** 2 < 1;
    if (
        ridge(84, 32, 20, 7) ||
        ridge(10, 46, 8, 2.4) ||
        ridge(47, 42, 7, 3) ||
        ridge(-112, 44, 10, 23) ||
        ridge(-72, -24, 5, 32) ||
        ridge(68, 40, 9, 7) ||
        ridge(102, 27, 6, 6) ||
        ridge(140, 38, 5, 7) ||
        ridge(170, -44, 5, 5) ||
        ridge(17, 63, 7, 7) ||
        ridge(34, 8, 6, 9)
    )
        return 'mountain';
    if (
        ridge(15, 24, 35, 10) ||
        ridge(48, 24, 15, 11) ||
        ridge(135, -25, 19, 10) ||
        ridge(68, 43, 12, 6) ||
        ridge(102, 42, 15, 7) ||
        ridge(-113, 31, 9, 7) ||
        ridge(-70, -22, 4, 9) ||
        ridge(20, -23, 10, 8)
    )
        return 'desert';
    if (Math.abs(y) < 11 || ridge(102, 8, 24, 14)) return 'jungle';
    if (
        (y > 51 && y < 72) ||
        ridge(15, 49, 17, 5) ||
        ridge(-85, 40, 15, 9) ||
        ridge(-63, -10, 13, 12)
    )
        return 'forest';
    if (ridge(27, 53, 4, 2) || ridge(-90, 29, 3, 2)) return 'marsh';
    return 'plains';
}
