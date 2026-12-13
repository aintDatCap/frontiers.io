import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
const root = process.env.ATLAS_CAPTURE_DIR ?? 'test-results/strategic-atlas/prototypes/captures';
await mkdir(root, { recursive: true });
const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
    const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: 1,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text() + ' ' + m.location().url);
    });
    page.on('response', (r) => {
        if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
    });
    for (const region of ['alps', 'north-sea', 'mediterranean'])
        for (const style of ['sculpted', 'restrained']) {
            const views = [
                ['terrain', 12, 0],
                ['terrain', 20, 30],
                ['terrain', 20, 50],
                ['political', 12, 30],
                ['terrain', 48, 30],
                ['political', 48, 30],
            ];
            if (region === 'mediterranean')
                views.push(['terrain', 48, 30, 'desert'], ['political', 48, 30, 'desert']);
            for (const [mode, zoom, tilt, focus] of views) {
                const params = new URLSearchParams({
                    region,
                    style,
                    mode,
                    zoom,
                    tilt,
                    ...(focus ? { focus } : {}),
                });
                await page.goto(
                    (process.argv[2] ?? 'http://127.0.0.1:5173') +
                        '/art/strategic-atlas/preview.html?' +
                        params,
                );
                await page.locator('body[data-ready=true]').waitFor({ timeout: 20000 });
                await page.screenshot({
                    path:
                        root +
                        '/' +
                        [region, style, mode, zoom, tilt, ...(focus ? [focus] : [])].join('-') +
                        '.png',
                });
            }
        }
    if (errors.length) throw Error(errors.join('\n'));
} finally {
    await browser.close();
}
