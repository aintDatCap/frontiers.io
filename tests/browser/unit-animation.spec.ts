import { test, expect } from '@playwright/test';

test('resolved combat animates in the live map and clears with effects or battle state', async ({
    page,
}) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error' && /shader|webgl/i.test(m.text())) errors.push(m.text());
    });
    await page.route('**/animation-fixture', (r) =>
        r.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><html><head><link rel="stylesheet" href="/src/style.css"></head><body style="margin:0"><div id="map" style="position:absolute;inset:0;width:100vw;height:100vh"></div></body></html>',
        }),
    );
    await page.goto('/animation-fixture');
    const setup = await page.evaluate(async () => {
        const src = '/src/';
        const { newWorld } = await import(src + 'game.ts');
        const { decodeMapData } = await import(src + 'map-raster.ts');
        const { WarMap } = await import(src + 'map.ts');
        const { hourlyMilitary, battleDetails, issueMovementRoute, haltUnits } = await import(
            src + 'military.ts'
        );
        const { warKey } = await import(src + 'types.ts');
        const data = decodeMapData(await (await fetch('/map.json')).json());
        const world = newWorld(data, 'GER');
        const origin = world.provinces.find((p) => p.id === world.nations.GER.capital);
        const target = world.provinces.find(
            (p) => origin.neighbors.includes(p.id) && p.terrain !== 'sea',
        );
        const attacker = world.units.find(
            (u) => u.tag === 'GER' && u.kind === 'land' && u.brigades.includes('infantry'),
        );
        const defender = world.units.find(
            (u) => u.tag === 'FRA' && u.kind === 'land' && u.brigades.includes('infantry'),
        );
        if (!origin || !target || !attacker || !defender) throw Error('Missing fixture formation');
        world.units = [attacker, defender];
        target.controller = 'FRA';
        world.wars = [warKey('GER', 'FRA')];
        for (const [u, p] of [
            [attacker, origin],
            [defender, target],
        ]) {
            u.province = p.id;
            u.order = [];
            u.progress = 0;
            u.organization = 100;
            u.strength = 100;
            u.supply = 100;
            u.fuel = 100;
        }
        const map = new WarMap(world, data.raster);
        await map.init(document.getElementById('map'));
        map.focus(origin.id, 32);
        Object.assign(window, {
            animationFixture: {
                battle() {
                    if (
                        !issueMovementRoute(world, attacker.tag, attacker.id, [target.id], {
                            kind: 'manual',
                        })
                    )
                        return false;
                    attacker.progress = 100;
                    world.hour++;
                    hourlyMilitary(world);
                    map.drawOverlay();
                    return battleDetails(world).some((b) => b.attackerFront.includes(attacker.id));
                },
                clear() {
                    haltUnits(world, attacker.tag, [attacker.id]);
                    world.hour++;
                    hourlyMilitary(world);
                    map.drawOverlay();
                    return battleDetails(world).length;
                },
                destroy() {
                    map.destroy();
                },
            },
        });
        return { origin: origin.id, attacker: attacker.id };
    });
    expect(setup.attacker).toBeGreaterThanOrEqual(0);
    const canvas = page.locator('.tactical-canvas');
    await expect(canvas).toHaveAttribute('data-unit-model-lod', '2');
    await expect
        .poll(async () => Number(await canvas.getAttribute('data-unit-model-instances')), {
            timeout: 15000,
        })
        .toBeGreaterThan(0);
    await expect(canvas).toHaveAttribute('data-unit-model-combat-cues', '0');
    expect(await page.evaluate(() => window.animationFixture.battle())).toBe(true);
    await expect
        .poll(async () => Number(await canvas.getAttribute('data-unit-model-combat-cues')), {
            timeout: 10000,
            intervals: [30, 50, 80],
        })
        .toBeGreaterThan(0);
    await page.screenshot({ path: test.info().outputPath('actual-combat.png') });
    await page.locator('#unit-effects').uncheck();
    await expect(canvas).toHaveAttribute('data-unit-model-combat-cues', '0');
    expect(await page.evaluate(() => window.animationFixture.clear())).toBe(0);
    await page.locator('#unit-effects').check();
    await expect(canvas).toHaveAttribute('data-unit-model-combat-cues', '0');
    await page.evaluate(() => window.animationFixture.destroy());
    expect(errors).toEqual([]);
});
