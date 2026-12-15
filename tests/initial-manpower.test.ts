import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newWorld, scenarios, tick } from '../src/game';
import { decodeMapData } from '../src/map-raster';
import {
    deployedPersonnel,
    manpowerState,
    populationTotals,
    trainingPersonnel,
    unavailableLosses,
} from '../src/personnel/manpower';
import { queueResearchGoal } from '../src/economy/research-system';
import { applyCustomSetup, createCustomSetup } from '../src/custom';
import type { World } from '../src/types';

const data = decodeMapData(
    JSON.parse(fs.readFileSync(new URL('../public/map.json', import.meta.url), 'utf8')),
);
const smallNations = [
    { tag: 'AND', population: 5000, hasArmy: false },
    { tag: 'SAN', population: 14000, hasArmy: false },
    { tag: 'LIE', population: 10000, hasArmy: false },
    { tag: 'LUX', population: 300000, hasArmy: true },
    { tag: 'ALB', population: 1050000, hasArmy: true },
];

function deployed(w: World, tag: string) {
    return deployedPersonnel(w.units.filter((u) => u.tag === tag));
}

test('real map scenario formations fit the controlled recruiting ceiling', () => {
    for (const scenario of scenarios) {
        const w = newWorld(data, 'AND', scenario.id);
        const ids = new Set(w.units.map((u) => u.id));
        for (const u of w.units) {
            assert.ok(u.parent === null || ids.has(u.parent));
            assert.equal(w.provinces[u.province].controller, u.tag);
        }
        for (const n of Object.values(w.nations)) {
            const { recruitable } = populationTotals(w, n);
            const people = deployed(w, n.tag);
            assert.ok(people <= Math.floor(recruitable * 0.75), n.tag + ' ' + scenario.id);
            assert.equal(n.resources.manpower, Math.floor((recruitable - people) * 0.65));
        }
        assert.ok(deployed(w, 'GER') > 50000, 'majors retain their viable formations');
        if (scenario.id !== '1936') continue;
        for (const { tag, population, hasArmy } of smallNations) {
            const n = w.nations[tag];
            assert.equal(populationTotals(w, n).population, population, tag);
            assert.equal(deployed(w, tag) > 0, hasArmy, tag);
            assert.ok(n.resources.manpower > 0, tag);
        }
        const custom = createCustomSetup('AND');
        custom.deployments = [{ item: 'infantry', province: w.nations.AND.capital, count: 1 }];
        const before = structuredClone(w.nations.AND.resources);
        const result = applyCustomSetup(w, custom);
        assert.equal(result.ok, false);
        assert.ok(result.errors.includes('Insufficient manpower'));
        assert.deepEqual(w.nations.AND.resources, before);
        assert.equal(deployed(w, 'AND'), 0);
    }
});

test('real map microstates and minors keep workers, research and manufacture over 30 days', () => {
    const w = newWorld(data, 'AND');
    // Controlled peacetime proof: no AI decisions change the selected nations' policy.
    for (const n of Object.values(w.nations)) n.ai = false;
    const output = new Map<string, number>();
    for (const { tag } of smallNations) {
        assert.ok(queueResearchGoal(w, tag, 'industry:2'), tag);
        output.set(tag, 0);
    }
    for (let day = 0; day < 30; day++) {
        tick(w, 24);
        for (const { tag } of smallNations) {
            const n = w.nations[tag];
            const { population, recruitable } = populationTotals(w, n);
            const unavailable =
                deployed(w, tag) + trainingPersonnel(n) + unavailableLosses(manpowerState(n));
            assert.ok(unavailable + n.resources.manpower <= recruitable, tag);
            assert.ok(n.industry!.workforce >= population * 0.4, tag);
            assert.ok(n.industry!.skilled > 0, tag);
            assert.ok(n.researchSystem!.capacity > 0, tag);
            output.set(
                tag,
                output.get(tag)! + n.industry!.lines.reduce((sum, line) => sum + line.produced, 0),
            );
        }
    }
    assert.equal(w.hour, 30 * 24);
    for (const { tag } of smallNations) {
        const n = w.nations[tag];
        assert.ok((output.get(tag) ?? 0) > 0, tag + ' produced equipment');
        assert.ok(
            n.tech.industry >= 2 || n.researchSystem!.programs['industry:2'].progress > 0,
            tag + ' advanced research',
        );
    }
});
