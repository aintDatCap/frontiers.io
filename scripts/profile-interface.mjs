// Reproducible UI task sampling. Run against a built candidate or dev server:
// UI_URL=http://127.0.0.1:5173/ node scripts/profile-interface.mjs
// Numbers include Playwright input and two animation frames; not engine FPS.
import { chromium } from 'playwright';
import { performance } from 'node:perf_hooks';

const url = process.env.UI_URL || 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
    ...(process.env.CHROME_EXECUTABLE
        ? { executablePath: process.env.CHROME_EXECUTABLE }
        : { channel: 'chrome' }),
    headless: true,
    args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const results = [];
try {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(url);
    await page.locator('[data-action=start]').click();
    await page.locator('#nav button').first().waitFor({ timeout: 30000 });
    await page.locator('.tactical-canvas').waitFor();
    await page.evaluate(() => {
        const counts = { records: 0, inserted: 0, removed: 0, attributes: 0 };
        const observer = new MutationObserver((records) => {
            for (const record of records) {
                counts.records++;
                counts.inserted += record.addedNodes.length;
                counts.removed += record.removedNodes.length;
                if (record.type === 'attributes') counts.attributes++;
            }
        });
        for (const selector of ['.topbar', '#nav', '#left', '#right']) {
            const element = document.querySelector(selector);
            if (element)
                observer.observe(element, {
                    childList: true,
                    subtree: true,
                    attributes: true,
                    characterData: true,
                });
        }
        window.interfaceProfile = {
            reset() {
                observer.takeRecords();
                Object.keys(counts).forEach((key) => {
                    counts[key] = 0;
                });
            },
            read() {
                return { ...counts };
            },
        };
    });
    const tasks = [
        ['resources', '#nav [data-value=resources]'],
        ['expand coal', '#right [data-material=coal] > summary'],
        ['settle day', '[data-action=step]'],
        ['production', '#nav [data-value=production]'],
        ['research', '#nav [data-value=researchPolicy]'],
        ['technology', '#screen-nav [data-value=technology]'],
        ['select technology', '.tech-node[data-value=industry]'],
        ['military', '#nav [data-value=army]'],
        ['return to map', '#nav [data-value=overview]'],
    ];
    for (const [task, selector] of tasks) {
        await page.evaluate(() => window.interfaceProfile.reset());
        const start = performance.now();
        await page.locator(selector).click();
        await page.evaluate(
            () =>
                new Promise((resolve) =>
                    requestAnimationFrame(() => requestAnimationFrame(resolve)),
                ),
        );
        const elapsedMs = Math.round((performance.now() - start) * 10) / 10;
        const mutations = await page.evaluate(() => window.interfaceProfile.read());
        results.push({ task, elapsedMs, ...mutations });
    }
    console.log(
        JSON.stringify(
            {
                url,
                viewport: '1440x900',
                dpr: 1,
                renderer: 'headless SwiftShader',
                chrome: browser.version(),
                errors,
                results,
            },
            null,
            2,
        ),
    );
    if (errors.length) process.exitCode = 1;
} finally {
    await browser.close();
}
