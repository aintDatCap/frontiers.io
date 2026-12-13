import { formationPreview, newRecruitDraft, recruitSite } from '../src/recruitment-ui';
import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, save, load } from '../src/game';
import { queueProduction, queueFormationBatch, dailyEconomy, BUILD_ITEMS } from '../src/economy';
import { changeBrigades } from '../src/operations';
import { dailyStrategy, mobilize } from '../src/strategy';
import {
    formatManpower,
    personnel,
    establishment,
    casualties,
    manpowerState,
    applyPersonnelDamage,
    dailyRecruitment,
    reinforcePersonnel,
    trainingPersonnel,
    cancelProduction,
    disbandUnit,
    populationTotals,
    deployedPersonnel,
} from '../src/manpower';
import type { Province, World } from '../src/types';
function fixture(): World {
    const p = (id: number, tag: string): Province => ({
        id,
        name: tag + id,
        owner: tag,
        controller: tag,
        terrain: 'plains',
        x: id,
        y: 0,
        neighbors: [1 - id],
        ic: 100,
        vp: 4,
        infrastructure: 100,
        port: 2,
        airbase: 2,
        fort: 0,
        resources: { manpower: 500 },
        supply: 100,
    });
    const w = newWorld(
        {
            provinces: [p(0, 'GER'), p(1, 'POL')],
            names: { GER: 'Germany', POL: 'Poland' },
            capitals: { GER: 0, POL: 1 },
        },
        'GER',
    );
    for (const n of Object.values(w.nations)) n.ai = false;
    return w;
}
test('compact personnel notation and establishments are exact', () => {
    assert.equal(formatManpower(62300), '62.3k');
    assert.equal(formatManpower(100000), '100k');
    assert.equal(formatManpower(1000000), '1M');
    assert.equal(formatManpower(999999), '1M');
    assert.equal(formatManpower(999), '999');
    assert.equal(formatManpower(-1234), '-1.2k');
    assert.equal(
        establishment(['infantry', 'infantry', 'infantry', 'artillery', 'engineer']),
        11000,
    );
    assert.equal(BUILD_ITEMS.find((b) => b.id === 'infantry')?.manpower, 9000);
});
test('queue reserves real personnel immediately, rejects shortage and refunds cancellation', () => {
    const w = fixture(),
        n = w.nations.GER;
    n.resources.manpower = 8999;
    assert.equal(queueProduction(w, 'GER', 'infantry', 0), false);
    assert.equal(n.production.length, 0);
    n.resources.manpower = 10000;
    assert.ok(queueProduction(w, 'GER', 'infantry', 0));
    assert.equal(n.resources.manpower, 1000);
    assert.equal(trainingPersonnel(n), 9000);
    assert.ok(cancelProduction(n, n.production[0].id));
    assert.equal(n.resources.manpower, 10000);
});
test('reserve division production, mobilization and demobilization conserve people', () => {
    const w = fixture(),
        n = w.nations.GER;
    n.resources.manpower = 100000;
    assert.ok(queueProduction(w, 'GER', 'infantry', 0, true));
    assert.equal(trainingPersonnel(n), 5400);
    n.production[0].progress = n.production[0].days;
    // Explicit equipment fixture isolates the demographic transaction.
    n.production[0].equipment = { rifle_1936: 7200, support_1936: 240 };
    // Prevent recruitment and unrelated reinforcements during completion.
    manpowerState(n).lastDay = Math.floor(w.hour / 24);
    n.reinforcementBudget = 0;
    dailyEconomy(w);
    const u = w.units.at(-1)!;
    assert.equal(u.reserve, true);
    assert.equal(personnel(u), 5400);
    assert.equal(n.resources.manpower, 94600);
    assert.equal(n.production.length, 0);
    assert.equal(reinforcePersonnel(n, u, 100), 0);
    assert.ok(mobilize(w, n.tag));
    const before = personnel(u) + n.resources.manpower;
    reinforcePersonnel(n, u, 10);
    assert.equal(personnel(u), 6300);
    assert.equal(personnel(u) + n.resources.manpower, before);
    n.laws.mobilization = 'reserve';
    w.hour += 24;
    dailyStrategy(w);
    assert.ok(personnel(u) < 6300);
    assert.equal(personnel(u) + n.resources.manpower, before);
});
test('loss accounting conserves deployed, permanently unavailable, recovering and available personnel', () => {
    const w = fixture(),
        n = w.nations.GER,
        u = w.units.find((u) => u.tag === 'GER' && u.kind === 'land')!;
    const before = personnel(u),
        initial = n.resources.manpower;
    applyPersonnelDamage(w, u, 20, 'combat');
    const s = manpowerState(n),
        losses = casualties(s);
    assert.equal(losses, before - personnel(u));
    assert.equal(losses, s.byKind.land);
    assert.ok(s.losses.killed > 0 && s.losses.wounded > 0 && s.losses.missing > 0);
    assert.ok(s.recovering.length > 0);
    const recovering = s.recovering.reduce((a, b) => a + b.count, 0);
    w.hour = 30 * 24;
    // With a closed recruiting pool, test hospital returns in isolation.
    const own = w.provinces.filter((p) => p.controller === n.tag);
    for (const p of own) p.population = 0;
    n.resources.manpower = 0;
    dailyRecruitment(
        w,
        n,
        own,
        w.units.filter((u) => u.tag === n.tag),
        () => 0,
    );
    assert.equal(s.recovered, recovering);
    assert.equal(s.recovering.length, 0);
    assert.ok(n.resources.manpower <= recovering);
    n.resources.manpower = initial;
    const post = personnel(u);
    reinforcePersonnel(n, u, 100);
    assert.equal(n.resources.manpower, initial - (personnel(u) - post));
    applyPersonnelDamage(w, u, 100, 'surrender');
    assert.equal(personnel(u), 0);
    assert.equal(s.losses.captured, before);
});
test('brigade replacement and disband return exactly the surplus or survivors', () => {
    const w = fixture(),
        n = w.nations.GER,
        u = w.units.find((u) => u.tag === 'GER' && u.kind === 'land')!;
    const total = n.resources.manpower + personnel(u);
    assert.ok(changeBrigades(w, u.id, ['infantry', 'engineer']));
    assert.equal(n.resources.manpower + personnel(u), total);
    assert.ok(changeBrigades(w, u.id, ['infantry', 'infantry', 'infantry']));
    assert.equal(n.resources.manpower + personnel(u), total);
    assert.ok(disbandUnit(w, u.id));
    assert.equal(n.resources.manpower, total);
});
test('demographic ceiling is independent of industry and occupied cores are not instant recruits', () => {
    const w = fixture(),
        n = w.nations.GER;
    const original = populationTotals(w, n);
    assert.equal(original.population, 67400000);
    n.industry!.effective.civilian *= 100;
    assert.deepEqual(populationTotals(w, n), original);
    const pol = w.provinces[1];
    pol.controller = 'GER';
    const occupied = populationTotals(w, n, w.provinces, () => 0.05);
    assert.equal(occupied.recruitable - original.recruitable, 25500);
    n.laws.conscription = 'service';
    const stock = n.resources.manpower;
    dailyRecruitment(
        w,
        n,
        w.provinces,
        w.units.filter((u) => u.tag === 'GER'),
        () => 0.05,
    );
    assert.ok(n.resources.manpower > stock);
    assert.ok(n.resources.manpower < populationTotals(w, n).recruitable);
    assert.ok(Number.isInteger(n.resources.manpower));
});
test('current saves validate demographic fields and reject old versions', () => {
    const w = fixture(),
        n = w.nations.GER;
    assert.ok(queueProduction(w, 'GER', 'infantry', 0, true));
    assert.deepEqual(load(save(w)), w);
    const bad = JSON.parse(save(w));
    bad.world.nations.GER.production[0].reservedPersonnel = 1;
    assert.throws(() => load(JSON.stringify(bad)), /Invalid save/);
    const legacy = JSON.parse(save(w));
    legacy.version = 1;
    assert.throws(() => load(JSON.stringify(legacy)), /Unsupported save format/);
});

test('batch recruitment is atomic, reserves exactly and preserves priority', () => {
    const w = fixture(),
        n = w.nations.GER;
    n.resources.manpower = 20000;
    const before = structuredClone(n);
    assert.equal(queueFormationBatch(w, 'GER', 'infantry', 0, false, 3, 75), false);
    assert.deepEqual(n, before);
    assert.equal(queueFormationBatch(w, 'GER', 'infantry', 0, false, 2, 75), true);
    assert.equal(n.production.length, 2);
    assert.equal(n.resources.manpower, 2000);
    assert.ok(n.production.every((j) => j.priority === 75 && j.reservedPersonnel === 9000));
    for (const j of [...n.production]) assert.ok(cancelProduction(n, j.id));
    assert.equal(n.resources.manpower, 20000);
});

test('recruitment preview is pure, site-bound and batch assignment survives a save', () => {
    const w = fixture(),
        n = w.nations.GER;
    n.resources.manpower = 50000;
    const hq = w.units.find((u) => u.kind === 'hq' && u.tag === 'GER');
    assert.ok(hq);
    const draft = { ...newRecruitDraft(), count: '2', reserve: true, province: 0, hq: hq.id };
    const before = JSON.stringify(w);
    const preview = formationPreview(w, n, draft, w.provinces[0]);
    assert.ok(preview && !preview.reason);
    assert.equal(preview.people, 10800);
    assert.equal(JSON.stringify(w), before);
    w.provinces[0].controller = 'POL';
    assert.ok(formationPreview(w, n, draft, recruitSite(w, n, draft, w.provinces[1]))?.reason);
    assert.equal(queueFormationBatch(w, 'GER', 'infantry', 0, true, 2, 50, hq.id), false);
    assert.equal(n.resources.manpower, 50000);
    w.provinces[0].controller = 'GER';
    assert.ok(queueFormationBatch(w, 'GER', 'infantry', 0, true, 2, 50, hq.id));
    assert.equal(n.resources.manpower, 39200);
    assert.ok(n.production.every((j) => j.deploymentHQ === hq.id));
    const restored = load(save(w));
    assert.ok(restored.nations.GER.production.every((j) => j.deploymentHQ === hq.id));
    assert.ok(cancelProduction(n, n.production[0].id));
    assert.ok(cancelProduction(n, n.production[0].id));
    assert.equal(n.resources.manpower, 50000);
});
