import assert from 'node:assert/strict';
import test from 'node:test';
import type { World, Nation, Province, Unit } from '../src/types';
import {
    ensureGovernment,
    organizeParty,
    appointMinister,
    governmentModifiers,
    holdElection,
    rulingIdeology,
    dailyGovernment,
    setOccupationPolicy,
    occupationModifiers,
    PARTIES,
} from '../src/politics/government';

function nation(tag: string): Nation {
    return {
        tag,
        name: tag,
        color: 0,
        capital: tag === 'AAA' ? 1 : 2,
        faction: '',
        resources: {
            energy: 0,
            metal: 0,
            rares: 0,
            oil: 0,
            fuel: 0,
            supplies: 0,
            money: 0,
            manpower: 0,
        },
        leadership: 0,
        unity: 70,
        dissent: 10,
        neutrality: 60,
        officers: 0,
        tech: {},
        production: [],
        laws: {},
        relations: {},
        spies: {},

        leadershipBudget: { research: 1, officers: 1, diplomacy: 1, espionage: 1 },
        ai: false,
    };
}
function province(id: number, owner: string, controller = owner): Province {
    return {
        id,
        name: String(id),
        owner,
        controller,
        terrain: 'plains',
        x: 0,
        y: 0,
        neighbors: [],
        vp: 4,
        infrastructure: 60,
        port: 0,
        airbase: 0,
        fort: 0,
        resources: { energy: 8 },
        supply: 100,
    };
}
function world(): World {
    return {
        hour: 0,
        seed: 42,
        player: 'AAA',
        provinces: [province(1, 'AAA'), province(2, 'BBB'), province(3, 'BBB', 'AAA')],
        nations: { AAA: nation('AAA'), BBB: nation('BBB') },
        units: [],
        wars: ['AAA:BBB'],
        log: [],
        nextUnitId: 1,
        scenario: 'test',
    };
}
function garrison(): Unit {
    return {
        id: 1,
        name: 'Garrison',
        tag: 'AAA',
        province: 3,
        kind: 'land',
        brigades: ['infantry'],
        strength: 100,
        organization: 50,
        supply: 100,
        fuel: 100,
        order: [],
        progress: 0,
        parent: null,
        experience: 0,
    };
}
test('government starts with normalized party support and rejects invalid or unaffordable actions', () => {
    const w = world(),
        g = ensureGovernment(w).nations.AAA;
    assert.equal(
        PARTIES.reduce((sum, p) => sum + g.parties[p.id].popularity, 0),
        100,
    );
    assert.equal(rulingIdeology(w, 'AAA'), 'democratic');
    assert.equal(organizeParty(w, 'AAA', 'bogus'), false);
    assert.equal(appointMinister(w, 'AAA', 'finance', 'engineer'), false);
    assert.equal(setOccupationPolicy(w, 'AAA', 'bogus'), false);
    assert.equal(g.politicalCapital, 30);
    assert.equal(organizeParty(w, 'AAA', 'labour'), true);
    assert.equal(g.parties.labour.organization, 35);
    assert.equal(appointMinister(w, 'AAA', 'finance', 'industrialist'), true);
    assert.equal(governmentModifiers(w, 'AAA').industry, 1.08);
    assert.equal(appointMinister(w, 'AAA', 'finance', 'industrialist'), false);
    g.politicalCapital = 0;
    assert.equal(organizeParty(w, 'AAA', 'labour'), false);
    assert.equal(appointMinister(w, 'AAA', 'finance', 'accountant'), false);
    assert.equal(setOccupationPolicy(w, 'AAA', 'extraction'), false);
});
test('elections are scheduled, deterministic and switch the ruling ideology', () => {
    const w = world(),
        g = ensureGovernment(w).nations.AAA;
    assert.equal(holdElection(w, 'AAA'), false);
    for (const p of PARTIES) {
        g.parties[p.id].popularity = p.id === 'labour' ? 70 : 6;
        g.parties[p.id].organization = 50;
    }
    w.hour = g.nextElectionDay! * 24;
    dailyGovernment(w);
    assert.equal(g.rulingParty, 'labour');
    assert.equal(rulingIdeology(w, 'AAA'), 'socialist');
    assert.equal(g.lastElection?.winner, 'labour');
    assert.ok(
        Math.abs(Object.values(g.lastElection!.votes).reduce((a, b) => a + b, 0) - 100) < 1e-8,
    );
    assert.equal(holdElection(w, 'AAA'), false);
    g.regime = 'executive';
    g.nextElectionDay = 0;
    assert.equal(holdElection(w, 'AAA'), false);
});
test('occupation extraction trades output for resistance; garrisons and liberation work', () => {
    const w = world(),
        p = w.provinces[2];
    const local = occupationModifiers(w, p);
    assert.equal(setOccupationPolicy(w, 'AAA', 'extraction'), true);
    const extraction = occupationModifiers(w, p);
    assert.ok(extraction.industry > local.industry);
    assert.ok(extraction.manpower < local.manpower);
    const guarded: World = JSON.parse(JSON.stringify(w));
    guarded.units.push(garrison(), { ...garrison(), id: 2 });
    for (let d = 0; d < 120; d++) {
        w.hour = guarded.hour = d * 24;
        dailyGovernment(w);
        dailyGovernment(guarded);
    }
    assert.ok(
        occupationModifiers(w, p).resistance >
            occupationModifiers(guarded, guarded.provinces[2]).resistance,
    );
    assert.equal(p.industry, undefined);
    assert.equal(p.resources.energy, 8);
    p.controller = 'BBB';
    w.hour += 24;
    dailyGovernment(w);
    assert.equal(ensureGovernment(w).occupations[p.id], undefined);
    assert.equal(occupationModifiers(w, p).industry, 1);
});
test('daily tick is idempotent and deterministic across a JSON round trip', () => {
    const w = world();
    dailyGovernment(w);
    const copy: World = JSON.parse(JSON.stringify(w));
    dailyGovernment(w);
    assert.deepEqual(w, copy);
    for (let day = 1; day <= 400; day++) {
        w.hour = copy.hour = day * 24;
        dailyGovernment(w);
        dailyGovernment(copy);
    }
    assert.deepEqual(w, copy);
    assert.equal(w.seed, 42);
    for (const g of Object.values(ensureGovernment(w).nations)) {
        assert.ok(
            Math.abs(Object.values(g.parties).reduce((sum, p) => sum + p.popularity, 0) - 100) <
                1e-8,
        );
        assert.ok(g.politicalCapital >= 0 && g.politicalCapital <= 100);
        for (const p of Object.values(g.parties))
            assert.ok(p.organization >= 0 && p.organization <= 100);
    }
});
