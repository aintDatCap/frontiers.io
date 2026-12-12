import { chromium } from '@playwright/test';

const url = process.argv[2] ?? 'http://127.0.0.1:4201';
const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/combat-benchmark-fixture', (r) =>
        r.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><html><head><link rel="stylesheet" href="/src/style.css"></head><body style="margin:0"><div id="map" style="position:absolute;inset:0;width:100vw;height:100vh"></div></body></html>',
        }),
    );
    await page.goto(url + '/combat-benchmark-fixture');
    const setup = await page.evaluate(async () => {
        const src = '/src/';
        const { newWorld } = await import(src + 'game.ts');
        const { decodeMapData, mapX, mapY } = await import(src + 'map-raster.ts');
        const { WarMap } = await import(src + 'map.ts');
        const { hourlyMilitary, battleDetails } = await import(src + 'military.ts');
        const { warKey } = await import(src + 'types.ts');
        const data = decodeMapData(await (await fetch('/map.json')).json());
        const world = newWorld(data, 'GER');
        const provinces = new Map(world.provinces.map((p) => [p.id, p]));
        const center = provinces.get(world.nations.GER.capital);
        const attacker = world.units.find(
            (u) => u.tag === 'GER' && u.kind === 'land' && u.brigades.includes('infantry'),
        );
        const defender = world.units.find(
            (u) => u.tag === 'FRA' && u.kind === 'land' && u.brigades.includes('infantry'),
        );
        const distance = (p) => Math.hypot(mapX(p.x) - mapX(center.x), mapY(p.y) - mapY(center.y));
        const pool = world.provinces
            .filter((p) => p.terrain !== 'sea' && distance(p) < 20)
            .sort((a, b) => distance(a) - distance(b) || a.id - b.id);
        const used = new Set();
        const pairs = [];
        for (const origin of pool) {
            if (used.has(origin.id)) continue;
            const target = origin.neighbors
                .map((id) => provinces.get(id))
                .find((p) => p && p.terrain !== 'sea' && distance(p) < 20 && !used.has(p.id));
            if (!target) continue;
            used.add(origin.id);
            used.add(target.id);
            pairs.push([origin, target]);
            if (pairs.length >= 24) break;
        }
        world.wars = [warKey('GER', 'FRA')];
        world.units = pairs.flatMap(([origin, target], i) => {
            origin.controller = 'GER';
            target.controller = 'FRA';
            return [attacker, defender].map((template, side) => ({
                ...structuredClone(template),
                id: 100000 + i * 2 + side,
                province: (side ? target : origin).id,
                order: side ? [] : [target.id],
                progress: 0,
                organization: 100,
                strength: 100,
                supply: 100,
                fuel: 100,
            }));
        });
        const map = new WarMap(world, data.raster);
        await map.init(document.getElementById('map'));
        map.focus(center.id, 22);
        Object.assign(window, {
            combatFixture: {
                battle() {
                    for (const u of world.units) if (u.order.length) u.progress = 100;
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
        return { pairs: pairs.length, units: world.units.length };
    });
    const canvas = page.locator('.tactical-canvas');
    await canvas.waitFor();
    await page.waitForTimeout(1400);
    const before = await canvas.evaluate((el) => ({ ...el.dataset }));
    const battles = await page.evaluate(() => window.combatFixture.battle());
    if (!battles) throw Error('No resolved battles');
    const measurement = await page.evaluate(async () => {
        const start = performance.now(),
            frames = [],
            counts = [];
        const canvas = document.querySelector('.tactical-canvas');
        let prev = start;
        await new Promise((resolve) => {
            function tick(now) {
                frames.push(now - prev);
                prev = now;
                counts.push(Number(canvas.dataset.unitModelCombatCues));
                if (now - start < 1600) requestAnimationFrame(tick);
                else resolve();
            }
            requestAnimationFrame(tick);
        });
        const sorted = frames.toSorted((a, b) => a - b);
        return {
            fps: +((frames.length * 1000) / (prev - start)).toFixed(1),
            p95Ms: +sorted[Math.floor((sorted.length - 1) * 0.95)].toFixed(1),
            peakCues: Math.max(...counts),
            frames: frames.length,
        };
    });
    const after = await canvas.evaluate((el) => ({ ...el.dataset }));
    await page.evaluate(() => window.combatFixture.destroy());
    if (errors.length) throw Error(errors.join('\n'));
    console.log(
        JSON.stringify(
            {
                driver: 'Chrome SwiftShader',
                viewport: '1440x900',
                setup,
                battles,
                measurement,
                before,
                after,
            },
            null,
            2,
        ),
    );
} finally {
    await browser.close();
}
