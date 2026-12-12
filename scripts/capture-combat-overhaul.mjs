import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:4201';
const filter = process.argv[3];
const root = 'docs/unit-model-review/combat-overhaul/after/frames';
const ids = [
    'infantry',
    'militia',
    'garrison',
    'mountain',
    'paratrooper',
    'marine',
    'engineer',
    'motorized',
    'mechanized',
    'carrier',
    'submarine',
];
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
    for (const entry of manifest.entries.filter(
        (e) => ids.includes(e.id) && (!filter || new RegExp(filter).test(e.key)),
    )) {
        const folder = join(root, entry.key);
        await mkdir(folder, { recursive: true });
        const long = ['carrier', 'submarine'].includes(entry.id);
        for (const view of ['front', 'side', 'threeQuarter', 'map']) {
            for (const [label, pose, n, transition] of [
                ['idle', 'idle', 1],
                ['move', 'move', 16],
                ['combat', 'combat', long ? 60 : 24],
                ['enter', 'combat', 12, { from: 'move', to: 'combat' }],
                ['exit', 'idle', 12, { from: 'combat', to: 'idle' }],
            ]) {
                const phases = Array.from({ length: n }, (_, i) => i / (transition ? n - 1 : n));
                const frames = await page.evaluate(
                    ({ key, pose, view, phases, transition }) =>
                        window.captureMiniatureAnimation(key, pose, phases, view, transition),
                    { key: entry.key, pose, view, phases, transition },
                );
                if (frames.length !== n) throw Error('Missing frames ' + entry.key);
                for (const [i, png] of frames.entries())
                    await writeFile(
                        join(
                            folder,
                            view + '-' + label + '-' + String(i).padStart(2, '0') + '.png',
                        ),
                        Buffer.from(png, 'base64'),
                    );
            }
        }
        console.log(entry.key);
    }
    if (errors.length) throw Error(errors.join('\n'));
} finally {
    await browser.close();
}
