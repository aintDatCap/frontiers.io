/** Original, decorative UI vectors. Labels and control semantics belong to callers. */
const svg = (kind: string, viewBox: string, body: string): string =>
    '<svg class="ui-icon ui-' +
    kind +
    '" xmlns="http://www.w3.org/2000/svg" width="' +
    (kind === 'flag' ? '24' : '20') +
    '" height="' +
    (kind === 'flag' ? '16' : '20') +
    '" viewBox="' +
    viewBox +
    '" aria-hidden="true" focusable="false">' +
    body +
    '</svg>';

const path = (d: string) => '<path d="' + d + '"/>';
const outline = (body: string) =>
    '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
    body +
    '</g>';
const solid = (body: string) => '<g fill="currentColor">' + body + '</g>';
const circle = (cx: number, cy: number, r: number) =>
    '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '"/>';
const rect = (x: number, y: number, w: number, h: number, fill: string) =>
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + fill + '"/>';
const lookup = (table: Readonly<Record<string, string>>, key: string, fallback: string) =>
    Object.prototype.hasOwnProperty.call(table, key) ? table[key] : fallback;

const box = path('M4 7l8-4 8 4v11l-8 4-8-4z M4 7l8 4 8-4 M12 11v11 M8 5l8 4');
const unknown = path('M12 3l9 9-9 9-9-9z M12 8v5 M12 16v.1');
const bolt = path('M13 2L5 14h6l-1 8 9-13h-7z');
const ingot = path('M3 16l3-7h12l3 7-3 3H6z M6 9l2 7h11 M3 16h5l-2 3');
const resources: Readonly<Record<string, string>> = {
    coal: path('M3 13l4-7 6-2 7 5 1 8-6 4-9-2z M7 6l4 7-5 6 M11 13l9-4 M11 13l4 8'),
    metal: ingot,
    rares: path('M12 3l5 4 4 8-9 7-9-7 4-8z M7 7h10 M3 15h18 M7 7l5 15 5-15'),
    aluminum: path('M3 8h14l4 4H7z M3 8v6l4 4h14v-6 M7 12v6'),
    copper: path(
        'M5 8c0-3 3-5 7-5s7 2 7 5-3 5-7 5-7-2-7-5z M5 8v7c0 3 3 5 7 5s7-2 7-5V8 M5 12c0 3 3 5 7 5s7-2 7-5 M10 8c0-1 4-1 4 0s-4 1-4 0z',
    ),
    rubber: circle(12, 12, 9) + circle(12, 12, 4) + path('M6 5l2 3 M16 16l2 3 M5 18l3-2 M16 8l3-2'),
    oil: path('M12 3c-2 4-7 9-7 13a7 7 0 0014 0c0-4-5-9-7-13z M8 16c0 2 1 3 3 4'),
    fuel: path('M5 7h12v14H5z M9 7V3h6v4 M17 9l4-3v5l-4 3 M8 10l6 8 M14 10l-6 8'),
    supplies: box,
    money: circle(12, 12, 9) + path('M15 8h-4a2 2 0 000 4h2a2 2 0 010 4H9 M12 6v12'),
    manpower:
        circle(12, 6, 3) +
        path('M5 21v-3a7 7 0 0114 0v3 M2 13a4 4 0 014-4 M22 13a4 4 0 00-4-4 M2 18v2 M22 18v2'),
    energy: bolt,
};

export function resourceIcon(key: string): string {
    return svg(
        'resource',
        '0 0 24 24',
        outline(lookup(resources, key.trim().toLowerCase(), unknown)),
    );
}

// Flag fields are drawn from fixed shapes, never from input strings. Emblems that
// cannot be represented safely or legibly at HUD size use simplified fields.
const field = (color: string) => rect(0, 0, 30, 20, color);
const horizontal = (a: string, b: string, c?: string) =>
    c ? field(c) + rect(0, 0, 30, 7, a) + rect(0, 7, 30, 6, b) : field(b) + rect(0, 0, 30, 10, a);
const vertical = (a: string, b: string, c: string) =>
    field(c) + rect(0, 0, 10, 20, a) + rect(10, 0, 10, 20, b);
const cross = (bg: string, fg: string) => field(bg) + rect(9, 0, 4, 20, fg) + rect(0, 8, 30, 4, fg);
const disc = (x: number, y: number, r: number, color: string) =>
    '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + color + '"/>';
const white = '#f2eee4',
    red = '#b33139',
    blue = '#254a80',
    gold = '#e4b84b',
    green = '#347457';
const neutralFlag =
    horizontal('#657077', '#343e48') + '<path fill="#bac3c7" d="M15 5l5 5-5 5-5-5z"/>';
const union =
    field('#263c70') +
    '<path stroke="#f2eee4" stroke-width="4" d="M0 0l30 20M30 0L0 20"/>' +
    '<path stroke="#b33139" stroke-width="1.5" d="M0 0l30 20M30 0L0 20"/>' +
    rect(0, 7, 30, 6, white) +
    rect(12, 0, 6, 20, white) +
    rect(0, 8.5, 30, 3, red) +
    rect(13.5, 0, 3, 20, red);
const starsAndStripes =
    field(white) +
    [0, 1, 2, 3, 4, 5, 6].map((i) => rect(0, (i * 40) / 13, 30, 20 / 13, red)).join('') +
    rect(0, 0, 13, 11, blue) +
    [2, 5, 8, 11].map((x) => [2, 5.5, 9].map((y) => disc(x, y, 0.65, white)).join('')).join('');
const china =
    field(red) +
    rect(0, 0, 15, 10, blue) +
    '<path fill="#f2eee4" d="M7.5 0.6l.9 2.4 2.2-1.6-.4 2.7 2.7-.4-1.6 2.2 2.4.9-2.7.8.8 2.4-2.2-1.5-.3 2-1.8-1.8-1.8 1.8-.3-2-2.2 1.5.8-2.4-2.7-.8 2.4-.9-1.6-2.2 2.7.4-.4-2.7 2.2 1.6z"/>';
const flags: Readonly<Record<string, string>> = {
    // Neutral, deliberately non-historical German marker; no regime emblem.
    GER: neutralFlag,
    SOV: field(red) + '<path fill="#e4b84b" d="M5 2l1 3h3L6.6 7l1 3L5 8.2 2.4 10l1-3L1 5h3z"/>',
    ENG: union,
    GBR: union,
    FRA: vertical(blue, white, red),
    USA: starsAndStripes,
    ITA: vertical(green, white, red),
    JAP: field(white) + disc(15, 10, 6, red),
    CHI: china,
    POL: horizontal(white, red),
    FIN: cross(white, blue),
    SWE: cross(blue, gold),
    DEN: cross(red, white),
    NOR: cross(red, white) + rect(10, 0, 2, 20, blue) + rect(0, 9, 30, 2, blue),
    HOL: horizontal(red, white, blue),
    NET: horizontal(red, white, blue),
    BEL: vertical('#292d32', gold, red),
    LUX: horizontal(red, white, '#77aed7'),
    AUS: horizontal(red, white, red),
    HUN: horizontal(red, white, green),
    ROM: vertical(blue, gold, red),
    BUL: horizontal(white, green, red),
    CZE: horizontal(white, red) + '<path fill="#254a80" d="M0 0l15 10L0 20z"/>',
    SWI: field(red) + rect(12, 4, 6, 12, white) + rect(9, 7, 12, 6, white),
    IRE: vertical(green, white, '#df8c37'),
    POR: field(red) + rect(0, 0, 12, 20, green) + disc(12, 10, 3.5, gold),
    SPR: horizontal(red, gold, '#704782'),
    TUR:
        field(red) +
        disc(11, 10, 6, white) +
        disc(13, 9, 4.8, red) +
        '<path fill="#f2eee4" d="M20 6l1 3h3l-2.5 2 1 3-2.5-2-2.5 2 1-3L16 9h3z"/>',
    GRE:
        field(white) +
        [0, 1, 2, 3, 4].map((i) => rect(0, (i * 40) / 9, 30, 20 / 9, blue)).join('') +
        rect(0, 0, 11, 11, blue) +
        rect(4.5, 0, 2, 11, white) +
        rect(0, 4.5, 11, 2, white),
    YUG: horizontal(blue, white, red),
    EST: horizontal('#5a9bd1', '#292d32', white),
    LAT: field('#81343f') + rect(0, 8, 30, 4, white),
    LIT: horizontal(gold, green, red),
    BRA:
        field(green) + '<path fill="#e4b84b" d="M15 2l13 8-13 8-13-8z"/>' + disc(15, 10, 4.5, blue),
    ARG: horizontal('#83b5dd', white, '#83b5dd') + disc(15, 10, 2.4, gold),
    MEX: vertical(green, white, red) + disc(15, 10, 2.2, '#8a7543'),
    CAN: field(red) + '<g transform="scale(.43 .5)">' + union + '</g>' + rect(21, 7, 5, 6, white),
    AST:
        field(blue) +
        '<g transform="scale(.48 .5)">' +
        union +
        '</g>' +
        disc(21, 5, 1.3, white) +
        disc(25, 10, 1.2, white) +
        disc(19, 15, 1.2, white) +
        disc(11, 15, 1.4, white),
    NZL:
        field(blue) +
        '<g transform="scale(.48 .5)">' +
        union +
        '</g>' +
        disc(21, 5, 1.2, red) +
        disc(25, 10, 1.2, red) +
        disc(18, 11, 1.2, red) +
        disc(22, 16, 1.2, red),
};
export function nationFlag(tag: string): string {
    return svg('flag', '0 0 30 20', lookup(flags, tag.trim().toUpperCase(), neutralFlag));
}

// Side profiles for ground/sea equipment and plan views for aircraft.
const track = path('M4 15h16l2 2-2 3H4l-2-3z');
const tank = (turret: string) => track + path('M3 14l3-3h12l3 3z') + path(turret);
const gunWheel = circle(10, 16, 3) + path('M4 20l5-3h4l7 3-5-6H9z');
const plane = (wings: string) => path('M11 3l1-2 1 2 1 15 4 3v1l-6-2-6 2v-1l4-3z') + path(wings);
const hull = path('M2 14h20l-4 5H6z');
const equipment: Readonly<Record<string, string>> = {
    rifle: path('M2 13l5-3 6 1 1-2h3v2h5v2h-9l-3 4H7l1-3-5 3z'),
    support:
        path('M4 7h16v13H4z M8 4h8v3H8z') +
        '<path fill="none" stroke="currentColor" stroke-width="1.5" d="M12 10v7m-3-3.5h6"/>',
    artillery: gunWheel + path('M8 11l13-6 1 2-12 8H8z'),
    anti_tank: gunWheel + path('M7 11h7l8-3v2l-10 4H7z'),
    anti_air: gunWheel + path('M10 12l6-10 2 1-5 11h-3z M9 12l2-8 2 1-1 8z'),
    rocket_artillery: track + path('M5 11l13-8 3 5-13 7z'),
    truck: path('M2 7h12v8h2V8h4l3 5v4H2z') + circle(6, 18, 2.5) + circle(19, 18, 2.5),
    light_armor: tank('M8 10l2-4h5l2 4h5v1H8z'),
    armor: tank('M7 10l2-5h7l2 3h5v2H7z'),
    heavy_armor: tank('M5 10l3-6h10l2 3h3v2h-4v1z'),
    mechanized: track + path('M3 14V8h11l3 3h4v3z'),
    tank_destroyer: track + path('M3 14l2-7h11l4 4h3v2h-5v1z'),
    fighter: plane('M11 8L2 13v2l9-3z M13 8l9 5v2l-9-3z'),
    cas: plane('M11 7L3 10v5l8-2z M13 7l8 3v5l-8-2z'),
    bomber: plane('M11 7L1 12v3l10-2z M13 7l10 5v3l-10-2z') + path('M6 8h2v7H6z M16 8h2v7h-2z'),
    strategic_bomber:
        plane('M11 6L1 11v4l10-2z M13 6l10 5v4l-10-2z') +
        path('M4 9h2v6H4z M8 7h2v8H8z M14 7h2v8h-2z M18 9h2v6h-2z'),
    naval_bomber:
        plane('M11 8L2 11v3l9-1z M13 8l9 3v3l-9-1z') + path('M8 15h2v5H8z M14 15h2v5h-2z'),
    transport_plane: plane('M10 7L1 9v5l9-1z M14 7l9 2v5l-9-1z'),
    destroyer: hull + path('M8 13V9h5v4h5v1H5v-2h3z M11 9V6h1v3z'),
    cruiser: hull + path('M5 13v-2h3V8h6v5h3v-2h3v3H5z M10 8V5h1v3z'),
    battleship: hull + path('M4 13v-3h4V8h3V5h3v3h3v2h3v3z M5 9h5v1H5z M17 9h5v1h-5z'),
    carrier: path('M1 12h22l-5 7H6z M15 11V7h4v4z M17 7V4h1v3z'),
    submarine: path('M2 14l4-3h4V8h5v3h3l4 3-4 3H6z M12 8V5h3v1h-2v2z'),
    transport_ship: hull + path('M4 10h5v4H4z M10 8h5v6h-5z M16 11h5v3h-5z'),
    convoy: hull + path('M4 11h4V7h4v7H4z M13 10h7v4h-7z M10 7V4h1v3z'),
};
export function equipmentIcon(family: string): string {
    const key = family.trim().toLowerCase().replace(/[- ]/g, '_');
    const fallback = path('M4 6h16v12H4z M7 4h10v2H7z');
    return svg('equipment', '0 0 24 24', solid(lookup(equipment, key, fallback)));
}

const factory = path('M3 21V10l6 4V8l6 4V4h4l2 17z M7 17h2 M12 17h2 M17 17h2');
const map = path('M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16');
const science = path('M9 3h6 M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3 M7 15h10');
const government = path('M3 8l9-5 9 5z M5 10v8 M10 10v8 M14 10v8 M19 10v8 M3 21h18 M4 18h16');
const military = path('M12 3l8 3v7c0 4-4 7-8 9-4-2-8-5-8-9V6z M8 12l3 3 5-6');
const diplomacy = path('M3 5h18v12h-9l-5 4v-4H3z M7 9h10 M7 13h7');
const logistics =
    path('M3 5h12v12H3z M15 10h4l3 4v3h-7 M5 17v2 M19 17v2') + circle(6, 19, 2) + circle(19, 19, 2);
const ledger = path('M5 3h14v18H5z M8 3v18 M11 8h5 M11 12h5 M11 16h5');
const navigation: Readonly<Record<string, string>> = {
    map,
    overview: map,
    economy: factory,
    industry: factory,
    production: factory,
    resources: box,
    research: science,
    technology: science,
    politics: government,
    government,
    diplomacy,
    military,
    army: military,
    forces: military,
    theaters: map,
    intelligence: path('M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z') + circle(12, 12, 3),
    logistics,
    supply: logistics,
    trade: logistics,
    decisions: path('M5 4h14v17H5z M8 9l1 1 2-2 M8 15l1 1 2-2 M13 9h3 M13 15h3'),
    plans: path('M4 19l5-5 4 2 7-9 M15 7h5v5') + circle(4, 19, 1.5),
    ledger,
    personnel: ledger,
    chronicle: circle(12, 12, 9) + path('M12 7v5l4 2'),
};
export function navIcon(area: string): string {
    return svg('nav', '0 0 24 24', outline(lookup(navigation, area.trim().toLowerCase(), unknown)));
}
