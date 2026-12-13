import { chromium } from '@playwright/test';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
const manifest = JSON.parse(await readFile('src/ui-art-manifest.json', 'utf8'));
const folder = 'test-results/strategic-command/2d-art';
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    // Fixed chrome viewBoxes are functional nine-slice/texture geometry, not illustration margins.
    const art = await Promise.all(
        manifest
            .filter((a) => a.kind !== 'chrome')
            .map(async (a) => ({ ...a, source: await readFile('public' + a.path, 'utf8') })),
    );
    const chrome = manifest.filter((a) => a.kind === 'chrome');
    const report = [];
    for (const a of art) {
        await page.setContent(a.source);
        let b = await page.locator('svg').evaluate((svg) => {
            const b = svg.getBBox();
            return { x: b.x, y: b.y, w: b.width, h: b.height };
        });
        if (process.argv.includes('--fit')) {
            // Fit the authored vector geometry, including conservative stroke margin.
            const scale = Math.max((b.w + 3) / a.width, (b.h + 3) / a.height) / 0.89;
            const vw = a.width * scale,
                vh = a.height * scale;
            const x = b.x + (b.w - vw) / 2,
                y = b.y + (b.h - vh) / 2;
            const box = [x, y, vw, vh].map((v) => Number(v.toFixed(3))).join(' ');
            a.source = a.source.replace(/viewBox="[^"]+"/, 'viewBox="' + box + '"');
            await writeFile('public' + a.path, a.source);
            await page.setContent(a.source);
        }
        const v = await page.locator('svg').evaluate((svg) => {
            const v = svg.viewBox.baseVal;
            return { x: v.x, y: v.y, w: v.width, h: v.height };
        });
        report.push({
            id: a.kind + '/' + a.id,
            ...b,
            canvas: [a.width, a.height],
            viewBox: v,
            occupancy: Math.max((b.w + 3) / v.w, (b.h + 3) / v.h),
            clipped:
                b.x - 1.5 < v.x ||
                b.y - 1.5 < v.y ||
                b.x + b.w + 1.5 > v.x + v.w ||
                b.y + b.h + 1.5 > v.y + v.h,
        });
    }
    for (const mode of ['unlabelled', 'labelled']) {
        for (const category of ['equipment', 'other']) {
            const subset = art.filter((a) =>
                category === 'equipment' ? a.kind === 'equipment' : a.kind !== 'equipment',
            );
            const html = subset
                .map((a) => {
                    const maxH =
                        a.kind === 'equipment'
                            ? 64
                            : a.kind === 'resources'
                              ? 24
                              : a.kind === 'industries'
                                ? 48
                                : 32;
                    const scale = Math.min(
                        maxH / a.height,
                        (a.kind === 'equipment' ? 124 : maxH) / a.width,
                    );
                    const w = Math.round(a.width * scale),
                        h = Math.round(a.height * scale);
                    return (
                        '<div class="tile"><img style="width:' +
                        w +
                        'px;height:' +
                        h +
                        'px" src="data:image/svg+xml;base64,' +
                        Buffer.from(a.source).toString('base64') +
                        '">' +
                        (mode === 'labelled' ? '<small>' + a.kind + '/' + a.id + '</small>' : '') +
                        '</div>'
                    );
                })
                .join('');
            await page.setContent(
                '<style>body{background:#303a3c;color:#ded7c5;font:13px sans-serif;margin:12px;display:grid;grid-template-columns:repeat(' +
                    (category === 'equipment' ? 6 : 8) +
                    ',1fr);gap:8px}.tile{height:92px;display:flex;align-items:center;justify-content:center;flex-direction:column;border:1px solid #53605e;border-radius:4px}small{margin-top:5px;font-size:10px}</style>' +
                    html,
            );
            await page
                .locator('img')
                .evaluateAll((imgs) => Promise.all(imgs.map((i) => i.decode())));
            await page.screenshot({
                path: folder + '/' + category + '-' + mode + '.png',
                fullPage: true,
            });
        }
    }
    const chromeUrls = Object.fromEntries(
        await Promise.all(
            chrome.map(async (a) => [
                a.id,
                'data:image/svg+xml;base64,' +
                    Buffer.from(await readFile('public' + a.path, 'utf8')).toString('base64'),
            ]),
        ),
    );
    await page.setViewportSize({ width: 1240, height: 1040 });
    await page.setContent(
        `<style>body{margin:12px;background:#181d24;color:#eee8da;font:15px sans-serif}img{display:block}.row{display:flex;gap:12px;align-items:center;margin-top:12px}.sample{box-sizing:border-box;display:grid;place-items:center;background:#252d37}.frame{width:310px;height:135px;border:12px solid transparent;border-image:url('${chromeUrls.frame}') 12 stretch}.button{width:160px;height:44px;border:6px solid transparent;border-image:url('${chromeUrls.button}') 12 stretch}.texture{width:160px;height:135px;background:#252d37 url('${chromeUrls.texture}')} </style><img width=1200 height=720 src="${chromeUrls.campaign}"><div class=row><div class="sample frame">Window frame</div><div class="sample button">Command button</div><img width=320 height=64 src="${chromeUrls.plate}"><div class=texture></div></div>`,
    );
    await page.locator('img').evaluateAll((imgs) => Promise.all(imgs.map((i) => i.decode())));
    await page.screenshot({ path: folder + '/chrome-native.png', fullPage: true });
    await writeFile(folder + '/bounds.json', JSON.stringify(report, null, 2));
    console.log(
        JSON.stringify({
            assets: art.length,
            fixedChrome: chrome.length,
            clipped: report.filter((a) => a.clipped),
            small: report.filter((a) => a.occupancy < 0.8).map((a) => a.id),
        }),
    );
} finally {
    await browser.close();
}
