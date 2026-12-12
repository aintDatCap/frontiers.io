import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:4197';
const stage = process.argv[3];
if (!['before', 'after'].includes(stage)) throw Error('Specify before or after');
const root = 'docs/unit-model-review/polishing';
const manifest = JSON.parse(await readFile('public/models/units/manifest.json', 'utf8'));
const entries = manifest.entries.filter(
    (entry) => !process.argv[4] || entry.category === process.argv[4],
);
const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(base + '/model-studio.html?review');
    await page.locator('#status').filter({ hasText: 'Loaded' }).waitFor();
    for (const entry of entries) {
        const path = join(root, entry.id, entry.preset, 'lod' + entry.lod, stage);
        await mkdir(path, { recursive: true });
        const frames = await page.evaluate((key) => window.captureMiniatureReview(key), entry.key);
        if (Object.keys(frames).length !== 5) throw Error('Incomplete capture: ' + entry.key);
        for (const [name, data] of Object.entries(frames)) {
            const png = Buffer.from(data, 'base64');
            if (png.readUInt32BE(16) !== 1024 || png.readUInt32BE(20) !== 1024)
                throw Error('Incorrect capture size: ' + entry.key);
            await writeFile(join(path, name + '.png'), png);
        }
        await writeFile(join(path, 'entry.json'), JSON.stringify(entry, null, 2) + '\n');
        console.log(stage, entry.key);
    }
    if (errors.length) throw Error(errors.join('\n'));
} finally {
    await browser.close();
}
