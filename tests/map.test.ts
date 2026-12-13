import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    decodeMapData,
    mapX,
    mapY,
    longitudeAt,
    rasterColumn,
    MAP_WIDTH,
    MAP_HEIGHT,
} from '../src/map-raster';
import { cameraTilt, projectSurfaceY } from '../src/terrain-scene';

const data = decodeMapData(
    JSON.parse(readFileSync(new URL('../public/map.json', import.meta.url), 'utf8')),
);
const raster = data.raster!;
const { width, height, ids } = raster;

test('geography is high resolution, and every province anchor is inside its own territory', () => {
    assert.equal(width, 3600);
    assert.equal(height, 1500);
    assert.equal(ids.length, width * height);
    for (const p of data.provinces) {
        const index =
            Math.floor(((84 - p.y) / 150) * height) * width +
            Math.floor(((p.x + 180) / 360) * width);
        assert.equal(ids[index], p.id, p.name);
    }
});

test('each province is connected and every adjacency corresponds to an actual raster edge', () => {
    const visited = new Uint8Array(ids.length);
    const queue = new Int32Array(ids.length);
    const components = new Set<number>();
    const edges = Array.from({ length: data.provinces.length }, () => new Set<number>());
    for (let start = 0; start < ids.length; start++) {
        if (visited[start]) continue;
        const id = ids[start];
        assert.ok(!components.has(id), 'disconnected province ' + id);
        components.add(id);
        queue[0] = start;
        visited[start] = 1;
        let length = 1;
        const add = (i: number) => {
            if (ids[i] !== id) {
                edges[id].add(ids[i]);
                return;
            }
            if (!visited[i]) {
                visited[i] = 1;
                queue[length++] = i;
            }
        };
        for (let i = 0; i < length; i++) {
            const n = queue[i],
                x = n % width;
            add(x === 0 ? n + width - 1 : n - 1);
            add(x === width - 1 ? n - width + 1 : n + 1);
            if (n >= width) add(n - width);
            if (n < ids.length - width) add(n + width);
        }
    }
    assert.equal(components.size, data.provinces.length);
    for (const p of data.provinces)
        assert.deepEqual(
            [...edges[p.id]].sort((a, b) => a - b),
            [...p.neighbors].sort((a, b) => a - b),
            p.name,
        );
});

test('the Pacific seam preserves eastern Siberia without phantom Soviet land in the Atlantic', () => {
    const at = (lon: number, lat: number) =>
        data.provinces[
            ids[
                Math.floor((mapY(lat) / MAP_HEIGHT) * height) * width +
                    rasterColumn(mapX(lon), width)
            ]
        ];
    for (const [x, y] of [
        [0, 70],
        [-30, 65],
        [0, 62],
    ])
        assert.equal(at(x, y).terrain, 'sea');
    assert.equal(at(175, 67).owner, 'SOV');
    assert.equal(at(-175, 66).owner, 'SOV');
    assert.equal(at(-150, 65).owner, 'USA');
    assert.equal(Math.abs(mapX(-175) - mapX(175)), 40);
    for (const lon of [-179.5, -160, -30, 0, 45, 179.5]) {
        assert.ok(mapX(lon) >= 0 && mapX(lon) < MAP_WIDTH);
        assert.ok(Math.abs(longitudeAt(mapX(lon)) - lon) < 1e-8);
    }
});

test('raster decoding rejects invalid IDs, lengths and dimensions', () => {
    const { provinces, capitals } = data;
    const base = { ...data, provinces: provinces.slice(0, 1), capitals };
    const id = provinces[0].id;
    assert.deepEqual(
        Array.from(
            decodeMapData({ ...base, raster: { width: 2, height: 2, runs: [id, 4] } }).raster!.ids,
        ),
        [id, id, id, id],
    );
    for (const runs of [[id, 3], [id, 5], [id, -1], [-1, 4], [id]]) {
        assert.throws(
            () => decodeMapData({ ...base, raster: { width: 2, height: 2, runs } }),
            /raster/i,
        );
    }
    assert.throws(
        () => decodeMapData({ ...base, raster: { width: 0, height: 2, runs: [] } }),
        /raster/i,
    );
});

test('tilted surface projection and terrain picking remain aligned', () => {
    assert.equal(cameraTilt(0.5), 0);
    assert.equal(cameraTilt(18), Math.PI / 6);
    assert.equal(projectSurfaceY(100, 0, cameraTilt(48)), 100);
    assert.ok(projectSurfaceY(100, 2, cameraTilt(48)) < 100);
});
