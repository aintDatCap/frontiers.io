import { test, expect } from '@playwright/test';

for (const naval of [false, true])
    test(
        'dedicated ' + (naval ? 'naval' : 'transport') + ' feedback in resolved map battles',
        async ({ page }) => {
            const errors: string[] = [];
            page.on('pageerror', (e) => errors.push(e.message));
            page.on('console', (m) => {
                if (m.type() === 'error' && /shader|webgl/i.test(m.text())) errors.push(m.text());
            });
            await page.route('**/overhaul-fixture', (r) =>
                r.fulfill({
                    contentType: 'text/html',
                    body: '<!doctype html><html><head><link rel="stylesheet" href="/src/style.css"></head><body style="margin:0"><div id="map" style="position:absolute;inset:0;width:100vw;height:100vh"></div></body></html>',
                }),
            );
            await page.goto('/overhaul-fixture');
            const setup = await page.evaluate(async (naval) => {
                const src = '/src/';
                const { newWorld } = await import(src + 'game.ts');
                const { decodeMapData, mapX, mapY } = await import(src + 'map-raster.ts');
                const { WarMap } = await import(src + 'map.ts');
                const { hourlyMilitary, battleDetails, issueMovementRoute, haltUnits } =
                    await import(src + 'military.ts');
                const { warKey } = await import(src + 'types.ts');
                const data = decodeMapData(await (await fetch('/map.json')).json());
                const world = newWorld(data, 'GER');
                const ps = new Map(world.provinces.map((p) => [p.id, p]));
                let origin = ps.get(world.nations.GER.capital);
                let target = origin.neighbors
                    .map((id) => ps.get(id))
                    .find((p) => p && p.terrain !== 'sea');
                if (naval) {
                    for (const p of world.provinces) {
                        if (p.terrain !== 'sea') continue;
                        const adjacent = p.neighbors
                            .map((id) => ps.get(id))
                            .find(
                                (q) =>
                                    q &&
                                    q.terrain === 'sea' &&
                                    Math.hypot(mapX(q.x) - mapX(p.x), mapY(q.y) - mapY(p.y)) < 12,
                            );
                        if (adjacent) {
                            origin = p;
                            target = adjacent;
                            break;
                        }
                    }
                }
                if (!origin || !target || (naval && origin.terrain !== 'sea'))
                    throw Error('Missing fixture provinces');
                const attacker = world.units.find(
                    (u) => u.tag === 'GER' && u.kind === 'land' && u.brigades.includes('infantry'),
                );
                const defender = world.units.find(
                    (u) => u.tag === 'FRA' && u.kind === 'land' && u.brigades.includes('infantry'),
                );
                if (!attacker || !defender) throw Error('Missing fixture units');
                for (const [u, p, brigade] of [
                    [attacker, origin, naval ? 'carrier' : 'motorized'],
                    [defender, target, naval ? 'submarine' : 'mechanized'],
                ] as const) {
                    Object.assign(u, {
                        province: p.id,
                        kind: naval ? 'naval' : 'land',
                        brigades: [brigade],
                        equipment: {},
                        order: [],
                        progress: 0,
                        organization: 100,
                        strength: 100,
                        supply: 100,
                        fuel: 100,
                        parent: null,
                    });
                }
                if (!naval) {
                    origin.controller = 'GER';
                    target.controller = 'FRA';
                }
                world.units = [attacker, defender];
                world.wars = [warKey('GER', 'FRA')];
                const map = new WarMap(world, data.raster);
                map.fog = false;
                await map.init(document.getElementById('map'));
                map.focus(origin.id, 22);
                Object.assign(window, {
                    overhaulFixture: {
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
                            return battleDetails(world).some(
                                (b) =>
                                    b.kind === (naval ? 'naval' : 'land') &&
                                    b.attackers.includes(attacker.id),
                            );
                        },
                        pause(value: boolean) {
                            map.setModelAnimationPaused(value);
                        },
                        lod(zoom: number) {
                            map.focus(origin.id, zoom);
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
                return { attacker: attacker.id };
            }, naval);
            expect(setup.attacker).toBeGreaterThanOrEqual(0);
            const canvas = page.locator('.tactical-canvas');
            await expect
                .poll(async () => Number(await canvas.getAttribute('data-unit-model-submitted')), {
                    timeout: 15000,
                })
                .toBe(2);
            await expect(canvas).toHaveAttribute('data-unit-model-combat-visuals', '0');
            expect(await page.evaluate(() => window.overhaulFixture.battle())).toBe(true);
            await expect
                .poll(
                    async () => Number(await canvas.getAttribute('data-unit-model-combat-visuals')),
                    { timeout: 15000, intervals: [50, 100] },
                )
                .toBeGreaterThan(0);
            // Inspect the actual renderer, not just model-studio geometry.
            await page.waitForTimeout(naval ? 3900 : 2500);
            await page.screenshot({
                path: test.info().outputPath(naval ? 'naval-combat.png' : 'transport-combat.png'),
            });
            await page.evaluate(() => window.overhaulFixture.pause(true));
            await page.waitForTimeout(150);
            const renders = Number(await canvas.getAttribute('data-terrain-renders'));
            await page.waitForTimeout(350);
            expect(Number(await canvas.getAttribute('data-terrain-renders'))).toBe(renders);
            await page.evaluate(() => {
                window.overhaulFixture.pause(false);
                window.overhaulFixture.lod(12);
            });
            await expect(canvas).toHaveAttribute('data-unit-model-lod', '1');
            await page.locator('#unit-effects').uncheck();
            await expect(canvas).toHaveAttribute('data-unit-model-combat-visuals', '0');
            expect(await page.evaluate(() => window.overhaulFixture.clear())).toBe(0);
            await page.evaluate(() => window.overhaulFixture.destroy());
            expect(errors).toEqual([]);
        },
    );
