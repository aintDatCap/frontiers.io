import type { Province, World } from '../types';
// Rounded synthetic 1936 baselines in millions; not a verified census dataset.
const POP: Record<string, number> = {
    GER: 67.4,
    SOV: 162,
    USA: 128,
    ENG: 46.5,
    FRA: 41.5,
    ITA: 43,
    JAP: 69,
    CHI: 450,
    MAN: 32,
    POL: 34,
    CZE: 15.2,
    AUS: 6.8,
    HUN: 9.1,
    ROM: 19.3,
    YUG: 15.4,
    SPR: 24.7,
    POR: 7.3,
    FIN: 3.7,
    NOR: 2.9,
    SWE: 6.3,
    DEN: 3.7,
    HOL: 8.5,
    BEL: 8.3,
    SCH: 4.2,
    IRE: 3,
    LUX: 0.3,
    LIT: 2.5,
    LAT: 1.9,
    EST: 1.1,
    ICE: 0.12,
    ALB: 1.05,
    GRE: 7,
    BUL: 6.2,
    TUR: 16.5,
    CAN: 11,
    AST: 6.8,
    NZL: 1.6,
    SAF: 9.5,
    MEX: 18.5,
    BRA: 40,
    ARG: 12.8,
    CHL: 4.5,
    PERU: 6.2,
    BOL: 2.3,
    COL: 8.6,
    ECU: 2.3,
    VEN: 3.5,
    URU: 2,
    PAR: 0.9,
    PAN: 0.55,
    NIC: 0.7,
    COS: 0.6,
    HON: 0.95,
    ELS: 1.5,
    GUA: 2.3,
    HAI: 2.5,
    DOM: 1.5,
    CUB: 4.1,
    EGY: 15.8,
    ETH: 11,
    LIB: 1.2,
    SAU: 3.2,
    IRQ: 3.8,
    PER: 14,
    AFG: 7,
    NEP: 6,
    BHU: 0.35,
    MON: 0.75,
    SIA: 14.5,
    AND: 0.005,
    VAT: 0.001,
    LIE: 0.01,
    SAN: 0.014,
    MO2: 0.024,
    MO1: 0.014,
    BER: 0.03,
    PIT: 0.0002,
    COO: 0.012,
    NAU: 0.003,
    MAL: 0.08,
    MAC: 0.12,
    IND: 0.001,
    ASH: 0.0001,
    STM: 0.004,
    STB: 0.003,
};
const metropolitan = (p: Province) => {
    const { x, y, owner } = p;
    switch (owner) {
        case 'ENG':
            return x >= -11 && x <= 3 && y >= 49 && y <= 61;
        case 'FRA':
            return x >= -6 && x <= 10 && y >= 41 && y <= 52;
        case 'ITA':
            return x >= 6 && x <= 19 && y >= 35 && y <= 48;
        case 'JAP':
            return x >= 128 && x <= 146 && y >= 30 && y <= 46;
        case 'HOL':
            return x >= 3 && x <= 8 && y >= 50 && y <= 54;
        case 'BEL':
            return x >= 2 && x <= 7 && y >= 49 && y <= 52;
        case 'POR':
            return x >= -32 && x <= -6 && y >= 32 && y <= 43;
        case 'DEN':
            return x >= 8 && x <= 16 && y >= 54 && y <= 58;
        case 'USA':
            return x >= -170 && x <= -60 && y >= 24 && y <= 72;
        default:
            return true;
    }
};
const colonialRegion = (p: Province): [string, number] => {
    const { x, y, owner } = p;
    if (owner === 'ENG' && x >= 60 && x <= 100 && y >= 5 && y <= 38) return ['British India', 350];
    if (owner === 'ENG' && x > 90 && x < 120 && y < 25 && y > -10)
        return ['British Southeast Asia', 17];
    if (owner === 'ENG') return ['Other British territories', 55];
    if (owner === 'FRA' && x > 95 && x < 110 && y > 0 && y < 30) return ['French Indochina', 23];
    if (owner === 'FRA') return ['Other French territories', 43];
    if (owner === 'HOL') return ['Dutch overseas', 61];
    if (owner === 'BEL') return ['Belgian overseas', 10];
    if (owner === 'JAP') return ['Japanese overseas', 28];
    if (owner === 'ITA') return ['Italian overseas', 2];
    if (owner === 'POR') return ['Portuguese overseas', 8];
    if (owner === 'USA') return ['US overseas', 2];
    return [owner + ' overseas', 0.2];
};
export function seedPopulation(w: World): void {
    const groups = new Map<string, { total: number; sites: Province[] }>();
    for (const p of w.provinces) {
        if (p.terrain === 'sea') {
            p.population = 0;
            p.coreTag = '';
            continue;
        }
        if (p.population !== undefined && p.coreTag !== undefined) continue;
        const core = w.provinces.length < 1000 || metropolitan(p);
        p.coreTag = core ? p.owner : '';
        const [key, millions] = core ? [p.owner, POP[p.owner] ?? 0] : colonialRegion(p);
        let g = groups.get(key);
        if (!g) {
            g = { total: Math.round(millions * 1e6), sites: [] };
            groups.set(key, g);
        }
        g.sites.push(p);
    }
    for (const { total, sites } of groups.values()) {
        // All cells have residents; urban hubs and infrastructure concentrate them.
        const weights = sites.map(
            (p) =>
                (p.terrain === 'desert' ? 0.12 : p.terrain === 'mountain' ? 0.5 : 1) *
                (0.25 + p.infrastructure / 100 + p.vp * 6 + (p.terrain === 'urban' ? 8 : 0)),
        );
        const sum = weights.reduce((a, b) => a + b, 0);
        const budget = total || Math.max(100000, Math.round(sum * 10000));
        let used = 0;
        for (let i = 0; i < sites.length; i++) {
            const amount =
                i === sites.length - 1 ? budget - used : Math.floor((budget * weights[i]) / sum);
            sites[i].population = amount;
            used += amount;
        }
    }
}
export const populationAt = (w: World, p: Province) =>
    Math.round((p.population ?? 0) * (1 + (Math.max(0, w.hour / 24) * 0.008) / 365));
