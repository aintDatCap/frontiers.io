import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
const root = process.env.CAVALRY_CAPTURE_DIR || 'test-results/blender-cavalry';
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
    async function sheet(frames, name, labels, columns = 9) {
        const image = await page.evaluate(
            async ({ frames, columns, labels }) => {
                const canvas = document.createElement('canvas');
                const size = 180;
                canvas.width = columns * size;
                canvas.height = Math.ceil(frames.length / columns) * size;
                const ctx = canvas.getContext('2d');
                for (const [i, frame] of frames.entries()) {
                    const img = new Image();
                    img.src = 'data:image/png;base64,' + frame;
                    await img.decode();
                    if (i >= columns * 3 && frames.length === columns * 4) {
                        ctx.drawImage(
                            img,
                            (img.width - size) / 2,
                            (img.height - size) / 2,
                            size,
                            size,
                            (i % columns) * size,
                            Math.floor(i / columns) * size,
                            size,
                            size,
                        );
                    } else
                        ctx.drawImage(
                            img,
                            (i % columns) * size,
                            Math.floor(i / columns) * size,
                            size,
                            size,
                        );
                    ctx.fillStyle = '#141a20';
                    ctx.fillRect((i % columns) * size, Math.floor(i / columns) * size, size, 17);
                    ctx.fillStyle = '#fff';
                    ctx.font = '11px sans-serif';
                    ctx.fillText(
                        labels[i],
                        (i % columns) * size + 5,
                        Math.floor(i / columns) * size + 12,
                    );
                }
                return canvas.toDataURL('image/png').split(',')[1];
            },
            { frames, columns, labels },
        );
        await writeFile(root + '/' + name + '.png', Buffer.from(image, 'base64'));
    }
    await page.goto((process.argv[2] ?? 'http://127.0.0.1:5173') + '/model-studio.html?review');
    await page.locator('#status').filter({ hasText: 'Loaded' }).waitFor();
    await page.selectOption('#model', 'cavalry');
    for (const lod of [1, 2]) {
        for (const [source, key] of [
            ['old', 'cavalry-lod' + lod],
            ['new', 'cavalry-blender-lod' + lod],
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
                const strips = [],
                    labels = [];
                const samples = phases;
                for (const view of ['front', 'side', 'threeQuarter', 'map']) {
                    const frames = await page.evaluate(
                        ({ key, pose, view, samples }) =>
                            window.captureMiniatureAnimation(key, pose, samples, view),
                        { key, pose, view, samples },
                    );
                    strips.push(...frames);
                    labels.push(...samples.map((p) => view + ' ' + p.toFixed(3)));
                    for (const [i, data] of frames.entries())
                        await writeFile(
                            `${root}/${source}-${lod}-${pose}-${view}-${i}.png`,
                            Buffer.from(data, 'base64'),
                        );
                }
                await sheet(strips, source + '-' + lod + '-' + pose + '-sheet', labels);
                if (source === 'new') {
                    const other = await page.evaluate(
                        ({ key, pose, samples }) =>
                            window.captureMiniatureAnimation(key, pose, samples, 'oppositeSide'),
                        { key, pose, samples },
                    );
                    await sheet(
                        other,
                        'new-' + lod + '-' + pose + '-opposite-sheet',
                        samples.map((p) => 'opposite ' + p.toFixed(3)),
                    );
                    const dense = Array.from({ length: 17 }, (_, i) => i / 16);
                    for (const view of ['side', 'oppositeSide', 'front', 'top']) {
                        const frames = await page.evaluate(
                            ({ key, pose, dense, view }) =>
                                window.captureMiniatureAnimation(key, pose, dense, view),
                            { key, pose, dense, view },
                        );
                        await sheet(
                            frames,
                            'new-' + lod + '-' + pose + '-dense-' + view,
                            dense.map((p) => view + ' ' + p.toFixed(3)),
                            5,
                        );
                        if (view === 'side')
                            for (const [i, data] of frames.entries())
                                await writeFile(
                                    root +
                                        '/loop-' +
                                        lod +
                                        '-' +
                                        pose +
                                        '-' +
                                        String(i).padStart(2, '0') +
                                        '.png',
                                    Buffer.from(data, 'base64'),
                                );
                    }
                    if (pose === 'move') {
                        const contact = await page.evaluate(
                            (key) => window.captureMiniatureReview(key, 'move', 0.375, true),
                            key,
                        );
                        for (const [view, data] of Object.entries(contact))
                            await writeFile(
                                root + '/new-' + lod + '-move-contact-' + view + '.png',
                                Buffer.from(data, 'base64'),
                            );
                    }
                    if (pose === 'combat') {
                        const peak = await page.evaluate(
                            (key) => window.captureMiniatureReview(key, 'combat', 0.25, true),
                            key,
                        );
                        for (const [view, data] of Object.entries(peak))
                            await writeFile(
                                root + '/new-' + lod + '-combat-peak-' + view + '.png',
                                Buffer.from(data, 'base64'),
                            );
                    }
                }
                if (source === 'new' && process.env.CAVALRY_CLOSEUP_PHASES === '1') {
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
                const strips = [],
                    labels = [];
                for (const [from, to] of [
                    ['idle', 'move'],
                    ['move', 'combat'],
                    ['combat', 'idle'],
                    ['idle', 'combat'],
                    ['combat', 'move'],
                    ['move', 'idle'],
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
                    labels.push(...phases.map((p) => from + ' > ' + to + ' ' + p.toFixed(3)));
                    for (const [i, data] of frames.entries())
                        await writeFile(
                            root + '/transition-' + lod + '-' + from + '-' + to + '-' + i + '.png',
                            Buffer.from(data, 'base64'),
                        );
                }
                await sheet(strips, 'transitions-' + lod, labels);
            }
        }
        await page.selectOption('#lod', String(lod));
        await page.selectOption('#infantry-source', 'ab');
        await page.locator('#status').filter({ hasText: 'Loaded · 2' }).waitFor();
        await page.screenshot({ path: `${root}/studio-ab-lod${lod}.png` });
    }
    if (process.env.CAVALRY_BENCHMARK === '1') {
        const results = [];
        for (const lod of [1, 2]) {
            for (const [key, count] of [
                ['cavalry-lod' + lod, 16],
                ['cavalry-blender-lod' + lod, 16],
                ['cavalry-lod' + lod, 8],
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
    const hashes = {};
    for (const name of [
        'cavalry-lod1',
        'cavalry-lod2',
        'cavalry-blender-lod1',
        'cavalry-blender-lod2',
    ])
        hashes[name] = createHash('sha256')
            .update(await readFile('public/models/units/' + name + '.glb'))
            .digest('hex');
    await writeFile(root + '/provenance.json', JSON.stringify(hashes, null, 2) + '\n');
    if (errors.length) throw Error(errors.join('\n'));
    console.log('Both LODs, all poses, A/B UI: captured');
} finally {
    await browser.close();
}
