import type { World, Province, Resource, Unit } from '../types';
import { warKey, clearUnitCommand } from '../types';

// Synthetic campaign presets: these are game-balance estimates, not a
// historical database. The fallback raster uses modern outlines and coarse
// cells, so borders, overseas possessions and fronts are necessarily schematic.
// Imported local maps and tiny test fixtures must not be modified.
function isFallback(w: World): boolean {
    return w.provinces.length > 1000 && (w.mapSource === undefined || w.mapSource === 'fallback');
}

type EconomyPreset = {
    ic: number;
    leadership: number;
    // Daily output relative to base IC; daily factory inputs are 2 energy,
    // 1 metal and 0.5 rares per effective IC. Oil is refined separately.
    energy: number;
    metal: number;
    rares: number;
    oil: number;
};
const economies: Record<string, EconomyPreset> = {
    USA: { ic: 280, leadership: 30, energy: 3.5, metal: 1.6, rares: 0.8, oil: 0.9 },
    SOV: { ic: 165, leadership: 19, energy: 3.0, metal: 1.4, rares: 0.65, oil: 0.55 },
    GER: { ic: 145, leadership: 25, energy: 2.9, metal: 1.05, rares: 0.3, oil: 0.08 },
    ENG: { ic: 125, leadership: 24, energy: 2.8, metal: 1.1, rares: 0.85, oil: 0.2 },
    FRA: { ic: 90, leadership: 17, energy: 2.5, metal: 1.15, rares: 0.5, oil: 0.12 },
    JAP: { ic: 85, leadership: 17, energy: 1.7, metal: 0.75, rares: 0.23, oil: 0.035 },
    ITA: { ic: 60, leadership: 12, energy: 1.5, metal: 0.75, rares: 0.26, oil: 0.06 },
    CHI: { ic: 45, leadership: 8, energy: 2.5, metal: 1.1, rares: 0.48, oil: 0.06 },
};
const outputs = ['energy', 'metal', 'rares', 'oil'] as const;
function landByOwner(w: World): Map<string, Province[]> {
    const groups = new Map<string, Province[]>();
    for (const p of w.provinces)
        if (p.terrain !== 'sea') {
            let list = groups.get(p.owner);
            if (!list) {
                list = [];
                groups.set(p.owner, list);
            }
            list.push(p);
        }
    return groups;
}
const finite = (x: number | undefined) => (Number.isFinite(x) ? Math.max(0, x!) : 0);
// Preserve the spatial distribution of existing industrial hubs and deposits.
// Assign the final residue to the last weighted site to avoid rounding drift.
function distribute(
    sites: Province[],
    total: number,
    weight: (p: Province) => number,
    put: (p: Province, v: number) => void,
): void {
    const weights = sites.map(weight);
    const sum = weights.reduce((a, b) => a + b, 0);
    if (!sum) return;
    let remainder = total;
    let last = weights.length - 1;
    while (last >= 0 && weights[last] === 0) last--;
    for (let i = 0; i < sites.length; i++) {
        const amount = i === last ? Math.max(0, remainder) : (total * weights[i]) / sum;
        put(sites[i], amount);
        remainder -= amount;
    }
}
export function balanceFallback(w: World, seeds: Map<number, number>): void {
    if (!isFallback(w)) return;
    const groups = landByOwner(w);
    for (const n of Object.values(w.nations)) {
        const sites = groups.get(n.tag);
        if (!sites?.length) continue;
        const preset = economies[n.tag];
        const raw = sites.reduce((a, p) => a + finite(seeds.get(p.id)), 0);
        // Area-based background factories otherwise make huge low-density
        // territories richer than major powers. Keep city hubs dominant.
        const hubs = sites.reduce((a, p) => a + finite(p.vp), 0);
        const target =
            preset?.ic ??
            Math.min(48, Math.max(2, Math.round(hubs * 0.45 + Math.sqrt(sites.length) * 0.4)));
        const capital = sites.find((p) => p.id === n.capital) ?? sites[0];
        distribute(
            sites,
            target,
            (p) => (raw > 0 ? finite(seeds.get(p.id)) : p === capital ? 1 : 0),
            (p, v) => {
                seeds.set(p.id, v);
            },
        );
        for (const k of outputs) {
            const deposits = sites.reduce((a, p) => a + finite(p.resources[k]), 0);
            // Minor powers retain a modest but useful economy, with some
            // oil-exporting exceptions represented by their existing deposits.
            const ratio = preset?.[k] ?? { energy: 2.1, metal: 1.05, rares: 0.48, oil: 0.08 }[k];
            const total = target * ratio;
            distribute(
                sites,
                total,
                (p) => (deposits > 0 ? finite(p.resources[k]) : p === capital ? 1 : 0),
                (p, v) => {
                    if (v > 0 || p.resources[k] !== undefined) p.resources[k] = v;
                },
            );
        }
        n.leadership = preset?.leadership ?? Math.max(1, Math.min(10, Math.sqrt(target) * 0.8));
        // Several weeks of inputs are available before deficits force trade.
        const stocks: Record<Resource, number> = {
            energy: 0,
            coal: (target * 110 + 200) / 2,
            metal: target * 65 + 100,
            rares: (target * 35 + 60) * 0.35,
            aluminum: (target * 35 + 60) * 0.25,
            copper: (target * 35 + 60) * 0.25,
            rubber: (target * 35 + 60) * 0.15,
            oil: target * 12 + 50,
            fuel: target * 22 + 50,
            supplies: target * 22 + 80,
            money: target * 6 + 50,
            manpower: 0,
        };
        for (const k of Object.keys(stocks) as Resource[]) n.resources[k] = stocks[k];
    }
}

const distance = (a: Province, b: Province) => {
    const dx = Math.abs(a.x - b.x);
    return Math.min(dx, 360 - dx) ** 2 + (a.y - b.y) ** 2;
};
function bestSite(sites: Province[], origin: Province | undefined): Province | undefined {
    let best: Province | undefined;
    for (const p of sites) {
        if (
            !best ||
            (origin ? distance(p, origin) - distance(best, origin) : best.vp - p.vp) < 0 ||
            ((origin ? distance(p, origin) === distance(best, origin) : p.vp === best.vp) &&
                (p.vp > best.vp || (p.vp === best.vp && p.id < best.id)))
        )
            best = p;
    }
    return best;
}
function repairPositions(w: World): void {
    const byId = new Map(w.provinces.map((p) => [p.id, p]));
    const controlled = new Map<string, Province[]>();
    for (const p of w.provinces)
        if (p.terrain !== 'sea') {
            let list = controlled.get(p.controller);
            if (!list) {
                list = [];
                controlled.set(p.controller, list);
            }
            list.push(p);
        }
    for (const n of Object.values(w.nations)) {
        const current = byId.get(n.capital);
        const candidates = controlled.get(n.tag) ?? [];
        if (current?.controller !== n.tag || current.terrain === 'sea') {
            const owned = candidates.filter((p) => p.owner === n.tag);
            const replacement = bestSite(owned.length ? owned : candidates, undefined);
            if (replacement) n.capital = replacement.id;
            // A completely occupied nation retains its nominal capital.
        }
    }
    const suitable = (p: Province, u: Unit) =>
        p.terrain !== 'sea' &&
        p.controller === u.tag &&
        (u.kind !== 'naval' || p.port > 0) &&
        (u.kind !== 'air' || p.airbase > 0);
    w.units = w.units.filter((u) => {
        const old = byId.get(u.province);
        if (old && suitable(old, u)) return true;
        const sites = (controlled.get(u.tag) ?? []).filter((p) => suitable(p, u));
        const replacement = bestSite(sites, old);
        if (!replacement) return false;
        u.province = replacement.id;
        clearUnitCommand(u);
        return true;
    });
    const units = new Map(w.units.map((u) => [u.id, u]));
    for (const u of w.units)
        if (u.parent !== null && units.get(u.parent)?.tag !== u.tag) u.parent = null;
}
export function applyScenarioHistory(w: World, year: number, month: number, day: number): void {
    if (!isFallback(w) || year <= 1936) return;
    // Month is zero-based, matching Date.UTC and the game's scenario records.
    const date = Date.UTC(year, month, day);
    const since = (y: number, m: number, d: number) => date >= Date.UTC(y, m - 1, d);
    if (!Number.isFinite(date)) return;
    const exists = (t: string) => !!w.nations[t];
    const faction = (t: string, f: string) => {
        if (exists(t)) w.nations[t].faction = f;
    };
    const war = (a: string, b: string) => {
        const key = warKey(a, b);
        if (a !== b && exists(a) && exists(b) && !w.wars.includes(key)) w.wars.push(key);
    };
    const peace = (a: string, b: string) => {
        w.wars = w.wars.filter((k) => k !== warKey(a, b));
    };
    // Annexation changes legal ownership and control; military occupation
    // only changes the controller. Predicates refer to coarse lon/lat cells.
    const change = (
        from: string,
        to: string,
        annex: boolean,
        test: (p: Province) => boolean = () => true,
    ) => {
        if (!exists(to)) return;
        for (const p of w.provinces)
            if (p.terrain !== 'sea' && p.owner === from && test(p)) {
                if (annex) {
                    p.owner = to;
                    if (from === 'AUS' && to === 'GER') p.coreTag = to;
                }
                p.controller = to;
            }
    };
    if (since(1937, 7, 7)) {
        faction('MAN', 'Axis');
        war('JAP', 'CHI');
        war('MAN', 'CHI');
        change('CHI', 'JAP', false, (p) => p.x > 115 && p.y > 31 && p.y < 41);
    }
    if (since(1938, 3, 12)) change('AUS', 'GER', true);
    if (since(1938, 9, 30))
        change('CZE', 'GER', true, (p) => p.x < 13.2 || (p.y > 50.2 && p.x < 17.5));
    if (since(1939, 3, 15)) change('CZE', 'GER', false, (p) => p.x < 18.6);
    if (since(1939, 4, 7)) change('ALB', 'ITA', true);
    if (since(1939, 9, 1)) war('GER', 'POL');
    if (since(1939, 9, 3)) {
        war('GER', 'ENG');
        war('GER', 'FRA');
        faction('POL', 'Allies');
    }
    if (since(1939, 9, 17)) change('POL', 'SOV', false, (p) => p.x > 24);
    if (since(1939, 10, 6)) change('POL', 'GER', false, (p) => p.x <= 24);
    if (since(1939, 11, 30) && !since(1940, 3, 13)) war('SOV', 'FIN');
    if (since(1940, 3, 13)) change('FIN', 'SOV', true, (p) => p.x > 27 && p.y < 62);
    if (since(1940, 4, 9)) {
        change('DEN', 'GER', false, (p) => p.x > 7 && p.x < 16 && p.y < 58);
        war('GER', 'DEN');
        war('GER', 'NOR');
        faction('NOR', 'Allies');
    }
    if (since(1940, 6, 10)) {
        change('NOR', 'GER', false);
        war('ITA', 'ENG');
        war('ITA', 'FRA');
    }
    if (since(1940, 5, 10)) {
        for (const t of ['BEL', 'HOL', 'LUX']) {
            war('GER', t);
            faction(t, 'Allies');
        }
    }
    if (since(1940, 5, 28)) {
        change('BEL', 'GER', false, (p) => p.y > 48 && p.x > 2 && p.x < 7);
        change('HOL', 'GER', false, (p) => p.y > 50 && p.x > 3 && p.x < 8);
        change('LUX', 'GER', false);
    }
    if (since(1940, 6, 22))
        change(
            'FRA',
            'GER',
            false,
            (p) => p.x > -6 && p.x < 9 && p.y > 42 && (p.y > 46.5 || p.x < -0.5),
        );
    if (since(1940, 6, 28)) change('ROM', 'SOV', true, (p) => p.x > 26.5 && p.y > 45 && p.y < 49);
    if (since(1940, 8, 6)) for (const t of ['EST', 'LAT', 'LIT']) change(t, 'SOV', true);
    if (since(1940, 11, 23)) {
        faction('HUN', 'Axis');
        faction('ROM', 'Axis');
    }
    if (since(1941, 3, 1)) faction('BUL', 'Axis');
    if (since(1941, 4, 30)) {
        for (const t of ['YUG', 'GRE']) {
            war('GER', t);
            war('ITA', t);
            faction(t, 'Allies');
        }
        change('YUG', 'GER', false, (p) => p.y > 43);
        change('YUG', 'ITA', false, (p) => p.y <= 43);
        change('GRE', 'GER', false, (p) => p.y > 40);
        change('GRE', 'ITA', false, (p) => p.y <= 40);
    }
    if (since(1941, 6, 22)) {
        war('GER', 'SOV');
        war('ROM', 'SOV');
        war('HUN', 'SOV');
        if (since(1941, 6, 25)) war('FIN', 'SOV');
    }
    if (since(1941, 10, 1)) {
        change('SOV', 'GER', false, (p) => p.x > 22 && p.x < 33 && p.y > 46 && p.y < 59);
        change('CHI', 'JAP', false, (p) => p.x > 113 && p.y > 25 && p.y < 42);
    }
    if (since(1941, 12, 7)) {
        faction('USA', 'Allies');
        war('USA', 'JAP');
        war('ENG', 'JAP');
    }
    if (since(1941, 12, 11)) {
        war('GER', 'USA');
        war('ITA', 'USA');
    }
    if (since(1942, 5, 1)) {
        change('USA', 'JAP', false, (p) => p.x > 115 && p.x < 128 && p.y > 4 && p.y < 22);
        change('HOL', 'JAP', false, (p) => p.x > 95 && p.x < 142 && p.y < 7 && p.y > -12);
        change('ENG', 'JAP', false, (p) => p.x > 96 && p.x < 112 && p.y < 23 && p.y > -2);
    }
    if (since(1942, 9, 1)) {
        change('SOV', 'GER', false, (p) => p.x > 22 && p.x < 42 && p.y > 46 && p.y < 58);
        change('SOV', 'GER', false, (p) => p.x > 33 && p.x < 44 && p.y > 43 && p.y < 49);
    }
    if (since(1942, 11, 11))
        change('FRA', 'GER', false, (p) => p.x > -6 && p.x < 9 && p.y > 42 && p.y < 52);
    if (since(1943, 2, 2)) change('SOV', 'SOV', false, (p) => p.x > 36 && p.y < 50);
    if (since(1943, 5, 13)) {
        change('ITA', 'ENG', false, (p) => p.x > 8 && p.x < 26 && p.y > 19 && p.y < 34);
        change('FRA', 'FRA', false, (p) => p.x > -18 && p.x < 12 && p.y > 19 && p.y < 38);
    }
    if (since(1943, 9, 8)) {
        faction('ITA', 'Allies');
        for (const t of ['ENG', 'FRA', 'USA', 'SOV', 'GRE', 'YUG']) peace('ITA', t);
        war('ITA', 'GER');
        change('ITA', 'GER', false, (p) => p.x > 6 && p.x < 19 && p.y > 42);
        change('ITA', 'ITA', false, (p) => p.x > 6 && p.x < 19 && p.y > 35 && p.y <= 42);
    }
    if (since(1944, 1, 1)) change('SOV', 'SOV', false, (p) => p.x > 30 && p.y < 53);
    if (since(1944, 6, 6)) {
        change('ITA', 'ITA', false, (p) => p.x > 6 && p.x < 19 && p.y > 35 && p.y < 43.5);
        change('FRA', 'ENG', false, (p) => p.x > -2 && p.x < 0.5 && p.y > 49 && p.y < 50);
    }
    if (since(1944, 8, 25)) {
        change('FRA', 'FRA', false, (p) => p.x > -6 && p.x < 9 && p.y > 42 && p.y < 52);
        change('SOV', 'SOV', false, (p) => p.x > 23 && p.y > 44);
        faction('ROM', 'Allies');
        peace('ROM', 'SOV');
        war('ROM', 'GER');
    }
    if (since(1944, 9, 19)) peace('FIN', 'SOV');
    // Faction changes must not leave the initial diplomatic relationships
    // inconsistent with the new setup.
    const nations = Object.values(w.nations);
    const wars = new Set(w.wars);
    for (const a of nations)
        for (const b of nations)
            if (a.tag !== b.tag) {
                if (wars.has(warKey(a.tag, b.tag))) a.relations[b.tag] = -100;
                else if (a.faction && a.faction === b.faction) a.relations[b.tag] = 50;
                else if (a.relations[b.tag] === 50) a.relations[b.tag] = 0;
            }
    repairPositions(w);
}
