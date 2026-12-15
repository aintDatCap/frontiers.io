import { provinceIndustrialCapacity } from '../src/economy/industrial-core';
import { decodeMapData } from '../src/map-raster';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newWorld, tick, save, load, scenarios, type MapData } from '../src/game';
import { checkMap } from '../src/validation';
import { diplomacyAction, ensureCampaign, takeDecision } from '../src/politics/campaign';
import { issueOrder } from '../src/command/military';
import { runIndustryProjects } from '../src/economy/industrial-projects';
import { atWar } from '../src/types';
const data: MapData = decodeMapData(
    JSON.parse(fs.readFileSync(new URL('../public/map.json', import.meta.url), 'utf8')),
);

test('world raster has valid cells, reciprocal edges and controlled capitals', () => {
    const by = new Map(data.provinces.map((p) => [p.id, p]));
    assert.equal(by.size, data.provinces.length);
    assert.ok(data.raster);
    assert.equal(data.raster.ids.length, data.raster.width * data.raster.height);
    for (const id of data.raster.ids) assert.ok(by.has(id));
    for (const p of data.provinces)
        for (const id of p.neighbors) assert.ok(by.get(id)?.neighbors.includes(p.id));
    for (const [tag, id] of Object.entries(data.capitals)) {
        assert.equal(by.get(id)?.owner, tag);
        assert.notEqual(by.get(id)?.terrain, 'sea');
    }
});
test('historical presets and full-world save integrity', () => {
    for (const s of scenarios) {
        const w = newWorld(data, 'GER', s.id);
        checkMap(w, data);
        assert.ok(w.units.every((u) => w.provinces[u.province]?.id === u.province));
        assert.ok(Object.values(w.nations.GER.industry!.effective).some((v) => v > 0));
        if (s.year >= 1941) assert.ok(atWar(w, 'GER', 'SOV'));
        if (s.year === 1936) assert.equal(w.wars.length, 0);
        assert.equal(load(save(w)).hour, w.hour);
    }
});
test('full-world tick and malformed save rejection', () => {
    const w = newWorld(data, 'GER', '1939');
    tick(w, 24);
    const raw = save(w);
    assert.deepEqual(load(raw), w);
    const invalid = JSON.parse(raw);
    for (const field of ['weather', 'mobilized', 'convoyFleetInitialized']) {
        const broken = JSON.parse(raw);
        delete broken.world.strategy[field];
        assert.throws(() => load(JSON.stringify(broken)), /Invalid save/);
    }
    invalid.world.nations.GER.ic = 10;
    assert.throws(() => load(JSON.stringify(invalid)), /Invalid save/);
    delete invalid.world.nations.GER.ic;
    invalid.world.provinces[0].neighbors.push(99999999);
    assert.throws(() => load(JSON.stringify(invalid)), /Invalid save/);
    invalid.world.provinces[0].neighbors.pop();
    invalid.world.units[0].strength = -1;
    assert.throws(() => load(JSON.stringify(invalid)), /Invalid save/);
});
test('industrial decision queues a real investment, pays for work and cannot be repeated', () => {
    const w = newWorld(data, 'GER'),
        n = w.nations.GER,
        i = n.industry!;
    const p = w.provinces.find((p) => p.id === n.capital)!;
    const old = provinceIndustrialCapacity(p),
        before = n.resources.money,
        metal = n.resources.metal;
    assert.equal(takeDecision(w, 'GER', 'industrial-program'), true);
    assert.equal(provinceIndustrialCapacity(p), old);
    assert.equal(n.resources.money, before);
    assert.equal(n.resources.metal, metal);
    assert.equal(takeDecision(w, 'GER', 'industrial-program'), false);
    const j = i.projects[0],
        sites = new Map([[p.id, p]]);
    n.resources.energy = 100;
    runIndustryProjects(w, n, sites);
    assert.ok(j.progress > 0 && j.progress < j.work);
    assert.ok(n.resources.money < before && n.resources.metal < metal);
    assert.equal(provinceIndustrialCapacity(p), old);
    j.progress = j.work - 0.01;
    runIndustryProjects(w, n, sites);
    assert.equal(i.projects.length, 0);
    assert.ok(Math.abs(provinceIndustrialCapacity(p) - old - 1) < 1e-8);
});
test('nonaggression and military access are enforced by diplomatic actions and movement', () => {
    const w = newWorld(data, 'GER');
    const a = w.nations.GER,
        b = w.nations.POL;
    a.neutrality = 0;
    b.relations.GER = 40;
    a.relations.POL = 40;
    assert.equal(diplomacyAction(w, 'GER', 'POL', 'nonaggression'), true);
    assert.equal(diplomacyAction(w, 'GER', 'POL', 'declare-war'), false);
    const p = w.provinces.find(
        (p) =>
            p.controller === 'GER' &&
            p.neighbors.some((id) => w.provinces[id]?.controller === 'POL'),
    )!;
    const dest = p.neighbors.find((id) => w.provinces[id]?.controller === 'POL')!;
    const u = w.units.find((u) => u.tag === 'GER' && u.kind === 'land')!;
    u.province = p.id;
    u.order = [];
    assert.equal(issueOrder(w, u.id, dest), false);
    assert.equal(diplomacyAction(w, 'GER', 'POL', 'access'), true);
    assert.equal(issueOrder(w, u.id, dest), true);
    assert.equal(ensureCampaign(w).agreements.length, 2);
});
