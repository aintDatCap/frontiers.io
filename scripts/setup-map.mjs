import fs from 'node:fs';
import { geography } from './province-geography.mjs';
import { feature } from 'topojson-client';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const atlas = require('world-atlas/countries-50m.json');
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
    Åland: 'FIN',
    'American Samoa': 'USA',
    Anguilla: 'ENG',
    'Antigua and Barb.': 'ENG',
    Aruba: 'HOL',
    Bahamas: 'ENG',
    Bahrain: 'ENG',
    Barbados: 'ENG',
    'Br. Indian Ocean Ter.': 'ENG',
    'British Virgin Is.': 'ENG',
    'Cabo Verde': 'POR',
    Cameroon: 'FRA',
    'Cayman Is.': 'ENG',
    Comoros: 'FRA',
    Curaçao: 'HOL',
    Dominica: 'ENG',
    'Faeroe Is.': 'DEN',
    'Fr. Polynesia': 'FRA',
    'Fr. S. Antarctic Lands': 'FRA',
    Grenada: 'ENG',
    Guam: 'USA',
    Guernsey: 'ENG',
    'Heard I. and McDonald Is.': 'ENG',
    'Hong Kong': 'ENG',
    'Isle of Man': 'ENG',
    Jersey: 'ENG',
    Kiribati: 'ENG',
    Malta: 'ENG',
    'Marshall Is.': 'JAP',
    Mauritius: 'ENG',
    Micronesia: 'JAP',
    'N. Cyprus': 'ENG',
    'N. Mariana Is.': 'JAP',
    Niue: 'NZL',
    'Norfolk Island': 'AST',
    Palau: 'JAP',
    'S. Geo. and the Is.': 'ENG',
    'Saint Helena': 'ENG',
    'Saint Lucia': 'ENG',
    Samoa: 'NZL',
    'São Tomé and Principe': 'POR',
    Seychelles: 'ENG',
    'Siachen Glacier': 'ENG',
    Singapore: 'ENG',
    'Sint Maarten': 'HOL',
    'St. Kitts and Nevis': 'ENG',
    'St. Pierre and Miquelon': 'FRA',
    'St. Vin. and Gren.': 'ENG',
    Tonga: 'ENG',
    'Turks and Caicos Is.': 'ENG',
    'U.S. Virgin Is.': 'USA',
    Vanuatu: 'ENG',
    'Wallis and Futuna Is.': 'FRA',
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
        while (used.has(tag))
            tag =
                name
                    .replace(/[^A-Z]/gi, '')
                    .slice(0, 2)
                    .toUpperCase() + i++;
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
    FIN: 'Finland',
    NZL: 'New Zealand',
    SPR: 'Spain',
});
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
function historicalTag(s, x, y) {
    let tag = s.tag;
    if (s.name === 'Russia' && x > 19 && x < 23 && y > 54 && y < 56) tag = 'GER';
    if (s.name === 'Poland' && x > 19.3 && x < 22.9 && y > 53.4) tag = 'GER';
    if (s.name === 'Belarus' && x < 27.7 && y > 51.4) tag = 'POL';
    if (s.name === 'Ukraine' && x < 26.2 && y > 49.1) tag = 'POL';
    if (s.name === 'Moldova') tag = 'ROM';
    if (s.name === 'China' && x > 117 && y > 40.5 && x > 118 + (y - 40.5) * 0.24) tag = 'MAN';
    if (s.name === 'Russia' && x > 141 && x < 145 && y > 45 && y < 50) tag = 'JAP';
    return tag;
}
const { cells, land, raster } = geography(shapes, province, historicalTag);
for (const p of land) p.name = (names[p.owner] ?? p.owner) + ' ' + p.name.split(' ')[1];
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
