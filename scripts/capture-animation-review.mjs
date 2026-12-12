import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:4201';
const filter = process.argv[3];
const root = 'test-results/animation-frames';
const manifest = JSON.parse(await readFile('public/models/units/manifest.json', 'utf8'));
const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error' && /shader|webgl/i.test(m.text())) errors.push(m.text());
    });
    await page.goto(base + '/model-studio.html?review');
    await page.locator('#status').filter({ hasText: 'Loaded' }).waitFor();
    const phases = Array.from({ length: 16 }, (_, i) => i / 16);
    for (const entry of manifest.entries.filter(
        (e) => !filter || e.id === filter || e.category === filter,
    )) {
        const folder = join(root, entry.key);
        await mkdir(folder, { recursive: true });
        for (const [pose, view] of [
            ['move', 'side'],
            ['combat', 'front'],
        ]) {
            const frames = await page.evaluate(
                ({ key, pose, view, phases }) =>
                    window.captureMiniatureAnimation(key, pose, phases, view),
                { key: entry.key, pose, view, phases },
            );
            if (frames.length !== phases.length) throw Error('Missing frames ' + entry.key);
            for (const [i, png] of frames.entries())
                await writeFile(
                    join(folder, pose + '-' + String(i).padStart(2, '0') + '.png'),
                    Buffer.from(png, 'base64'),
                );
        }
        console.log(entry.key);
    }
    if (errors.length) throw Error(errors.join('\n'));
} finally {
    await browser.close();
}
