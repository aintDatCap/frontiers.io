import assert from 'node:assert/strict';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { newWorld, save, load } from '../src/game';
import { decodeMapData } from '../src/map-raster';
import { dailyEconomy } from '../src/economy/economy';
import { dailySupply } from '../src/command/military';
import { dailyStrategy, ensureStrategy, setTradeEmbargo } from '../src/politics/strategy';
import { dailyAI, declareWar, dailyPolitics } from '../src/politics/diplomacy';
import { dailyGovernment } from '../src/politics/government';
import { dailyCampaign } from '../src/politics/campaign';
import {
    finishIndustryDay,
    INPUTS,
    damageProvinceIndustry,
    provinceIndustrialCapacity,
} from '../src/economy/industrial-core';
import { SECTORS } from '../src/economy/industry-types';

const days = Number(process.argv[2] ?? 180);
const stress = process.argv.includes('--stress');
const data = decodeMapData(JSON.parse(fs.readFileSync('public/map.json', 'utf8')));
const tags = ['USA', 'GER', 'JAP', 'ENG', 'ITA', 'SOV', 'POL'];
const w = newWorld(data, 'GER');
for (const n of Object.values(w.nations)) n.ai = true;
w.nations.GER.industry!.management = 'automatic';

const timings: number[] = [];
const report = () =>
    Object.fromEntries(
        tags
            .filter((t) => w.nations[t])
            .map((t) => {
                const n = w.nations[t],
                    i = n.industry!;
                const round = (v: number) => Math.round(v * 100) / 100;
                return [
                    t,
                    {
                        civilian: round(
                            i.civilianDemand ? i.civilianFulfilled / i.civilianDemand : 1,
                        ),
                        dissent: round(n.dissent),
                        money: round(n.resources.money),
                        coal: round(n.resources.coal),
                        fuel: round(n.resources.fuel),
                        supplies: round(n.resources.supplies),
                        installed: round(SECTORS.reduce((s, k) => s + i.installed[k], 0)),
                        output: i.lines.reduce((a, l) => a + l.output, 0),
                        tech: Object.values(n.tech).reduce((a, b) => a + b, 0),
                        projects: i.projects.length,
                        gear: Object.values(i.inventory).reduce((a, b) => a + b, 0),
                        trades: ensureStrategy(w).trades.filter(
                            (t) => t.to === n.tag || t.from === n.tag,
                        ).length,
                    },
                ];
            }),
    );
console.log(
    JSON.stringify({
        start: report(),
        provinces: w.provinces.length,
        nations: Object.keys(w.nations).length,
        units: w.units.length,
    }),
);
for (let d = 1; d <= days; d++) {
    if (stress && d === 30) {
        declareWar(w, 'GER', 'POL');
        setTradeEmbargo(w, 'ENG', 'GER', true);
        w.nations.GER.resources.coal = 0;
        for (const p of w.provinces)
            if (p.controller === 'GER' && p.industry) {
                p.industry.deposits.coal.developed *= 0.25;
                p.industry.hydro *= 0.25;
            }
    }
    if (stress && d === 60) {
        const p = w.provinces
            .filter((p) => p.controller === 'GER' && p.industry)
            .sort((a, b) => provinceIndustrialCapacity(b) - provinceIndustrialCapacity(a))[0];
        if (p) {
            damageProvinceIndustry(p, provinceIndustrialCapacity(p) * 0.5);
            p.controller = 'POL';
        }
    }
    const start = performance.now();
    w.hour += 24;
    dailyGovernment(w);
    dailyEconomy(w);
    dailyStrategy(w);
    dailySupply(w);
    dailyPolitics(w);
    dailyCampaign(w);
    dailyAI(w);
    for (const n of Object.values(w.nations)) {
        finishIndustryDay(n, false);
        const i = n.industry!;
        for (const k of INPUTS) {
            const f = i.flows[k];
            assert.ok(Number.isFinite(n.resources[k]) && n.resources[k] >= 0, n.tag + ': ' + k);
            assert.ok(
                Math.abs(
                    f.opening +
                        f.extraction +
                        f.imports -
                        f.exports +
                        f.produced -
                        f.used -
                        f.overflow -
                        f.closing,
                ) < 1e-5,
                n.tag + ': ledger ' + k,
            );
        }
        for (const s of SECTORS) assert.ok(i.used[s] <= i.effective[s] + 1e-6);
        for (const qty of Object.values(i.inventory))
            assert.ok(Number.isSafeInteger(qty) && qty >= 0);
        assert.equal(n.resources.energy, 0);
    }
    w.log = w.log.slice(-250);
    timings.push(performance.now() - start);
    if (d % 30 === 0 || d === days)
        console.log(JSON.stringify({ day: d, nations: report(), units: w.units.length }));
}
const raw = save(w),
    restored = load(raw);
assert.deepEqual(restored, w);
const sorted = timings.toSorted((a, b) => a - b);
console.log(
    JSON.stringify({
        days,
        stress,
        meanMs: timings.reduce((a, b) => a + b, 0) / days,
        p95Ms: sorted[Math.floor((days - 1) * 0.95)],
        saveBytes: Buffer.byteLength(raw),
        sha256: createHash('sha256').update(raw).digest('hex'),
    }),
);
