import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
const out = process.argv[3] ?? 'test-results/unit-models';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 960 },
        acceptDownloads: true,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto((process.argv[2] ?? 'http://127.0.0.1:4197') + '/model-studio.html');
    await page.locator('#status').filter({ hasText: 'Loaded' }).waitFor();
    for (const id of ['infantry', 'medium_armor', 'fighter', 'battleship']) {
        await page.selectOption('#model', id);
        await page.locator('#status').filter({ hasText: 'Loaded' }).waitFor();
        await page.screenshot({ path: out + '/' + id + '-studio.png' });
        await page.click('#map-size');
        await page.screenshot({ path: out + '/' + id + '-map.png' });
    }
    if (!process.env.REFERENCE_ONLY) {
        const download = page.waitForEvent('download', { timeout: 120000 });
        await page.click('#sheet');
        await (await download).saveAs(out + '/all-contact-sheet.png');
        console.log(await page.locator('#status').innerText());
    }
    if (errors.length) throw Error(errors.join('\n'));
    console.log('Reference browser screenshots captured', out);
} finally {
    await browser.close();
}
