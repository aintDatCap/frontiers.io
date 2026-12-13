import { test, expect } from '@playwright/test';

test('Atlas control changes, fog, coastal seams and canceled initialization', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error' && /shader|webgl/i.test(m.text())) errors.push(m.text());
    });
    await page.route('**/atlas-fixture', (r) =>
        r.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><html><head><link rel="stylesheet" href="/src/style.css"></head><body style="margin:0"><div id="map" style="position:absolute;inset:0;width:100vw;height:100vh"></div></body></html>',
        }),
    );
    await page.goto('/atlas-fixture');
    const info = await page.evaluate(async () => {
        const src = '/src/';
        const { newWorld } = await import(src + 'game.ts');
        const { decodeMapData, mapX, mapY } = await import(src + 'map-raster.ts');
        const { WarMap } = await import(src + 'map.ts');
        const data = decodeMapData(await (await fetch('/map.json')).json());
        const world = newWorld(data, 'GER');
        const host = document.getElementById('map')!;
        const berlin = world.provinces.find((p) => p.name === 'Berlin')!;
        const target = world.provinces.find((p) => p.name === 'Paris')!;
        const map = new WarMap(world, data.raster);
        map.fog = false;
        await map.init(host);
        map.focus(target.id, 48);
        const point = () => {
            const [x, y] = map.xy(target);
            return { x: x * map.zoom + map.ox, y: y * map.scaleY + map.oy };
        };
        Object.assign(window, {
            atlasFixture: {
                occupy() {
                    target.controller = 'GER';
                    map.redraw();
                },
                hide() {
                    target.controller = 'SOV';
                    map.fog = true;
                    map.redraw();
                },
                reveal() {
                    map.fog = false;
                    map.redraw();
                },
                annex() {
                    target.owner = target.controller;
                    map.redraw();
                },
                seam() {
                    const p = world.provinces
                        .filter((p) => p.terrain !== 'sea' && p.x > 0)
                        .sort((a, b) => Math.abs(a.x - 179.8) - Math.abs(b.x - 179.8))[0];
                    map.focus(p.id, 48);
                    return p.id;
                },
                async restart() {
                    map.destroy();
                    const original = window.fetch;
                    let release: () => void;
                    let entered: () => void;
                    const gate = new Promise<void>((r) => (release = r));
                    const started = new Promise<void>((r) => (entered = r));
                    let first = true;
                    window.fetch = async (input, init) => {
                        if (first && String(input).endsWith('/atlas/manifest.json')) {
                            first = false;
                            entered();
                            await gate;
                            return new Response('missing', { status: 404 });
                        }
                        return original(input, init);
                    };
                    const old = new WarMap(world, data.raster);
                    const pending = old.init(host);
                    await started;
                    old.destroy();
                    const fresh = new WarMap(world, data.raster);
                    await fresh.init(host);
                    release!();
                    await pending;
                    window.fetch = original;
                    fresh.focus(berlin.id, 48);
                    return host.querySelectorAll('canvas').length;
                },
            },
        });
        return { id: target.id };
    });
    expect(info.id).toBeGreaterThan(0);
    const canvas = page.locator('.tactical-canvas');
    await expect(canvas).toHaveAttribute('data-terrain-fallback', '');
    await page.evaluate(() => window.atlasFixture.occupy());
    await expect
        .poll(async () => Number(await canvas.getAttribute('data-occupation-markers')))
        .toBeGreaterThan(0);
    await page.screenshot({ path: test.info().outputPath('occupied.png') });
    await page.evaluate(() => window.atlasFixture.hide());
    await expect(canvas).toHaveAttribute('data-occupation-markers', '0');
    await page.screenshot({ path: test.info().outputPath('occupied-hidden.png') });
    await page.evaluate(() => window.atlasFixture.reveal());
    await expect
        .poll(async () => Number(await canvas.getAttribute('data-occupation-markers')))
        .toBeGreaterThan(0);
    await page.evaluate(() => window.atlasFixture.annex());
    await expect(canvas).toHaveAttribute('data-occupation-markers', '0');
    await page.screenshot({ path: test.info().outputPath('annexed.png') });
    await page.evaluate(() => window.atlasFixture.seam());
    await page.waitForTimeout(500);
    await page.screenshot({ path: test.info().outputPath('antimeridian.png') });
    expect(await page.evaluate(() => window.atlasFixture.restart())).toBe(2);
    await expect(page.locator('.terrain-canvas')).toHaveCount(1);
    await expect(canvas).toHaveAttribute('data-terrain-fallback', '');
    expect(errors).toEqual([]);
});
