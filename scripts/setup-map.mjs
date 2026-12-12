import fs from 'node:fs';
import { feature } from 'topojson-client';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const atlas = require('world-atlas/countries-110m.json');
const countries = feature(atlas, atlas.objects.countries).features;
const aliases = {
  Germany: 'GER',
  France: 'FRA',
  'United Kingdom': 'ENG',
  'United States of America': 'USA',
  Russia: 'SOV',
  Italy: 'ITA',
  Japan: 'JAP',
  China: 'CHI',
  Poland: 'POL',
  Czechia: 'CZE',
  Slovakia: 'CZE',
  Austria: 'AUS',
  Hungary: 'HUN',
  Romania: 'ROM',
  Spain: 'SPR',
  Portugal: 'POR',
  Switzerland: 'SCH',
  Belgium: 'BEL',
  Netherlands: 'HOL',
  Luxembourg: 'LUX',
  Denmark: 'DEN',
  Norway: 'NOR',
  Sweden: 'SWE',
  Finland: 'FIN',
  Greece: 'GRE',
  Turkey: 'TUR',
  Bulgaria: 'BUL',
  Albania: 'ALB',
  Yugoslavia: 'YUG',
  Estonia: 'EST',
  Latvia: 'LAT',
  Lithuania: 'LIT',
  Ireland: 'IRE',
  Canada: 'CAN',
  Australia: 'AST',
  'New Zealand': 'NZL',
  'South Africa': 'SAF',
  Brazil: 'BRA',
  Argentina: 'ARG',
  Mexico: 'MEX',
  Iran: 'PER',
  Iraq: 'IRQ',
  Afghanistan: 'AFG',
  Ethiopia: 'ETH',
  Liberia: 'LIB',
  Egypt: 'EGY',
  'Saudi Arabia': 'SAU',
  Thailand: 'SIA',
  Mongolia: 'MON',
  Nepal: 'NEP',
  Bhutan: 'BHU',
  Chile: 'CHL',
  Peru: 'PERU',
  Colombia: 'COL',
  Venezuela: 'VEN',
};
const groups = {
  SOV: [
    'Ukraine',
    'Belarus',
    'Moldova',
    'Georgia',
    'Armenia',
    'Azerbaijan',
    'Kazakhstan',
    'Uzbekistan',
    'Turkmenistan',
    'Kyrgyzstan',
    'Tajikistan',
  ],
  YUG: [
    'Serbia',
    'Croatia',
    'Bosnia and Herz.',
    'Slovenia',
    'Montenegro',
    'Macedonia',
    'Kosovo',
    'North Macedonia',
  ],
  ENG: [
    'Nigeria',
    'Ghana',
    'Sierra Leone',
    'Gambia',
    'Kenya',
    'Uganda',
    'Tanzania',
    'Zambia',
    'Zimbabwe',
    'Botswana',
    'Malawi',
    'Somaliland',
    'Sudan',
    'South Sudan',
    'Guyana',
    'Belize',
    'Jamaica',
    'Trinidad and Tobago',
    'Jordan',
    'Israel',
    'Palestine',
    'Kuwait',
    'Qatar',
    'United Arab Emirates',
    'Oman',
    'Yemen',
    'Malaysia',
    'Brunei',
    'Myanmar',
    'Sri Lanka',
    'Bangladesh',
    'Pakistan',
    'India',
    'Falkland Is.',
  ],
  FRA: [
    'Algeria',
    'Morocco',
    'Tunisia',
    'Mauritania',
    'Mali',
    'Senegal',
    'Guinea',
    'Burkina Faso',
    'Niger',
    'Chad',
    'Central African Rep.',
    'Congo',
    'Gabon',
    'Benin',
    'Togo',
    'Côte d’Ivoire',
    "Côte d'Ivoire",
    'Madagascar',
    'Djibouti',
    'Syria',
    'Lebanon',
    'Vietnam',
    'Laos',
    'Cambodia',
    'New Caledonia',
  ],
  ITA: ['Libya', 'Eritrea', 'Somalia'],
  BEL: ['Dem. Rep. Congo', 'Rwanda', 'Burundi'],
  HOL: ['Indonesia'],
  POR: ['Angola', 'Mozambique', 'Guinea-Bissau', 'Timor-Leste'],
  JAP: ['North Korea', 'South Korea', 'Taiwan'],
  USA: ['Philippines', 'Puerto Rico'],
  DEN: ['Greenland', 'Iceland'],
  SAF: ['Namibia'],
};
for (const [tag, names] of Object.entries(groups)) for (const name of names) aliases[name] = tag;
Object.assign(aliases, {
  Iceland: 'ICE',
  'Papua New Guinea': 'AST',
  'Solomon Is.': 'ENG',
  Fiji: 'ENG',
  'W. Sahara': 'SPR',
  'Eq. Guinea': 'SPR',
  Suriname: 'HOL',
  Cyprus: 'ENG',
  'S. Sudan': 'ENG',
  eSwatini: 'ENG',
  Lesotho: 'ENG',
});
const used = new Set(Object.values(aliases));
const names = {};
const shapes = [];
for (const f of countries) {
  let name = f.properties.name;
  if (name === 'Antarctica') continue;
  let tag = aliases[name];
  if (!tag) {
    tag = name
      .replace(/[^A-Z]/gi, '')
      .slice(0, 3)
      .toUpperCase();
    let i = 1;
    while (used.has(tag)) tag = name.slice(0, 2).toUpperCase() + i++;
    used.add(tag);
  }
  if (!names[tag] || !groups[tag]?.includes(name)) names[tag] = name;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const rings of polys) {
    let xs = rings[0].map((p) => p[0]),
      ys = rings[0].map((p) => p[1]);
    shapes.push({
      tag,
      name,
      rings,
      b: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    });
  }
}
Object.assign(names, {
  GER: 'Germany',
  SOV: 'Soviet Union',
  ENG: 'United Kingdom',
  USA: 'United States',
  CZE: 'Czechoslovakia',
  YUG: 'Yugoslavia',
  HOL: 'Netherlands',
  CHI: 'China',
  JAP: 'Japan',
  AST: 'Australia',
  MAN: 'Manchukuo',
  ICE: 'Iceland',
  FRA: 'France',
  ITA: 'Italy',
  POR: 'Portugal',
  BEL: 'Belgium',
  DEN: 'Denmark',
  SAF: 'South Africa',
});
function inRing(x, y, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [a, b] = r[i],
      [c, d] = r[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) inside = !inside;
  }
  return inside;
}
function locate(x, y) {
  return shapes.find(
    (s) =>
      x >= s.b[0] &&
      x <= s.b[2] &&
      y >= s.b[1] &&
      y <= s.b[3] &&
      inRing(x, y, s.rings[0]) &&
      !s.rings.slice(1).some((r) => inRing(x, y, r)),
  );
}
const cols = 360,
  rows = 150,
  cells = [],
  land = [],
  ids = new Array(cols * rows).fill(-1);
const xOf = (c) => -179.5 + c,
  yOf = (r) => 83.5 - r;
const samples = Array.from({ length: ids.length }, (_, i) =>
  locate(xOf(i % cols), yOf(Math.floor(i / cols))),
);
function province(id, name, tag, terrain, x, y) {
  return {
    id,
    name,
    owner: tag,
    controller: tag,
    terrain,
    x,
    y,
    neighbors: [],
    ic: 0,
    vp: 0,
    infrastructure: tag === 'SEA' ? 0 : 50,
    port: 0,
    airbase: 0,
    fort: 0,
    resources: {},
    supply: 0,
  };
}
// Each land pixel has a province; sea pixels are connected components
// within aligned 4x4 blocks. The last row block is clipped to the raster.
for (let row = 0; row < rows; row++)
  for (let col = 0; col < cols; col++) {
    const index = row * cols + col;
    if (ids[index] !== -1) continue;
    const s = samples[index],
      x = xOf(col),
      y = yOf(row),
      id = cells.length;
    ids[index] = id;
    if (s) {
      let tag = s.tag;
      // Broad historical approximations of some pre-war borders.
      if (s.name === 'Russia' && x > 19 && x < 23 && y > 54 && y < 56) tag = 'GER';
      if (s.name === 'Poland' && x > 19.3 && x < 22.9 && y > 53.4) tag = 'GER';
      if (s.name === 'Belarus' && x < 27.7 && y > 51.4) tag = 'POL';
      if (s.name === 'Ukraine' && x < 26.2 && y > 49.1) tag = 'POL';
      if (s.name === 'Moldova') tag = 'ROM';
      if (s.name === 'China' && x > 117 && y > 40.5 && x > 118 + (y - 40.5) * 0.24) tag = 'MAN';
      if (s.name === 'Russia' && x > 141 && x < 145 && y > 45 && y < 50) tag = 'JAP';
      const terrain =
        Math.abs(y) > 60
          ? 'forest'
          : y > 15 && y < 33 && x > -18 && x < 60
            ? 'desert'
            : y > 25 && y < 38 && x > 65 && x < 92
              ? 'mountain'
              : Math.abs(y) < 13
                ? 'jungle'
                : index % 11 === 0
                  ? 'forest'
                  : index % 19 === 0
                    ? 'mountain'
                    : 'plains';
      const p = province(id, s.name + ' ' + (row + 1) + '-' + (col + 1), tag, terrain, x, y);
      cells.push(p);
      land.push(p);
    } else {
      const top = Math.floor(row / 4) * 4,
        left = Math.floor(col / 4) * 4;
      const bottom = Math.min(rows, top + 4),
        right = Math.min(cols, left + 4),
        queue = [index];
      for (let i = 0; i < queue.length; i++) {
        const n = queue[i],
          r = Math.floor(n / cols),
          c = n % cols;
        for (const [rr, cc] of [
          [r - 1, c],
          [r + 1, c],
          [r, c - 1],
          [r, c + 1],
        ]) {
          if (rr < top || rr >= bottom || cc < left || cc >= right) continue;
          const k = rr * cols + cc;
          if (ids[k] === -1 && !samples[k]) {
            ids[k] = id;
            queue.push(k);
          }
        }
      }
      const cx = queue.reduce((sum, n) => sum + xOf(n % cols), 0) / queue.length;
      const cy = queue.reduce((sum, n) => sum + yOf(Math.floor(n / cols)), 0) / queue.length;
      const distance = (n) => (xOf(n % cols) - cx) ** 2 + (yOf(Math.floor(n / cols)) - cy) ** 2;
      const center = queue.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
      cells.push(
        province(
          id,
          'Sea ' + (row + 1) + '-' + (col + 1),
          'SEA',
          'sea',
          xOf(center % cols),
          yOf(Math.floor(center / cols)),
        ),
      );
    }
  }
// Derive symmetric adjacency directly from raster edges, wrapping longitude.
const adjacency = cells.map(() => new Set());
function connect(a, b) {
  if (a !== b) {
    adjacency[a].add(b);
    adjacency[b].add(a);
  }
}
for (let row = 0; row < rows; row++)
  for (let col = 0; col < cols; col++) {
    const a = ids[row * cols + col];
    connect(a, ids[row * cols + ((col + 1) % cols)]);
    if (row + 1 < rows) connect(a, ids[(row + 1) * cols + col]);
  }
for (const p of cells) p.neighbors = [...adjacency[p.id]].sort((a, b) => a - b);
const cities = [
  ['Berlin', 'GER', 13.4, 52.5, 20],
  ['Paris', 'FRA', 2.35, 48.86, 20],
  ['London', 'ENG', -0.13, 51.5, 25],
  ['Moscow', 'SOV', 37.6, 55.75, 25],
  ['Washington', 'USA', -77, 38.9, 25],
  ['Rome', 'ITA', 12.5, 41.9, 18],
  ['Tokyo', 'JAP', 139.7, 35.7, 25],
  ['Warsaw', 'POL', 21, 52.2, 15],
  ['Nanjing', 'CHI', 118.8, 32, 15],
  ['Prague', 'CZE', 14.4, 50, 12],
  ['Vienna', 'AUS', 16.4, 48.2, 12],
  ['Budapest', 'HUN', 19, 47.5, 12],
  ['Bucharest', 'ROM', 26.1, 44.4, 12],
  ['Madrid', 'SPR', -3.7, 40.4, 15],
  ['Lisbon', 'POR', -9.1, 38.7, 10],
  ['Stockholm', 'SWE', 18, 59.3, 10],
  ['Helsinki', 'FIN', 24.9, 60.2, 10],
  ['Oslo', 'NOR', 10.7, 59.9, 10],
  ['Copenhagen', 'DEN', 12.6, 55.7, 10],
  ['Athens', 'GRE', 23.7, 38, 10],
  ['Ankara', 'TUR', 32.9, 39.9, 12],
  ['Brussels', 'BEL', 4.35, 50.85, 10],
  ['Amsterdam', 'HOL', 4.9, 52.4, 10],
  ['Ottawa', 'CAN', -75.7, 45.4, 12],
  ['Canberra', 'AST', 149, -35, 12],
  ['Buenos Aires', 'ARG', -58.4, -34.6, 12],
  ['Rio de Janeiro', 'BRA', -43.2, -22.9, 12],
  ['Addis Ababa', 'ETH', 38.7, 9, 10],
  ['Munich', 'GER', 11.6, 48.1, 8],
  ['Hamburg', 'GER', 10, 53.6, 8],
  ['Königsberg', 'GER', 20.5, 54.7, 6],
  ['Leningrad', 'SOV', 30.3, 59.9, 15],
  ['Kiev', 'SOV', 30.5, 50.4, 12],
  ['Stalingrad', 'SOV', 44.5, 48.7, 12],
  ['New York', 'USA', -74, 40.7, 15],
  ['Chicago', 'USA', -87.6, 41.9, 12],
  ['Los Angeles', 'USA', -118.2, 34, 10],
  ['Marseille', 'FRA', 5.4, 43.3, 8],
  ['Bordeaux', 'FRA', -0.6, 44.8, 6],
  ['Milan', 'ITA', 9.2, 45.5, 10],
  ['Naples', 'ITA', 14.3, 40.8, 8],
  ['Osaka', 'JAP', 135.5, 34.7, 12],
  ['Shanghai', 'CHI', 121.5, 31.2, 12],
  ['Beijing', 'CHI', 116.4, 39.9, 10],
  ['Kraków', 'POL', 19.9, 50.1, 8],
  ['Manchester', 'ENG', -2.2, 53.5, 10],
  ['Glasgow', 'ENG', -4.3, 55.9, 8],
  ['Cairo', 'EGY', 31.2, 30, 12],
  ['Dublin', 'IRE', -6.3, 53.3, 8],
  ['Tehran', 'PER', 51.4, 35.7, 10],
  ['Hsinking', 'MAN', 125.32, 43.89, 10],
  ['Reykjavík', 'ICE', -21.94, 64.15, 4],
  ['Bern', 'SCH', 7.45, 46.95, 6],
  ['Sofia', 'BUL', 23.32, 42.7, 8],
  ['Belgrade', 'YUG', 20.46, 44.82, 10],
  ['Tirana', 'ALB', 19.82, 41.33, 5],
  ['Tallinn', 'EST', 24.75, 59.44, 6],
  ['Riga', 'LAT', 24.1, 56.95, 6],
  ['Kaunas', 'LIT', 23.9, 54.9, 6],
  ['Luxembourg', 'LUX', 6.13, 49.61, 4],
];
const capitals = {},
  byOwner = new Map(),
  occupied = new Set();
for (const p of land) {
  if (!byOwner.has(p.owner)) byOwner.set(p.owner, []);
  byOwner.get(p.owner).push(p);
}
for (const [name, tag, x, y, vp] of cities) {
  const candidates = byOwner.get(tag) ?? [];
  if (!candidates.length) continue;
  const unused = candidates.filter((p) => !occupied.has(p.id));
  const distance = (p) =>
    Math.min(Math.abs(p.x - x), 360 - Math.abs(p.x - x)) ** 2 + (p.y - y) ** 2;
  const p = (unused.length ? unused : candidates).reduce((a, b) =>
    distance(a) <= distance(b) ? a : b,
  );
  if (!occupied.has(p.id)) {
    p.name = name;
    occupied.add(p.id);
  }
  p.vp = Math.max(p.vp, vp);
  p.ic += Math.ceil(vp / 2);
  p.terrain = 'urban';
  p.infrastructure = 85;
  p.airbase = 3;
  if (capitals[tag] === undefined) capitals[tag] = p.id;
}
for (const p of land) {
  if (p.neighbors.some((n) => cells[n].terrain === 'sea')) p.port = p.vp ? 4 : 1;
  p.resources = {
    energy: p.id % 5 === 0 ? 2 : 0,
    metal: p.id % 7 === 0 ? 1 : 0,
    rares: p.id % 17 === 0 ? 1 : 0,
    oil: p.id % 23 === 0 ? 1 : 0,
    manpower: p.vp ? 2 : 0.03,
  };
  if (!p.ic && p.id % 13 === 0) p.ic = 1;
  if (capitals[p.owner] === undefined) capitals[p.owner] = p.id;
}
const raster = { width: cols, height: rows, ids };
fs.writeFileSync(
  process.argv[2] ?? 'public/map.json',
  JSON.stringify({ provinces: cells, names, capitals, raster, source: 'fallback' }),
);
console.log(
  cells.length +
    ' provinces, ' +
    land.length +
    ' land, ' +
    (cells.length - land.length) +
    ' sea zones, ' +
    Object.keys(capitals).length +
    ' playable countries',
);
