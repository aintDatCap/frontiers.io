import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { newWorld, save, tick } from '../src/game';
import { decodeMapData } from '../src/map-raster';

const days = Number(process.argv[2] ?? 10);
const w = newWorld(decodeMapData(JSON.parse(fs.readFileSync('public/map.json', 'utf8'))), 'GER');
const times: number[] = [];
for (let d = 0; d < days; d++) {
    const start = performance.now();
    tick(w, 24);
    times.push(performance.now() - start);
}
const ordered = [...times].sort((a, b) => a - b);
console.log(
    JSON.stringify({
        days,
        provinces: w.provinces.length,
        units: w.units.length,
        meanMs: times.reduce((a, b) => a + b, 0) / days,
        p95Ms: ordered[Math.ceil(days * 0.95) - 1],
        saveBytes: Buffer.byteLength(save(w)),
    }),
);
