import { chromium } from '@playwright/test';
const url = process.argv[2] ?? 'http://127.0.0.1:4197/';
const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
    });
    await page.addInitScript(() => {
        window.glStats = { draws: 0, buffers: 0, textures: 0, contexts: 0 };
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (...args) {
            const result = get.apply(this, args);
            if (result instanceof WebGL2RenderingContext && !result.__counted) {
                result.__counted = true;
                window.glStats.contexts++;
            }
            return result;
        };
        for (const [name, key, delta] of [
            ['drawArrays', 'draws', 1],
            ['drawElements', 'draws', 1],
            ['drawArraysInstanced', 'draws', 1],
            ['drawElementsInstanced', 'draws', 1],
            ['createBuffer', 'buffers', 1],
            ['deleteBuffer', 'buffers', -1],
            ['createTexture', 'textures', 1],
            ['deleteTexture', 'textures', -1],
        ]) {
            const orig = WebGL2RenderingContext.prototype[name];
            WebGL2RenderingContext.prototype[name] = function (...args) {
                const result = orig.apply(this, args);
                if ((delta === 1 && (key === 'draws' || result)) || (delta === -1 && args[0]))
                    window.glStats[key] += delta;
                return result;
            };
        }
    });
    await page.goto(url);
    await page.locator('[data-action=start]').click();
    const canvas = page.locator('.tactical-canvas');
    await canvas.waitFor();
    const box = await page.locator('#map').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -1400);
    await page.waitForTimeout(1400);
    const measure = async (pan) =>
        page.evaluate(async (pan) => {
            const before = window.glStats.draws,
                start = performance.now();
            let prev = start,
                dir = '';
            const frames = [];
            const setDirection = (next) => {
                if (dir === next) return;
                if (dir)
                    document.body.dispatchEvent(
                        new KeyboardEvent('keyup', { key: dir, bubbles: true }),
                    );
                dir = next;
                if (dir)
                    document.body.dispatchEvent(
                        new KeyboardEvent('keydown', { key: dir, bubbles: true, cancelable: true }),
                    );
            };
            await new Promise((resolve) => {
                function tick(now) {
                    frames.push(now - prev);
                    prev = now;
                    if (now - start < 2500) {
                        if (pan)
                            setDirection(
                                Math.floor((now - start) / 650) % 2 ? 'ArrowLeft' : 'ArrowRight',
                            );
                        requestAnimationFrame(tick);
                    } else {
                        setDirection('');
                        resolve();
                    }
                }
                requestAnimationFrame(tick);
            });
            const sorted = frames.toSorted((a, b) => a - b);
            return {
                fps: +((frames.length * 1000) / (prev - start)).toFixed(1),
                p95Ms: +sorted[Math.floor((sorted.length - 1) * 0.95)].toFixed(1),
                draws: window.glStats.draws - before,
            };
        }, pan);
    const snapshot = () =>
        page.evaluate(() => ({
            gl: { ...window.glStats },
            map: { ...document.querySelector('.tactical-canvas').dataset },
        }));
    const results = [];
    for (const mode of ['miniatures', 'counters', 'reduced-motion']) {
        if (await page.locator('#unit-miniatures').count()) {
            await page.locator('#unit-miniatures').setChecked(mode !== 'counters');
            await page.locator('#unit-effects').setChecked(mode !== 'reduced-motion');
        } else if (mode !== 'miniatures') break;
        await page.locator('[data-action=capital]').click();
        await page.waitForTimeout(800);
        const idle = await measure(false),
            initial = await snapshot(),
            pan = await measure(true);
        await page.waitForTimeout(300);
        results.push({ mode, idle, pan, initial, final: await snapshot() });
    }
    console.log(
        JSON.stringify(
            { url, driver: 'Chrome SwiftShader', viewport: '1440x900', results },
            null,
            2,
        ),
    );
} finally {
    await browser.close();
}
