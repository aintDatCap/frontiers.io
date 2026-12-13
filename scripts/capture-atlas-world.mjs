import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const out = process.argv[3] ?? 'test-results/strategic-atlas/world';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const records = [],
    errors = [];
try {
    const page = await browser.newPage({
        viewport: { width: 1920, height: 1080 },
        deviceScaleFactor: 1,
    });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error' && /shader|webgl/i.test(m.text())) errors.push(m.text());
    });
    await page.goto(url);
    await page.locator('[data-action=start]').click();
    await page.locator('.terrain-canvas').waitFor({ timeout: 45000 });
    const canvas = page.locator('.tactical-canvas');
    const mode = async (name) => {
        await page.locator('[data-action=mode][data-value=' + name + ']').click();
    };
    const focus = async (name) => {
        await page.locator('[data-action=tab][data-value=search]').first().click();
        await page.locator('#provinceSearch').fill(name);
        await page
            .locator('#searchResults [data-action=locateProvince]')
            .filter({ hasText: new RegExp('^' + name + ' · Province$', 'i') })
            .first()
            .click();
    };
    const zoom = async (target) => {
        const box = await canvas.boundingBox(),
            current = Number(await canvas.getAttribute('data-map-zoom'));
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, -Math.log(target / current) / 0.0015);
        await page.waitForFunction(
            (t) =>
                Math.abs(Number(document.querySelector('.tactical-canvas').dataset.mapZoom) - t) <
                0.02,
            target,
        );
    };
    const capture = async (name) => {
        await page.mouse.move(10, 10);
        await page.waitForTimeout(600);
        const dataset = await canvas.evaluate((e) => ({ ...e.dataset }));
        if (dataset.terrainFallback) throw Error(dataset.terrainFallback);
        await page.screenshot({ path: out + '/' + name + '.png' });
        records.push({ name, viewport: page.viewportSize(), dataset });
    };
    await page.locator('[data-action=worldView]').click();
    await capture('world-political');
    await focus('Berlin');
    for (const z of [1.5, 4, 8, 12, 20, 48]) {
        await zoom(z);
        if (z >= 4) await focus('Berlin');
        await capture('berlin-political-' + z);
    }
    for (const m of [
        'terrain',
        'supply',
        'industry',
        'diplomacy',
        'infrastructure',
        'victory',
        'weather',
    ]) {
        await mode(m);
        await capture('berlin-' + m + '-48');
    }
    for (const [name, label] of [
        ['Bern', 'alps'],
        ['Amsterdam', 'north-sea'],
        ['Athens', 'islands'],
        ['Helsinki', 'forest'],
        ['Ankara', 'drylands'],
        ['Cairo', 'desert'],
        ['Luxembourg', 'small-state'],
        ['Tokyo', 'pacific'],
    ]) {
        await mode('political');
        await focus(name);
        await zoom(12);
        await focus(name);
        await capture(label + '-political-12');
        await zoom(48);
        await focus(name);
        await capture(label + '-political-48');
        await mode('terrain');
        await capture(label + '-terrain-48');
    }
    await mode('political');
    for (const [width, height] of [
        [1280, 720],
        [2560, 1080],
        [580, 800],
    ]) {
        await page.setViewportSize({ width, height });
        await focus('Berlin');
        await zoom(48);
        await focus('Berlin');
        await capture('viewport-' + width + 'x' + height + '-48');
    }
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(url);
    await page.locator('[data-action=scenario][data-value=\"1944\"]').click();
    await page.locator('[data-action=start]').click();
    await page.locator('.terrain-canvas').waitFor({ timeout: 45000 });
    await focus('Paris');
    await zoom(12);
    await focus('Paris');
    await capture('occupation-paris-12');
    await zoom(48);
    await focus('Paris');
    await capture('occupation-paris-48');
    await mode('terrain');
    await capture('occupation-terrain-48');
    writeFileSync(out + '/metadata.json', JSON.stringify({ url, records, errors }, null, 2));
    if (errors.length) throw Error(errors.join('\n'));
} finally {
    await browser.close();
}
