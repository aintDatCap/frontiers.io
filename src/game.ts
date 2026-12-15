import { initializeManpower } from './personnel/manpower';
import { seedPopulation } from './personnel/population';
import { ensureGovernment, dailyGovernment } from './politics/government';
import type { World, Province, Nation, Unit, Resource } from './types';
import { note, atWar, dateOf } from './types';
import { dailyEconomy } from './economy/economy';
import { initializeIndustry, finishIndustryDay } from './economy/industrial-core';
import { initializeEquipment } from './economy/equipment';
import { initializeResearch } from './economy/research-system';
import { dailySupply, hourlyMilitary } from './command/military';
import { dailyPolitics, dailyAI, declareWar } from './politics/diplomacy';
import { dailyStrategy, ensureStrategy } from './politics/strategy';
import { hourlyOperations, ensureOperations } from './command/operations';
import { ensureCampaign, dailyCampaign } from './politics/campaign';
import { balanceFallback, applyScenarioHistory } from './politics/history';
import { hourlyPlans, reconcilePlanOrders } from './command/plans';
import { checkWorld } from './validation';
import { CAMPAIGN_SAVE_VERSION } from './save-format';
export interface MapRaster {
    width: number;
    height: number;
    ids: Int32Array | number[];
}
export interface MapData {
    provinces: import('./types').MapProvince[];
    names: Record<string, string>;
    capitals: Record<string, number>;
    raster?: MapRaster;
    source?: string;
    date?: string;
    initialUnits?: Unit[];
}
export const scenarios = [
    { id: '1936', name: 'The Road to War', year: 1936, month: 0, day: 1 },
    { id: '1939', name: 'Blitzkrieg', year: 1939, month: 8, day: 1 },
    { id: '1941', name: 'Barbarossa', year: 1941, month: 5, day: 22 },
    { id: '1944', name: 'The Longest Day', year: 1944, month: 5, day: 6 },
];
const colors: Record<string, number> = {
    GER: 0x929b99,
    FRA: 0x507dba,
    ENG: 0xb86569,
    USA: 0x759c80,
    SOV: 0xa84245,
    ITA: 0x83924f,
    JAP: 0xd9c38b,
    CHI: 0xc2a14c,
    POL: 0xbf92a2,
    CZE: 0x9a8ab1,
    AUS: 0xd2c3a2,
    HUN: 0x94a99c,
    ROM: 0xcda879,
    SPR: 0xc9a351,
    POR: 0x86ab87,
    FIN: 0x86a9bd,
    NOR: 0x997d89,
    SWE: 0x6d9bb9,
    CAN: 0xa26b64,
    AST: 0xb49b77,
};
const faction: Record<string, string> = {
    GER: 'Axis',
    ITA: 'Axis',
    JAP: 'Axis',
    ENG: 'Allies',
    FRA: 'Allies',
    CAN: 'Allies',
    AST: 'Allies',
    NZL: 'Allies',
    SAF: 'Allies',
    SOV: 'Comintern',
    MON: 'Comintern',
};
const majors = ['GER', 'SOV', 'ENG', 'FRA', 'USA', 'ITA', 'JAP', 'CHI'];
export function availableScenarios(data: MapData) {
    if (data.source !== 'local-hoi3') return scenarios;
    const date = new Date((data.date ?? '1936-01-01') + 'T00:00:00Z');
    return [
        {
            id: 'local-' + date.toISOString().slice(0, 10),
            name: 'Imported historical snapshot',
            year: date.getUTCFullYear(),
            month: date.getUTCMonth(),
            day: date.getUTCDate(),
        },
    ];
}
export const resources: Resource[] = [
    'coal',
    'oil',
    'metal',
    'aluminum',
    'copper',
    'rubber',
    'rares',
    'energy',
    'fuel',
    'supplies',
    'money',
    'manpower',
];
function stock(ic: number): Record<Resource, number> {
    return {
        energy: 0,
        coal: (ic * 90 + 500) / 2,
        metal: ic * 45 + 300,
        rares: (ic * 25 + 200) * 0.35,
        aluminum: (ic * 25 + 200) * 0.25,
        copper: (ic * 25 + 200) * 0.25,
        rubber: (ic * 25 + 200) * 0.15,
        oil: ic * 10 + 100,
        fuel: ic * 20 + 100,
        supplies: ic * 25 + 100,
        money: ic * 5 + 100,
        manpower: 0,
    };
}
export function newWorld(data: MapData, player: string, scenario = '1936'): World {
    const choices = availableScenarios(data),
        s = choices.find((x) => x.id === scenario) ?? choices[0];
    const seeds = new Map(data.provinces.map((p) => [p.id, p.ic]));
    const provinces = structuredClone(data.provinces).map(({ ic, ...p }) => p),
        nations: Record<string, Nation> = {},
        units: Unit[] = [];
    const provinceMap = new Map(provinces.map((p) => [p.id, p]));
    let id = 1;
    for (const [tag, capital] of Object.entries(data.capitals)) {
        const own = provinces.filter((p) => p.owner === tag),
            ic = own.reduce((a, p) => a + (seeds.get(p.id) ?? 0), 0),
            major = majors.includes(tag);
        const h = [...tag].reduce((a, c) => Math.imul(a, 31) + c.charCodeAt(0), 0) >>> 0;
        const color =
            colors[tag] ??
            ((95 + (h % 95)) << 16) | ((95 + ((h >>> 7) % 95)) << 8) | (90 + ((h >>> 15) % 100));
        const n: Nation = {
            tag,
            name: data.names[tag] ?? tag,
            color,
            capital,
            faction: faction[tag] ?? '',
            resources: stock(ic),
            leadership: Math.max(1, Math.sqrt(ic) * 1.5),
            unity: major ? 75 : 65,
            dissent: 0,
            neutrality: major ? 65 : 85,
            officers: 100,
            tech: { industry: 1, infantry: 1, agriculture: 1 },
            production: [],
            laws: {
                economy: 'basic',
                conscription: 'one-year',
                trade: 'free',
                press: 'free',
                mobilization: 'reserve',
            },
            relations: {},
            spies: {},
            leadershipBudget: { research: 65, officers: 15, diplomacy: 10, espionage: 10 },
            ai: tag !== player,
        };
        nations[tag] = n;
        const sites = own.filter((p) => p.vp > 0).sort((a, b) => b.vp - a.vp);
        const cap = provinces.find((p) => p.id === capital)!;
        const front = own
            .filter((p) =>
                p.neighbors.some(
                    (x) =>
                        provinceMap.get(x)?.terrain !== 'sea' && provinceMap.get(x)?.owner !== tag,
                ),
            )
            .sort(
                (a, b) =>
                    Math.hypot(a.x - cap.x, a.y - cap.y) - Math.hypot(b.x - cap.x, b.y - cap.y),
            );
        const add = (
            p: Province,
            kind: Unit['kind'],
            brigades: string[],
            parent: number | null,
            name: string,
        ) => {
            const u: Unit = {
                id: id++,
                name,
                tag,
                province: p.id,
                kind,
                brigades,
                strength: 100,
                organization: 80,
                supply: 100,
                fuel: 100,
                order: [],
                progress: 0,
                parent,
                experience: 0,
            };
            units.push(u);
            return u.id;
        };
        const hq = add(cap, 'hq', ['hq'], null, n.name + ' High Command');
        const positions = [
            ...new Set([cap, ...front.slice(0, major ? 9 : 2), ...sites.slice(0, major ? 5 : 1)]),
        ];
        for (const [i, p] of positions.entries())
            add(
                p,
                'land',
                major && i % 5 === 1
                    ? ['armor', 'motorized']
                    : ['infantry', 'infantry', 'artillery'],
                hq,
                i + 1 + 'ª ' + (major && i % 5 === 1 ? 'Armored' : 'Infantry') + ' Division',
            );
        if (major) {
            const air = sites.find((p) => p.airbase > 0);
            const port = own.find((p) => p.port > 2) ?? own.find((p) => p.port > 0);
            if (air) add(air, 'air', ['fighter'], null, '1st Fighter Wing');
            if (port) add(port, 'naval', ['destroyer', 'cruiser'], null, '1st Fleet');
        }
    }
    if (data.initialUnits?.length) {
        const imported = structuredClone(data.initialUnits),
            tags = new Set(imported.map((u) => u.tag)),
            start = Math.max(...imported.map((u) => u.id), 0) + 1;
        let next = start;
        const generated = units.filter((u) => !tags.has(u.tag)),
            ids = new Map(generated.map((u) => [u.id, next++]));
        units.splice(
            0,
            units.length,
            ...imported,
            ...generated.map((u) => ({
                ...u,
                id: ids.get(u.id)!,
                parent: u.parent === null ? null : (ids.get(u.parent) ?? null),
            })),
        );
        id = next;
    }
    for (const a of Object.values(nations))
        for (const b of Object.values(nations))
            if (a.tag !== b.tag) a.relations[b.tag] = a.faction && a.faction === b.faction ? 50 : 0;
    const w: World = {
        hour: Math.round((Date.UTC(s.year, s.month, s.day) - Date.UTC(1936, 0, 1)) / 3600000),
        seed: 12345,
        player: nations[player] ? player : nations.GER ? 'GER' : Object.keys(nations)[0],
        provinces,
        nations,
        units,
        wars: [],
        log: [],
        nextUnitId: id,
        scenario: s.id,
        mapSource: data.source ?? 'fallback',
    };
    for (const n of Object.values(nations)) n.ai = n.tag !== w.player;
    balanceFallback(w, seeds);
    seedPopulation(w);
    applyScenarioHistory(w, s.year, s.month, s.day);
    if (s.year >= 1939 && (provinces.length <= 1000 || data.source === 'local-hoi3')) {
        for (const [a, b] of [
            ['GER', 'POL'],
            ['GER', 'ENG'],
            ['GER', 'FRA'],
        ])
            declareWar(w, a, b);
    }
    if (s.year >= 1941 && (provinces.length <= 1000 || data.source === 'local-hoi3')) {
        declareWar(w, 'GER', 'SOV');
        declareWar(w, 'ITA', 'ENG');
    }
    if (s.year >= 1944 && (provinces.length <= 1000 || data.source === 'local-hoi3')) {
        if (nations.USA) nations.USA.faction = 'Allies';
        declareWar(w, 'USA', 'GER');
        declareWar(w, 'USA', 'JAP');
    }
    for (const tag of new Set(w.wars.flatMap((war) => war.split(':')))) {
        const n = w.nations[tag];
        if (n) {
            n.laws.mobilization = 'mobilized';
            n.laws.conscription = 'two-year';
        }
    }
    initializeManpower(w, new Set(data.initialUnits?.map((u) => u.tag)));
    initializeIndustry(w, seeds);
    initializeEquipment(w);
    initializeResearch(w);
    note(w, s.name + ' — campaign opened');
    ensureOperations(w);
    const st = ensureStrategy(w);
    for (const n of Object.values(w.nations)) st.diplomaticPoints[n.tag] = 5;
    dailySupply(w);
    dailyStrategy(w);
    for (const n of Object.values(w.nations)) finishIndustryDay(n, false);
    ensureCampaign(w);
    ensureGovernment(w);
    return w;
}
export function tick(w: World, hours = 1) {
    for (let i = 0; i < hours; i++) {
        if (ensureCampaign(w).end) break;
        w.hour++;
        hourlyPlans(w);
        hourlyOperations(w);
        hourlyMilitary(w);
        if (w.hour % 24 === 0) {
            dailyGovernment(w);
            dailyEconomy(w);
            dailyStrategy(w);
            dailySupply(w);
            dailyPolitics(w);
            historicalEvents(w);
            dailyCampaign(w);
            dailyAI(w);
            for (const n of Object.values(w.nations)) finishIndustryDay(n, false);
            w.log = w.log.slice(-250);
        }
        // Movement, casualties, surrender and policy changes can invalidate
        // an intent during this tick. Do not publish a stale ready plan.
        reconcilePlanOrders(w);
    }
}
function historicalEvents(w: World) {
    const d = dateOf(w).toISOString().slice(0, 10);
    const events: Record<string, [string, string, string][]> = {
        '1937-07-07': [['JAP', 'CHI', 'Marco Polo Bridge Incident']],
        '1939-09-01': [
            ['GER', 'POL', 'Invasion of Poland'],
            ['GER', 'ENG', 'War in Europe'],
            ['GER', 'FRA', 'War in Europe'],
        ],
        '1940-06-10': [
            ['ITA', 'FRA', 'Italy enters the war'],
            ['ITA', 'ENG', 'Italy enters the war'],
        ],
        '1941-06-22': [['GER', 'SOV', 'Operation Barbarossa']],
        '1941-12-07': [
            ['JAP', 'USA', 'Pacific War'],
            ['JAP', 'ENG', 'Pacific War'],
        ],
    };
    for (const [a, b, event] of events[d] ?? [])
        if (w.nations[a]?.ai && w.nations[b] && !atWar(w, a, b) && declareWar(w, a, b))
            w.log.push(d + ' · ' + event);
}
export function save(w: World) {
    return JSON.stringify({ format: 'frontiers.io', version: CAMPAIGN_SAVE_VERSION, world: w });
}
export function load(s: string): World {
    const data = JSON.parse(s);
    if (data?.format !== 'frontiers.io' || data?.version !== CAMPAIGN_SAVE_VERSION)
        throw Error(
            `Unsupported save format. This build requires a new campaign (version ${CAMPAIGN_SAVE_VERSION}). Existing files are unchanged.`,
        );
    return checkWorld(data.world);
}
