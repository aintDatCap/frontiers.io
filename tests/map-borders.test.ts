import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MapBorders, MAX_MAP_ZOOM, smoothBorder } from '../src/map-borders';
import { decodeMapData, mapX, mapY, rasterColumn, MAP_WIDTH, MAP_HEIGHT } from '../src/map-raster';

test('smoothing preserves common junctions and removes staircase turns', () => {
    const raw = [0, 0, 0.4, 0, 0.4, 0.4, 0.8, 0.4, 0.8, 0.8, 1.2, 0.8, 1.2, 1.2];
    const curve = smoothBorder(raw);
    assert.deepEqual(curve.slice(0, 2), raw.slice(0, 2));
    assert.deepEqual(curve.slice(-2), raw.slice(-2));
    assert.ok(
        curve.some(
            (x, i) =>
                i % 2 === 0 &&
                i > 0 &&
                i < curve.length - 2 &&
                Math.abs(x / 0.4 - Math.round(x / 0.4)) > 1e-4,
        ),
    );
    assert.ok(curve.length < raw.length);
});

test('each shared border is represented once and selection uses the same curves', () => {
    const width = 4,
        height = 4;
    const ids = new Int32Array([0, 0, 1, 1, 0, 0, 1, 1, 0, 2, 2, 1, 0, 2, 2, 1]);
    const borders = new MapBorders(ids, width, height);
    const a = borders.forProvince(0),
        b = borders.forProvince(1);
    const shared = a.filter((p) => p.a === 0 && p.b === 1);
    assert.ok(shared.length > 0);
    assert.ok(shared.every((p) => b.includes(p)));
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++)
            assert.equal(
                borders.pick(((x + 0.5) / width) * MAP_WIDTH, ((y + 0.5) / height) * MAP_HEIGHT),
                ids[y * width + x],
            );
    assert.equal(borders.pick(-1, 0), -1);
    assert.ok(borders.query(650, 0, 800, 400).some((p) => shared.includes(p)));
});

test('vectorized world preserves all province anchors and original adjacency pairs', () => {
    const data = decodeMapData(
        JSON.parse(readFileSync(new URL('../public/map.json', import.meta.url), 'utf8')),
    );
    const raster = data.raster!;
    const { width, height, ids } = raster;
    const display = new Int32Array(width * height);
    const columns = Array.from({ length: width }, (_, x) =>
        rasterColumn(((x + 0.5) / width) * MAP_WIDTH, width),
    );
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) display[y * width + x] = ids[y * width + columns[x]];
    const borders = new MapBorders(display, width, height);
    assert.ok(borders.paths.length > data.provinces.length);
    for (const p of data.provinces) assert.equal(borders.pick(mapX(p.x), mapY(p.y)), p.id, p.name);
    for (const p of borders.paths)
        if (p.a >= 0 && p.b >= 0)
            assert.ok(
                data.provinces[p.a].neighbors.includes(p.b),
                'invalid border ' + p.a + ':' + p.b,
            );
    assert.ok(MAX_MAP_ZOOM >= 40);
});
