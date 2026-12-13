import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const root = 'test-results/blender-infantry';
await mkdir(root, { recursive: true });
const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto((process.argv[2] ?? 'http://127.0.0.1:5173') + '/model-studio.html?review');
    await page.locator('#status').filter({ hasText: 'Loaded' }).waitFor();
    for (const lod of [1, 2]) {
        for (const [source, key] of [
            ['old', 'infantry-lod' + lod],
            ['new', 'infantry-blender-lod' + lod],
        ]) {
            for (const pose of ['idle', 'move', 'combat']) {
                const imgs = await page.evaluate(
                    ({ key, pose }) => window.captureMiniatureReview(key, pose, 0.25, true),
                    { key, pose },
                );
                for (const [view, data] of Object.entries(imgs))
                    await writeFile(
                        `${root}/${source}-${lod}-${pose}-${view}.png`,
                        Buffer.from(data, 'base64'),
                    );
                for (const view of ['side', 'threeQuarter', 'map']) {
                    const frames = await page.evaluate(
                        ({ key, pose, view }) =>
                            window.captureMiniatureAnimation(
                                key,
                                pose,
                                [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1],
                                view,
                            ),
                        { key, pose, view },
                    );
                    for (const [i, data] of frames.entries())
                        await writeFile(
                            `${root}/${source}-${lod}-${pose}-${view}-${i}.png`,
                            Buffer.from(data, 'base64'),
                        );
                }
            }
        }
        await page.selectOption('#lod', String(lod));
        await page.selectOption('#infantry-source', 'ab');
        await page.locator('#status').filter({ hasText: 'Loaded · 2' }).waitFor();
        await page.screenshot({ path: `${root}/studio-ab-lod${lod}.png` });
    }
    if (process.env.INFANTRY_BENCHMARK === '1') {
        const results = [];
        for (const lod of [1, 2]) {
            for (const [key, count] of [
                ['infantry-lod' + lod, 16],
                ['infantry-blender-lod' + lod, 16],
                ['infantry-lod' + lod, 8],
            ]) {
                results.push(
                    await page.evaluate(
                        ([key, count]) => window.benchmarkInfantry(key, count),
                        [key, count],
                    ),
                );
            }
        }
        await writeFile(
            root + '/benchmark.json',
            JSON.stringify(
                {
                    browser: 'Chrome, SwiftShader, 1440x900 viewport',
                    frames: 90,
                    warmup: 15,
                    results,
                },
                null,
                4,
            ) + '\n',
        );
    }
    if (errors.length) throw Error(errors.join('\n'));
    console.log('Both LODs, all poses, A/B UI: captured');
} finally {
    await browser.close();
}
