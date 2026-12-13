import manifest from './ui-art-manifest.json';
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
const rect = (x: number, y: number, w: number, h: number, fill: string) =>
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + fill + '"/>';
const lookup = (table: Readonly<Record<string, string>>, key: string, fallback: string) =>
    Object.prototype.hasOwnProperty.call(table, key) ? table[key] : fallback;

const unknown = path('M12 3l9 9-9 9-9-9z M12 8v5 M12 16v.1');
const assets = new Map(manifest.map((a) => [a.kind + '/' + a.id, a]));
function artwork(kind: string, id: string, css: string, height: number, maxWidth: number): string {
    const a = assets.get(kind + '/' + id);
    if (!a) return svg('missing', '0 0 24 24', outline(unknown));
    const scale = Math.min(height / a.height, maxWidth / a.width);
    return (
        '<img class="ui-icon ui-' +
        css +
        '" data-art="' +
        a.kind +
        '/' +
        a.id +
        '" src="' +
        a.path +
        '" width="' +
        Math.round(a.width * scale) +
        '" height="' +
        Math.round(a.height * scale) +
        '" alt="" aria-hidden="true" decoding="async">'
    );
}
export function resourceIcon(key: string): string {
    if (key === 'industry') return industryIcon('civilian');
    return artwork('resources', key.trim().toLowerCase(), 'resource', 32, 32);
}
export function industryIcon(key: string): string {
    return artwork('industries', key, 'industry', 48, 48);
}
export function researchIcon(key: string): string {
    return artwork('research', key, 'research', 32, 32);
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

const equipmentAliases: Record<string, string> = {
    medium_armor: 'armor',
    motorized: 'truck',
    bomber: 'tactical_bomber',
    ic: 'civilian',
    infrastructure: 'expand',
    port: 'shipbuilding',
    airbase: 'aircraft',
    fort: 'storage',
};
export function equipmentIcon(family: string): string {
    const key = family.trim().toLowerCase().replace(/[- ]/g, '_');
    const id = equipmentAliases[key] ?? key;
    if (assets.has('equipment/' + id)) return artwork('equipment', id, 'equipment', 64, 124);
    if (assets.has('industries/' + id)) return industryIcon(id);
    return svg('missing', '0 0 24 24', outline(unknown));
}
const navigation: Record<string, string> = {
    map: 'map',
    overview: 'map',
    economy: 'economy',
    industry: 'economy',
    production: 'production',
    research: 'science',
    technology: 'science',
    politics: 'government',
    government: 'government',
    diplomacy: 'diplomacy',
    theaters: 'map',
    intelligence: 'intelligence',
    decisions: 'ledger',
    plans: 'map',
    ledger: 'ledger',
    personnel: 'ledger',
    chronicle: 'ledger',
    military: 'military',
    army: 'military',
    forces: 'military',
    logistics: 'logistics',
    supply: 'logistics',
    trade: 'logistics',
};
export function navIcon(area: string): string {
    return artwork('navigation', navigation[area.trim().toLowerCase()] ?? 'map', 'nav', 32, 32);
}

// Original functional controls, separate from the painted catalog artwork.
// Decorative only: callers must provide the accessible name and state.
const controls = {
    close: 'M6 6l12 12M18 6L6 18',
    back: 'M10 5l-7 7 7 7M3 12h18',
    chevronDown: 'M6 9l6 6 6-6',
    chevronRight: 'M9 6l6 6-6 6',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    search: 'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0z',
    menu: 'M4 6h16M4 12h16M4 18h16',
    pause: 'M8 5h2v14H8zM14 5h2v14h-2z',
    play: 'M8 5l11 7-11 7z',
    fastForward: 'M4 5l8 7-8 7zM12 5l8 7-8 7z',
    check: 'M4 12l5 5L20 6',
    alert: 'M12 3l10 17H2zM12 9v5M12 17v.1',
    info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7v.1',
    layers: 'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
    target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 1v6M12 17v6M1 12h6M17 12h6',
    save: 'M4 3h13l3 3v15H4zM8 3v6h8V3M8 21v-8h8v8',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 6v6l4 2',
};

export function controlIcon(name: keyof typeof controls): string {
    return svg('control', '0 0 24 24', outline(path(controls[name])));
}
