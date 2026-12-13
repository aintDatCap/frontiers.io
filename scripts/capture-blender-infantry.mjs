import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const root = process.env.INFANTRY_CAPTURE_DIR || 'test-results/blender-infantry';
await mkdir(root, { recursive: true });
const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error' && /shader|WebGLProgram/i.test(m.text())) errors.push(m.text());
    });
    const phases = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
    // Compose only from images returned by this capture, never from old PNGs.
    async function sheet(frames, name, columns = 9) {
        const image = await page.evaluate(
            async ({ frames, columns }) => {
                const canvas = document.createElement('canvas');
                const size = 180;
                canvas.width = columns * size;
                canvas.height = Math.ceil(frames.length / columns) * size;
                const ctx = canvas.getContext('2d');
                for (const [i, frame] of frames.entries()) {
                    const img = new Image();
                    img.src = 'data:image/png;base64,' + frame;
                    await img.decode();
                    ctx.drawImage(
                        img,
                        (i % columns) * size,
                        Math.floor(i / columns) * size,
                        size,
                        size,
                    );
                }
                return canvas.toDataURL('image/png').split(',')[1];
            },
            { frames, columns },
        );
        await writeFile(root + '/' + name + '.png', Buffer.from(image, 'base64'));
    }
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
                const strips = [];
                for (const view of ['front', 'side', 'threeQuarter', 'map']) {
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
                    strips.push(...frames);
                    for (const [i, data] of frames.entries())
                        await writeFile(
                            `${root}/${source}-${lod}-${pose}-${view}-${i}.png`,
                            Buffer.from(data, 'base64'),
                        );
                }
                await sheet(strips, source + '-' + lod + '-' + pose + '-sheet');
                if (source === 'new' && process.env.INFANTRY_CLOSEUP_PHASES === '1') {
                    for (const [i, phase] of phases.entries()) {
                        const close = await page.evaluate(
                            ({ key, pose, phase }) =>
                                window.captureMiniatureReview(key, pose, phase, true),
                            { key, pose, phase },
                        );
                        for (const view of ['front', 'side', 'threeQuarter'])
                            await writeFile(
                                root + '/close-' + lod + '-' + pose + '-' + view + '-' + i + '.png',
                                Buffer.from(close[view], 'base64'),
                            );
                    }
                }
            }
            if (source === 'new') {
                const strips = [];
                for (const [from, to] of [
                    ['idle', 'move'],
                    ['move', 'combat'],
                    ['combat', 'idle'],
                ]) {
                    const frames = await page.evaluate(
                        ({ key, from, to, phases }) =>
                            window.captureMiniatureAnimation(key, to, phases, 'threeQuarter', {
                                from,
                                to,
                            }),
                        { key, from, to, phases },
                    );
                    strips.push(...frames);
                    for (const [i, data] of frames.entries())
                        await writeFile(
                            root + '/transition-' + lod + '-' + from + '-' + to + '-' + i + '.png',
                            Buffer.from(data, 'base64'),
                        );
                }
                await sheet(strips, 'transitions-' + lod);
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
