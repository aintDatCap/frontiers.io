import { formationPreview, newRecruitDraft, recruitSite } from '../src/ui/recruitment-ui';
import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, save, load } from '../src/game';
import {
    queueProduction,
    queueFormationBatch,
    dailyEconomy,
    BUILD_ITEMS,
    earlyDeploymentRestriction,
    deployFormationEarly,
    trainingRelocationPreview,
    relocateTraining,
} from '../src/economy/economy';
import { changeBrigades } from '../src/command/operations';
import { dailyStrategy, mobilize } from '../src/politics/strategy';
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
} from '../src/personnel/manpower';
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
    for (const unit of w.units) unit.supply = 0;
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

test('basic training uses real supplies before equipment arrives; specialized work stops at the gear limit', () => {
    const w = fixture(),
        n = w.nations.GER;
    n.resources.manpower = 50000;
    n.industry!.lines = [];
    n.industry!.inventory = {};
    assert.ok(queueFormationBatch(w, n.tag, 'infantry', 0, false, 2));
    const [a, b] = n.production;
    const initial = n.resources.manpower;
    w.hour += 24;
    dailyEconomy(w);
    assert.ok(a.progress > 0 && b.progress > 0);
    assert.ok(n.industry!.flows.supplies.byUse['formation training'] > 0);
    a.progress = a.days / 2;
    b.progress = b.days / 2;
    w.hour += 24;
    dailyEconomy(w);
    assert.equal(a.progress, a.days / 2);
    assert.equal(b.progress, b.days / 2);
    assert.ok(earlyDeploymentRestriction(w, n.tag, a.id));
    a.equipment = { rifle_1936: 4320, support_1936: 144 };
    a.progress = a.days * 0.6;
    assert.equal(earlyDeploymentRestriction(w, n.tag, a.id), null);
    const reserved = a.reservedPersonnel;
    assert.ok(deployFormationEarly(w, n.tag, a.id));
    const u = w.units.at(-1)!;
    assert.equal(personnel(u), reserved);
    assert.equal(u.equipment!.rifle_1936, 4320);
    assert.ok(u.experience < 20 && u.organization < 30);
    assert.equal(n.production.length, 1);
    const beforeCancel = n.resources.manpower;
    assert.ok(cancelProduction(n, b.id));
    assert.equal(n.resources.manpower, beforeCancel + 9000);
    assert.ok(n.resources.manpower >= initial);
});

test('captured training site waits for explicit player fallback without losing reservations', () => {
    const w = fixture(),
        n = w.nations.GER;
    n.resources.manpower = 50000;
    assert.ok(queueProduction(w, n.tag, 'infantry', 0));
    const j = n.production[0];
    j.equipment = { rifle_1936: 20 };
    j.progress = 1;
    const people = j.reservedPersonnel;
    w.provinces[0].controller = 'POL';
    w.provinces[1].owner = 'GER';
    w.provinces[1].controller = 'GER';
    const before = JSON.stringify(w);
    const proposal = trainingRelocationPreview(w, n.tag, j.id);
    assert.equal(proposal.fallback, 1);
    assert.equal(JSON.stringify(w), before);
    w.hour += 24;
    dailyEconomy(w);
    assert.equal(j.province, 0);
    assert.equal(j.progress, 1);
    assert.equal(j.reservedPersonnel, people);
    assert.equal(j.equipment.rifle_1936, 20);
    assert.equal(relocateTraining(w, n.tag, j.id, 0), false);
    assert.ok(relocateTraining(w, n.tag, j.id, 1));
    assert.equal(j.province, 1);
    assert.equal(j.progress, 1);
    assert.equal(j.reservedPersonnel, people);
    assert.equal(j.equipment.rifle_1936, 20);
    assert.equal(relocateTraining(w, n.tag, j.id, 1), false);
});

test('real training and reinforcement share instructors even without a skilled-worker reserve', () => {
    const w = fixture(),
        n = w.nations.GER,
        u = w.units.find((u) => u.tag === n.tag && u.kind === 'land')!;
    w.units = [u];
    u.strength = 50;
    u.supply = 100;
    n.officers = 10;
    n.resources.manpower = 100000;
    n.industry!.lines = [];
    n.industry!.inventory = {};
    // Close the replacement workforce fallback; only actual instructors remain.
    w.provinces[0].population = 0;
    n.industry!.skilled = 0;
    assert.ok(queueFormationBatch(w, n.tag, 'infantry', 0, false, 5));
    const before = personnel(u);
    const total = before + n.resources.manpower + trainingPersonnel(n);
    w.hour += 24;
    manpowerState(n).lastDay = Math.floor(w.hour / 24);
    dailyEconomy(w);
    assert.ok(n.production.every((j) => j.progress > 0));
    assert.ok(personnel(u) > before);
    assert.equal(n.industry!.skilled, 0);
    assert.equal(personnel(u) + n.resources.manpower + trainingPersonnel(n), total);
});

test('isolated real formation and training job cannot draw national stock until route opens', () => {
    const w = fixture(),
        n = w.nations.GER,
        u = w.units.find((u) => u.tag === n.tag && u.kind === 'land')!;
    w.units = [u];
    w.provinces[1].owner = n.tag;
    w.provinces[1].controller = n.tag;
    w.provinces[0].neighbors = [];
    w.provinces[1].neighbors = [];
    u.province = 1;
    u.strength = 50;
    u.supply = 100;
    u.equipment = {};
    n.industry!.lines = [];
    n.industry!.inventory = { rifle_1936: 1000, support_1936: 100 };
    n.resources.manpower = 100000;
    assert.ok(queueProduction(w, n.tag, 'infantry', 1));
    const j = n.production[0];
    const before = personnel(u);
    w.hour += 24;
    manpowerState(n).lastDay = Math.floor(w.hour / 24);
    dailyEconomy(w);
    assert.equal(personnel(u), before);
    assert.equal(j.progress, 0);
    assert.deepEqual(u.equipment, {});
    assert.equal(j.equipment, undefined);
    assert.equal(n.industry!.inventory.rifle_1936, 1000);
    w.provinces[0].neighbors = [1];
    w.provinces[1].neighbors = [0];
    w.hour += 24;
    manpowerState(n).lastDay = Math.floor(w.hour / 24);
    dailyEconomy(w);
    assert.ok(personnel(u) > before);
    assert.ok(j.progress > 0);
    assert.ok((u.equipment.rifle_1936 ?? 0) > 0);
    assert.ok((j.equipment?.rifle_1936 ?? 0) > 0);
    assert.equal((u.equipment.rifle_1936 ?? 0) + (j.equipment?.rifle_1936 ?? 0), 1000);
});

test('large recruitment batch retains sequential IDs, job shape, HQ and queue identity', () => {
    const w = fixture(),
        n = w.nations.GER;
    n.resources.manpower = 1_000_000;
    assert.ok(queueProduction(w, n.tag, 'infantry', 0));
    n.production[0].id = 42;
    const queue = n.production;
    const hq = w.units.find((u) => u.tag === n.tag && u.kind === 'hq')!;
    assert.ok(queueFormationBatch(w, n.tag, 'infantry', 0, false, 100, 75, hq.id));
    assert.equal(n.production, queue);
    assert.deepEqual(
        queue.map((j) => j.id),
        Array.from({ length: 101 }, (_, i) => 42 + i),
    );
    assert.equal(n.resources.manpower, 91_000);
    const first = queue[1];
    assert.deepEqual(first, {
        id: 43,
        priority: 75,
        item: 'infantry',
        province: 0,
        progress: 0,
        cost: 5,
        days: 60,
        reservedPersonnel: 9000,
        deploymentHQ: hq.id,
    });
    assert.ok(
        queue.slice(1).every((j) => j.reservedPersonnel === 9000 && j.deploymentHQ === hq.id),
    );
    assert.deepEqual(load(save(w)), w);
    assert.ok(cancelProduction(n, 142));
    assert.ok(queueProduction(w, n.tag, 'infantry', 0));
    assert.equal(n.production.at(-1)?.id, 142);
    assert.equal(n.resources.manpower, 91_000);
});

test('batch queue cap does not alter single production and a rejected batch publishes nothing', () => {
    const w = fixture(),
        n = w.nations.GER;
    n.resources.manpower = 1_000_000;
    assert.ok(queueProduction(w, n.tag, 'infantry', 0));
    const job = n.production[0];
    n.production = Array.from({ length: 10000 }, (_, i) => ({ ...job, id: i + 1 }));
    const queue = n.production,
        before = save(w);
    assert.equal(queueFormationBatch(w, n.tag, 'infantry', 0, false, 1), false);
    assert.equal(n.production, queue);
    assert.equal(save(w), before);
    assert.ok(queueProduction(w, n.tag, 'infantry', 0));
    assert.equal(queue.length, 10001);
    assert.equal(queue.at(-1)?.id, 10001);
});
