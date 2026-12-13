import { chromium } from '@playwright/test';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const runs = Number(process.env.MAP_BENCHMARK_RUNS ?? 3);
const duration = Number(process.env.MAP_BENCHMARK_MS ?? 2500);
const viewport = { width: 1440, height: 900 };
const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
        window.mapDraws = 0;
        for (const name of [
            'drawArrays',
            'drawElements',
            'drawArraysInstanced',
            'drawElementsInstanced',
        ]) {
            const proto = WebGL2RenderingContext.prototype;
            const original = proto[name];
            proto[name] = function (...args) {
                window.mapDraws++;
                return original.apply(this, args);
            };
        }
    });
    const start = Date.now();
    await page.goto(url);
    await page.locator('[data-action=start]').click();
    await page.locator('.terrain-canvas').waitFor({ timeout: 45000 });
    const loadMs = Date.now() - start;
    const canvas = page.locator('.tactical-canvas');
    const box = await canvas.boundingBox();
    const measure = (pan = false) =>
        page.evaluate(
            ({ pan, duration }) =>
                new Promise((resolve) => {
                    const start = performance.now(),
                        before = window.mapDraws,
                        intervals = [],
                        offsets = [];
                    let previous = start,
                        direction = '';
                    const changeDirection = (next) => {
                        if (next === direction) return;
                        if (direction)
                            document.body.dispatchEvent(
                                new KeyboardEvent('keyup', { key: direction, bubbles: true }),
                            );
                        direction = next;
                        if (direction)
                            document.body.dispatchEvent(
                                new KeyboardEvent('keydown', {
                                    key: direction,
                                    bubbles: true,
                                    cancelable: true,
                                }),
                            );
                    };
                    function frame(now) {
                        intervals.push(now - previous);
                        offsets.push(
                            Number(document.querySelector('.tactical-canvas').dataset.mapOffsetX),
                        );
                        previous = now;
                        if (now - start < duration) {
                            if (pan)
                                changeDirection(
                                    Math.floor((now - start) / 650) % 2
                                        ? 'ArrowLeft'
                                        : 'ArrowRight',
                                );
                            requestAnimationFrame(frame);
                        } else {
                            changeDirection('');
                            const sorted = intervals.slice().sort((a, b) => a - b);
                            const percentile = (p) =>
                                +sorted[Math.floor((sorted.length - 1) * p)].toFixed(2);
                            resolve({
                                frames: intervals.length,
                                fps: +((intervals.length * 1000) / (now - start)).toFixed(1),
                                medianMs: percentile(0.5),
                                p95Ms: percentile(0.95),
                                draws: window.mapDraws - before,
                                panRangePx: Math.round(Math.max(...offsets) - Math.min(...offsets)),
                            });
                        }
                    }
                    requestAnimationFrame(frame);
                }),
            { pan, duration },
        );
    const results = [];
    for (const target of ['world', 2.5, 4, 8, 12, 20, 48]) {
        for (let run = 0; run < runs; run++) {
            await page.locator('[data-action=worldView]').click();
            await page.waitForTimeout(300);
            await page
                .locator(target === 'world' ? '[data-action=worldView]' : '[data-action=capital]')
                .click();
            if (target !== 'world') {
                await page.waitForTimeout(300);
                const current = Number(await canvas.getAttribute('data-map-zoom'));
                // The UI's wheel exponential is deterministic and preserves the center.
                await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
                await page.mouse.wheel(0, -Math.log(target / current) / 0.0015);
                await page.waitForFunction(
                    (target) =>
                        Math.abs(
                            Number(document.querySelector('.tactical-canvas').dataset.mapZoom) -
                                target,
                        ) < 0.06,
                    target,
                );
            }
            await page.waitForTimeout(600);
            const idle = await measure();
            const moving = await measure(true);
            await page.waitForTimeout(300);
            const diagnostics = await canvas.evaluate((el) => ({ ...el.dataset }));
            results.push({ target, run: run + 1, idle, moving, diagnostics });
        }
    }
    const driver = await page.evaluate(() => {
        const gl = document.querySelector('.terrain-canvas')?.getContext('webgl2');
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unavailable';
        return name;
    });
    console.log(
        JSON.stringify(
            {
                url,
                browser: browser.version(),
                viewport,
                driver,
                loadMs,
                runs,
                duration,
                results,
                errors,
            },
            null,
            2,
        ),
    );
    if (errors.length) process.exitCode = 1;
} finally {
    await browser.close();
}
