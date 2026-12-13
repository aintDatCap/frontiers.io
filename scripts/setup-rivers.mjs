import { writeFile } from 'node:fs/promises';

// Natural Earth 1:50m river and lake centerlines (public domain).
const url =
    'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_rivers_lake_centerlines.geojson';
const response = await fetch(url);
if (!response.ok) throw new Error('Natural Earth rivers: HTTP ' + response.status);
const geo = await response.json();
const lines = geo.features.flatMap(({ geometry }) =>
    geometry?.type === 'LineString'
        ? [geometry.coordinates]
        : geometry?.type === 'MultiLineString'
          ? geometry.coordinates
          : [],
);
const rounded = lines.map((line) =>
    line.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]),
);
await writeFile(new URL('../public/rivers.json', import.meta.url), JSON.stringify(rounded));
console.log('Wrote ' + rounded.length + ' river lines');
