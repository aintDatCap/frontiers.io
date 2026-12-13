/** Look-development masks from the actual runtime geography and border picker.
 * No generated political color is baked into the GLBs. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { decodeMapData, rasterColumn, mapX, mapY } from '../../src/map-raster';
import { MapBorders } from '../../src/map-borders';
import { atlasPoliticalColor } from '../../src/terrain-material';
import { newWorld } from '../../src/game';

const out = 'test-results/strategic-atlas/prototypes';
mkdirSync(out, { recursive: true });
const data = decodeMapData(JSON.parse(readFileSync('public/map.json', 'utf8')));
const raster = data.raster!;
const { width, height } = raster;
const display = new Int32Array(width * height);
for (let x = 0; x < width; x++) {
    const source = rasterColumn(((x + 0.5) * 1440) / width, width);
    for (let y = 0; y < height; y++) display[y * width + x] = raster.ids[y * width + source];
}
const borders = new MapBorders(display, width, height);
const world = newWorld(data, 'GER');
const provinces = new Map(world.provinces.map((p) => [p.id, p]));
const sea = 0x58798c;
const colors = new Map(
    world.provinces.map((p) => [
        p.id,
        p.terrain === 'sea'
            ? sea
            : atlasPoliticalColor(world.nations[p.controller]?.color ?? 0xa39b88),
    ]),
);
const isLand = (id: number) => provinces.get(id)?.terrain !== 'sea';
const category = (id: number) => (isLand(id) ? provinces.get(id)?.controller : 'sea');
const regions = {
    alps: [0, 40, 20, 52],
    'north-sea': [-7, 48, 15, 60],
    mediterranean: [9, 29, 33, 43],
};
const scale = 8;
for (const [name, [west, south, east, north]] of Object.entries(regions)) {
    const x0 = mapX(west),
        y0 = mapY(north),
        x1 = mapX(east),
        y1 = mapY(south);
    const cw = Math.round(((east - west) * width) / 360),
        ch = Math.round(((north - south) * height) / 150);
    const tw = cw * scale,
        th = ch * scale;
    const rgba = Buffer.alloc(tw * th * 4);
    const col0 = Math.round((x0 * width) / 1440),
        row0 = Math.round((y0 * height) / 600);
    const cellW = 1440 / width,
        cellH = 600 / height;
    for (let cy = 0; cy < ch; cy++)
        for (let cx = 0; cx < cw; cx++) {
            const col = col0 + cx,
                row = row0 + cy;
            const id = display[row * width + col];
            const key = category(id);
            let boundary = false;
            for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                    if (category(display[(row + dy) * width + col + dx]) !== key) boundary = true;
                }
            for (let j = 0; j < scale; j++)
                for (let i = 0; i < scale; i++) {
                    const picked = boundary
                        ? borders.pick(
                              (col + (i + 0.5) / scale) * cellW,
                              (row + (j + 0.5) / scale) * cellH,
                          )
                        : id;
                    const rgb = colors.get(picked) ?? sea;
                    const k = ((cy * scale + j) * tw + cx * scale + i) * 4;
                    rgba[k] = rgb >>> 16;
                    rgba[k + 1] = rgb >>> 8;
                    rgba[k + 2] = rgb;
                    rgba[k + 3] = isLand(picked) ? 255 : 0;
                }
        }
    writeFileSync(out + '/' + name + '-mask.rgba', rgba);
    const lines = borders
        .query(x0, y0, x1, y1)
        .filter((p) => p.a >= 0 && p.b >= 0)
        .map((p) => ({
            kind:
                isLand(p.a) !== isLand(p.b)
                    ? 'coast'
                    : !isLand(p.a)
                      ? 'sea'
                      : category(p.a) !== category(p.b)
                        ? 'country'
                        : 'province',
            points: p.points.map((v, i) => v - (i % 2 ? y0 : x0)),
        }))
        .filter((p) => p.kind !== 'sea');
    writeFileSync(
        out + '/' + name + '-mask.json',
        JSON.stringify({ width: tw, height: th, lines }),
    );
    console.log(name, tw, th, lines.length);
}
