import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import {
    AtlasSurface,
    ATLAS_LEVELS,
    ATLAS_BUDGET,
    geometryIdentity,
    type AtlasManifest,
} from '../src/atlas-surface';
import { validateAtlasManifest } from '../src/atlas-assets';
import {
    decodeMapData,
    rasterColumn,
    mapX,
    mapY,
    MAP_WIDTH as W,
    MAP_HEIGHT as H,
} from '../src/map-raster';
import { MapBorders } from '../src/map-borders';
import { cameraTilt, projectSurfaceY } from '../src/terrain-scene';

const manifest = validateAtlasManifest(
    JSON.parse(readFileSync('public/atlas/manifest.json', 'utf8')) as AtlasManifest,
);
const hash = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const raw = (key: keyof AtlasManifest['assets']) => {
    const b = readFileSync('public/atlas/' + key + '.bin');
    assert.equal(b.length, manifest.assets[key].bytes);
    assert.equal(hash(b), manifest.assets[key].sha256);
    const decoded = gunzipSync(b);
    assert.equal(decoded.length, manifest.assets[key].rawBytes);
    return decoded;
};
const heights = raw('height');
const values = Uint16Array.from({ length: heights.length / 2 }, (_, i) =>
    heights.readUInt16LE(i * 2),
);
const surface = new AtlasSurface(values, manifest.chunks, raw('coast'));
const data = decodeMapData(JSON.parse(readFileSync('public/map.json', 'utf8')));
const raster = data.raster!;
const ids = Int32Array.from(raster.ids);
const zooms = { strategic: 1, operational: 8, tactical: 48 };
let seed = 1234567;
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const close = (a: number, b: number, epsilon = 1e-5) =>
    assert.ok(Math.abs(a - b) < epsilon, a + ' != ' + b);

test('atlas is bound to the unchanged geographic input and all compressed assets', () => {
    assert.equal(hash(Buffer.from(ids.buffer)), manifest.raster.sha256);
    assert.equal(hash(geometryIdentity(data.provinces)), manifest.raster.geometrySha256);
    for (const [key, path] of [
        ['map', 'map.json'],
        ['elevation', 'elevation.bin'],
        ['rivers', 'rivers.json'],
    ] as const)
        assert.equal(hash(readFileSync('public/' + path)), manifest.inputs[key]);
    for (const key of ['paint', 'lookup', 'patterns'] as const) raw(key);
    for (let y = 0; y <= H; y++) assert.equal(values[y * (W + 1)], values[y * (W + 1) + W]);
    assert.throws(() =>
        validateAtlasManifest({ ...manifest, totals: { ...manifest.totals, tactical: 1 } }),
    );
    assert.throws(() => validateAtlasManifest({ ...manifest, chunks: manifest.chunks.slice(1) }));
    assert.throws(() =>
        validateAtlasManifest({
            ...manifest,
            assets: { ...manifest.assets, paint: { ...manifest.assets.paint, rawBytes: 1 } },
        }),
    );
});

test('all 720 chunk levels match the manifest, have finite indexed geometry and aligned height queries', () => {
    for (const lod of ATLAS_LEVELS) {
        let total = 0;
        for (const c of manifest.chunks) {
            const level = c.levels[lod],
                b = surface.buffers(c.bounds, lod, level.stride);
            const digest = createHash('sha256');
            for (const a of [b.positions, b.normals, b.uv, b.indices])
                digest.update(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
            assert.equal(digest.digest('hex'), level.sha256);
            assert.equal(b.positions.length / 3, level.vertices);
            assert.equal(b.indices.length / 3, level.triangles);
            assert.ok(b.indices.every((i) => i < level.vertices));
            assert.ok(b.positions.every(Number.isFinite) && b.normals.every(Number.isFinite));
            assert.ok(b.uv.every((v) => v >= 0 && v <= 1));
            const [x, y, X, Y] = c.bounds;
            for (let j = 0; j < 12; j++) {
                const k = Math.floor(random() * level.triangles) * 3;
                const a = b.indices[k] * 3,
                    d = b.indices[k + 1] * 3,
                    e = b.indices[k + 2] * 3;
                const xx = (b.positions[a] + b.positions[d] + b.positions[e]) / 3;
                const yy = -(b.positions[a + 1] + b.positions[d + 1] + b.positions[e + 1]) / 3;
                const zz = (b.positions[a + 2] + b.positions[d + 2] + b.positions[e + 2]) / 3;
                assert.ok(xx >= x && xx <= X && yy >= y && yy <= Y);
                close(surface.heightAt(xx, yy, zooms[lod]), zz);
            }
            total += level.triangles;
        }
        assert.equal(total, manifest.totals[lod]);
        assert.ok(total <= ATLAS_BUDGET[lod]);
    }
});

test('adjacent fine/coarse chunks share continuous edges and normals at both sides', () => {
    for (const lod of ATLAS_LEVELS)
        for (const c of manifest.chunks) {
            const [l, t, r, b] = c.bounds;
            for (const [other, vertical] of [
                [manifest.chunks[c.y * 24 + ((c.x + 1) % 24)], true],
                [manifest.chunks[(c.y + 1) * 24 + c.x], false],
            ] as const) {
                if (!other) continue;
                const coarse = Math.max(c.levels[lod].stride, other.levels[lod].stride);
                for (let i = 0; i <= 60; i++) {
                    const x = vertical ? r : l + i,
                        y = vertical ? t + i : b;
                    const X = vertical ? (r === W ? 0 : r) : x,
                        Y = y;
                    const offset = i % coarse,
                        f = offset / coarse;
                    const a = surface.vertexHeight(
                        c,
                        x - (vertical ? 0 : offset),
                        y - (vertical ? offset : 0),
                        lod,
                    );
                    const end =
                        offset === 0
                            ? a
                            : surface.vertexHeight(
                                  c,
                                  x + (vertical ? 0 : coarse - offset),
                                  y + (vertical ? coarse - offset : 0),
                                  lod,
                              );
                    close(surface.vertexHeight(c, x, y, lod), a + (end - a) * f);
                    close(
                        surface.vertexHeight(c, x, y, lod),
                        surface.vertexHeight(other, X, Y, lod),
                    );
                    const n = surface.vertexNormal(c, x, y, lod),
                        m = surface.vertexNormal(other, X, Y, lod);
                    n.forEach((v, j) => close(v, m[j]));
                }
            }
        }
});

test('tilted ray intersects the actual mesh and chooses the camera-side surface', () => {
    for (const z of [1, 8, 12, 20, 48])
        for (let i = 0; i < 2000; i++) {
            const x = random() * W,
                y = 8 + random() * (H - 16),
                tilt = cameraTilt(z);
            const p = projectSurfaceY(y, surface.heightAt(x, y, z), tilt);
            const hit = surface.unprojectY(x, p, tilt, z);
            assert.ok(hit >= y - 1e-5);
            close(projectSurfaceY(hit, surface.heightAt(x, hit, z), tilt), p, 1e-5);
        }
});

test('categorical subcell patches agree with canonical smoothed picker at sample centers', () => {
    const { width, height } = raster;
    const display = new Int32Array(width * height);
    for (let x = 0; x < width; x++) {
        const col = rasterColumn(((x + 0.5) * W) / width, width);
        for (let y = 0; y < height; y++) display[y * width + x] = ids[y * width + col];
    }
    const borders = new MapBorders(display, width, height);
    const lookup = raw('lookup'),
        patterns = raw('patterns'),
        p = manifest.patterns;
    let samples = 0;
    for (let i = 0; i < width * height; i += 59) {
        const offset = i * 4,
            index = lookup[offset] + lookup[offset + 1] * 256 + lookup[offset + 2] * 65536;
        assert.equal(lookup[offset + 3], data.provinces[display[i]].terrain === 'sea' ? 0 : 255);

        const col = i % width,
            row = Math.floor(i / width);
        for (let j = 0; j < 8; j++) {
            const sx = Math.floor(random() * 8),
                sy = Math.floor(random() * 8);
            const slot =
                patterns[
                    (Math.floor(index / p.tilesPerRow) * 8 + sy) * p.width +
                        (index % p.tilesPerRow) * 8 +
                        sx
                ];
            const x = Math.min(width - 1, Math.max(0, col + (slot % 3) - 1)),
                y = Math.min(height - 1, Math.max(0, row + Math.floor(slot / 3) - 1));
            assert.equal(
                display[y * width + x],
                borders.pick(
                    ((col + (sx + 0.5) / 8) * W) / width,
                    ((row + (sy + 0.5) / 8) * H) / height,
                ),
            );
            samples++;
        }
    }
    assert.ok(samples > 700000);
});

test('all canonical sea centroids and sampled water cells are flat across every LOD', () => {
    const { width, height } = raster;
    for (const z of Object.values(zooms)) {
        for (const p of data.provinces) {
            if (p.terrain !== 'sea') continue;
            const x = mapX(p.x),
                y = mapY(p.y);
            // Centroids are not guaranteed inside their polygon.
            const c = rasterColumn(x, width),
                r = Math.min(height - 1, Math.max(0, Math.floor((y / H) * height)));
            if (data.provinces[ids[r * width + c]].terrain === 'sea')
                assert.equal(surface.heightAt(x, y, z), 0);
        }
        for (let i = 0; i < width * height; i += 67) {
            if (data.provinces[ids[i]].terrain !== 'sea') continue;
            const x = ((((i % width) + 0.5) * W) / width - 80 + W) % W;
            const y = ((Math.floor(i / width) + 0.5) * H) / height;
            // Raster origin is mapped through the canonical rasterColumn transform.
            assert.equal(rasterColumn(x, width), i % width);
            assert.equal(surface.heightAt(x, y, z), 0);
        }
    }
});

test('river ribbon triangles are coplanar with the active terrain surface', () => {
    for (const lod of ['operational', 'tactical'] as const) {
        for (let i = 0; i < 1500; i++) {
            const x = random() * W,
                y = random() * H;
            const polygon = [
                [x, y],
                [x + 0.34, y + 0.09],
                [x + 0.32, y + 0.16],
                [x - 0.02, y + 0.07],
            ] as const;
            const v = surface.drapePolygon(polygon, lod, 0.028);
            for (let k = 0; k < v.length; k += 9) {
                const X = (v[k] + v[k + 3] + v[k + 6]) / 3;
                const Y = -(v[k + 1] + v[k + 4] + v[k + 7]) / 3;
                const Z = (v[k + 2] + v[k + 5] + v[k + 8]) / 3;
                close(Z, surface.heightAt(X, Y, zooms[lod]) + 0.028);
            }
        }
    }
});
