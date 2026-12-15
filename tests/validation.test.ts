import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, tick, save, load } from '../src/game';
import { queueProduction } from '../src/economy/economy';
import { queueIndustryProject } from '../src/economy/industrial-projects';
import { pauseResearchGoal, queueResearchGoal } from '../src/economy/research-system';
import type { MapProvince } from '../src/types';

function province(id: number, tag: string, neighbors: number[]): MapProvince {
    return {
        id,
        name: 'P' + id,
        owner: tag,
        controller: tag,
        neighbors,
        terrain: 'plains',
        x: id,
        y: 0,
        ic: 100,
        vp: 10,
        infrastructure: 100,
        port: 0,
        airbase: 0,
        fort: 0,
        resources: {},
        supply: 0,
    };
}
function fixture() {
    return newWorld(
        {
            provinces: [province(0, 'GER', [1]), province(1, 'POL', [0])],
            names: { GER: 'Germany', POL: 'Poland' },
            capitals: { GER: 0, POL: 1 },
        },
        'GER',
    );
}

function reject(raw: string, path: (string | number)[], value: unknown, pattern = /Invalid save/) {
    const data = JSON.parse(raw);
    let node = data.world;
    for (const key of path.slice(0, -1)) node = node[key];
    node[path.at(-1)!] = value;
    assert.throws(() => load(JSON.stringify(data)), pattern, path.join('.'));
}

test('required campaign, government, strategy and operations are validated at the save boundary', () => {
    const raw = save(fixture());
    for (const field of ['campaign', 'government', 'strategy', 'operations']) {
        reject(raw, [field], undefined);
        reject(raw, [field], []);
    }
    for (const [path, value] of [
        [['campaign', 'observation'], { units: null, provinces: {} }],
        [['campaign', 'statistics'], { GER: null }],
        [['campaign', 'agreements'], [null]],
        [['campaign', 'policies'], { GER: 'unknown' }],
        [['government', 'nations', 'GER', 'parties', 'liberal'], null],
        [['government', 'nations', 'GER', 'rulingParty'], 'unknown'],
        [['government', 'nations', 'GER', 'ministers'], {}],
        [['government', 'occupations'], { 0: null }],
        [['strategy', 'intelligence'], [null]],
        [['strategy', 'leaders'], { 1: null }],
        [['strategy', 'equipmentShipments'], { day: 0, ports: null, hulls: {} }],
        [['operations', 'active'], []],
        [['operations', 'navalControl'], { 0: -1 }],
    ] as const)
        reject(raw, [...path], value);
});

test('daily cursors reject future and skipped processing but preserve initial and paused research saves', () => {
    const w = fixture();
    assert.ok(queueResearchGoal(w, 'GER', 'armor'));
    assert.ok(pauseResearchGoal(w, 'GER', 'armor', true));
    assert.deepEqual(load(save(w)), w);
    tick(w, 25);
    assert.deepEqual(load(save(w)), w);
    const raw = save(w);
    const paths = [
        ['campaign', 'lastDay'],
        ['government', 'lastDay'],
        ['strategy', 'lastDay'],
        ['strategy', 'lastTradeDay'],
        ['nations', 'GER', 'industry', 'lastDay'],
        ['nations', 'GER', 'manpower', 'lastDay'],
        ['nations', 'GER', 'researchSystem', 'lastDay'],
    ];
    for (const path of paths) {
        reject(raw, path, 0);
        reject(raw, path, 2);
    }
    reject(raw, ['campaign', 'lastStatsHour'], 26);
    reject(raw, ['strategy', 'equipmentShipments'], { day: 2, ports: {}, hulls: {} });
    const restored = load(raw);
    tick(w, 48);
    tick(restored, 48);
    assert.deepEqual(restored, w);
});

test('production must have a known catalog item and real reservation, cost, duration and progress', () => {
    const w = fixture();
    assert.ok(queueProduction(w, 'GER', 'infantry', 0));
    const raw = save(w);
    assert.deepEqual(load(raw), w);
    const path = ['nations', 'GER', 'production', 0];
    const j = w.nations.GER.production[0];
    for (const [key, value] of [
        ['item', 'unknown'],
        ['reservedPersonnel', undefined],
        ['reservedPersonnel', j.reservedPersonnel! + 1],
        ['cost', j.cost + 1],
        ['days', 0],
        ['days', j.days + 100],
        ['days', j.days - 0.5],
        ['progress', j.days + 1],
    ] as const)
        reject(raw, [...path, key], value);
    reject(raw, path, null);
});

test('saved flow ledgers conserve sources and sinks independently of live hourly stocks', () => {
    const w = fixture();
    tick(w, 25);
    const n = w.nations.GER;
    n.resources.fuel *= 0.9;
    const raw = save(w);
    assert.deepEqual(load(raw), w);
    const path = ['nations', 'GER', 'industry', 'flows', 'fuel'];
    reject(raw, [...path, 'closing'], n.industry!.flows.fuel.closing + 100);
    reject(raw, [...path, 'byUse'], { phantom: n.industry!.flows.fuel.used + 100 });
});

test('adjacency must be reciprocal and formation parents must resolve without cycles', () => {
    const w = fixture();
    const raw = save(w);
    reject(raw, ['provinces', 0, 'neighbors'], []);
    reject(raw, ['provinces', 0, 'neighbors'], [1, 1]);
    const child = w.units.findIndex((u) => u.tag === 'GER' && u.kind === 'land');
    const hq = w.units.findIndex((u) => u.tag === 'GER' && u.kind === 'hq');
    const foreign = w.units.find((u) => u.tag === 'POL' && u.kind === 'hq')!;
    assert.ok(child >= 0 && hq >= 0);
    reject(raw, ['units', child, 'parent'], w.nextUnitId + 1);
    reject(raw, ['units', child, 'parent'], foreign.id);
    reject(raw, ['units', hq, 'parent'], w.units[child].id);
    reject(raw, ['units', hq, 'parent'], w.units[hq].id);
    const otherHQ = { ...w.units[hq], id: w.nextUnitId++, parent: w.units[hq].id };
    w.units.push(otherHQ);
    w.units[hq].parent = otherHQ.id;
    assert.throws(() => load(save(w)), /Invalid save: formation parent/);
});

test('industrial projects cannot manufacture free establishments from forged work', () => {
    const w = fixture();
    assert.ok(
        queueIndustryProject(w, 'GER', {
            kind: 'expand',
            province: 0,
            sector: 'armament',
            amount: 1,
        }),
    );
    const p = w.nations.GER.industry!.projects[0];
    p.progress = p.work / 2;
    const raw = save(w);
    assert.deepEqual(load(raw), w);
    const path = ['nations', 'GER', 'industry', 'projects', 0];
    reject(raw, [...path, 'amount'], 1000000);
    reject(raw, [...path, 'work'], 0.000001);
    reject(raw, [...path, 'progress'], p.work + 1);
    reject(raw, path, { ...p, kind: 'retool', from: 'shipbuilding', work: 30 });
});

test('only the current campaign format is accepted, without legacy conversion', () => {
    const w = fixture();
    const raw = save(w);
    const envelope = JSON.parse(raw);
    assert.equal(envelope.format, 'frontiers.io');
    assert.equal(envelope.version, 7);
    assert.deepEqual(load(raw), w);
    for (const version of [undefined, null, 0, 1, 2, 3, 4, 5, 6, 8, '7']) {
        assert.throws(
            () => load(JSON.stringify({ ...envelope, version })),
            /Unsupported save format/,
        );
    }
    assert.throws(
        () => load(JSON.stringify({ ...envelope, format: 'Iron Atlas' })),
        /Unsupported save format/,
    );
});

test('current naval jobs cannot import completed gear without its recorded hull model and dock', () => {
    const w = fixture();
    const p = w.provinces[0];
    const n = w.nations.GER;
    p.port = 2;
    p.industry!.installed.shipbuilding = 4;
    n.resources.manpower = 100000;
    assert.ok(queueProduction(w, n.tag, 'destroyer', p.id));
    const j = n.production[0];
    assert.deepEqual(load(save(w)), w);
    j.equipment = { destroyer_1936: 1 };
    assert.throws(() => load(save(w)), /Invalid save: production job/);
    j.hullModels = { destroyer: 'destroyer_1936' };
    assert.throws(() => load(save(w)), /Invalid save: production job/);
    j.hullProvince = p.id;
    j.hullProgress = { destroyer: 0 };
    assert.deepEqual(load(save(w)), w);
});
