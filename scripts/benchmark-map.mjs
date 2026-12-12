import { chromium } from '@playwright/test';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 400));
  });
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
  await page.goto(url);
  await page.locator('[data-action=start]').click();
  await page.locator('.terrain-canvas').waitFor({ timeout: 45000 });
  await page.locator('[data-action=worldView]').click();
  await page.waitForTimeout(600);
  const measure = (pan = false) =>
    page.evaluate(
      (pan) =>
        new Promise((resolve) => {
          const start = performance.now(),
            before = window.mapDraws,
            intervals = [];
          let previous = start,
            direction = '';
          const offsets = [];
          const changeDirection = (next) => {
            if (next === direction) return;
            if (direction)
              document.body.dispatchEvent(
                new KeyboardEvent('keyup', { key: direction, bubbles: true }),
              );
            direction = next;
            if (direction)
              document.body.dispatchEvent(
                new KeyboardEvent('keydown', { key: direction, bubbles: true, cancelable: true }),
              );
          };
          function frame(now) {
            intervals.push(now - previous);
            offsets.push(Number(document.querySelector('.tactical-canvas').dataset.mapOffsetX));
            previous = now;
            if (now - start < 2500) {
              if (pan)
                changeDirection(Math.floor((now - start) / 650) % 2 ? 'ArrowLeft' : 'ArrowRight');
              requestAnimationFrame(frame);
            } else {
              changeDirection('');
              const elapsed = now - start,
                sorted = intervals.slice().sort((a, b) => a - b);
              resolve({
                frames: intervals.length,
                fps: +((intervals.length * 1000) / elapsed).toFixed(1),
                p95Ms: +sorted[Math.floor((sorted.length - 1) * 0.95)].toFixed(1),
                draws: window.mapDraws - before,
                panRangePx: Math.round(Math.max(...offsets) - Math.min(...offsets)),
              });
            }
          }
          requestAnimationFrame(frame);
        }),
      pan,
    );
  const idle = await measure();
  // Zoom to the continent scale; use the same camera movement for both versions.
  const box = await page.locator('#map').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -900);
  await page.waitForTimeout(1800);
  const moving = await measure(true);
  console.log(
    JSON.stringify(
      {
        url,
        idle,
        moving,
        zoom: await page.locator('.tactical-canvas').getAttribute('data-map-zoom'),
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
