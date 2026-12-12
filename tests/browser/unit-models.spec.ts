import { test, expect } from '@playwright/test';
test('studio exported assets, palette, LOD comparison, controls and download', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/model-studio.html');
    await expect(page.locator('#status')).toContainText('Loaded');
    await expect(page.locator('#model option')).toHaveCount(32);
    await page.locator('#model').selectOption('medium_armor');
    await page.locator('#preset').selectOption('soviet');
    await page.locator('#palette').selectOption('SOV');
    await expect(page.locator('#stats')).toContainText('medium_armor-soviet-lod2');
    await page.locator('#compare').click();
    await expect(page.locator('#stats')).toContainText('medium_armor-soviet-lod1');
    await page.locator('#wire').check();
    await page.locator('#bounds').check();
    await page.locator('#unlit').check();
    await expect(page.locator('#status')).toContainText('2 exported models');
    await page.locator('#map-angle').click();
    await page.locator('#map-size').click();
    await page.locator('#reset').click();
    await page.locator('#animation').selectOption('move');
    await page.locator('#play').click();
    await page.locator('#play').click();
    await page.locator('#restart').click();
    await page.locator('#background').selectOption('water');
    await page.locator('#lighting').selectOption('side');
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('#shot').click(),
    ]);
    expect(download.suggestedFilename()).toContain('miniature-');
    await page.locator('#lod').selectOption('0');
    await expect(page.locator('#counter')).toBeVisible();
    expect(errors).toEqual([]);
});
test('studio gracefully handles failed asset', async ({ page }) => {
    await page.route('**/infantry-lod2.glb', (r) => r.abort());
    await page.goto('/model-studio.html');
    await expect(page.locator('#status')).toContainText('counter fallback');
    await expect(page.locator('#counter')).toBeVisible();
});
test('map unit thresholds, budget, persistent NATO and effects, idle', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await page.locator('[data-action=start]').click();
    const canvas = page.locator('.tactical-canvas');
    await expect(canvas).toHaveAttribute('data-unit-model-lod', '0');
    await expect(canvas).toHaveAttribute('data-unit-model-loads', '0');
    const box = (await page.locator('#map').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -700);
    await expect(canvas).toHaveAttribute('data-unit-model-lod', '1', { timeout: 20000 });
    await expect
        .poll(async () => Number(await canvas.getAttribute('data-unit-model-instances')), {
            timeout: 20000,
        })
        .toBeGreaterThan(0);
    await page.screenshot({ path: test.info().outputPath('map-operative.png') });
    await page.mouse.wheel(0, -700);
    await expect(canvas).toHaveAttribute('data-unit-model-lod', '2', { timeout: 20000 });
    await expect
        .poll(async () => Number(await canvas.getAttribute('data-unit-model-instances')))
        .toBeGreaterThan(0);
    expect(Number(await canvas.getAttribute('data-unit-model-triangles'))).toBeLessThanOrEqual(
        100000,
    );
    expect(Number(await canvas.getAttribute('data-unit-model-draw-calls'))).toBeLessThanOrEqual(40);
    await page.keyboard.press('F3');
    await expect(page.locator('.map-diagnostics')).toContainText('Models LOD 2');
    await page.screenshot({ path: test.info().outputPath('map-tactical.png') });
    await page.locator('#unit-effects').uncheck();
    await page.locator('#unit-miniatures').uncheck();
    await expect(canvas).toHaveAttribute('data-unit-model-lod', '0');
    await expect(canvas).toHaveAttribute('data-unit-model-instances', '0');
    expect(await page.evaluate(() => localStorage.getItem('frontiers.models.enabled'))).toBe(
        'false',
    );
    expect(await page.evaluate(() => localStorage.getItem('frontiers.models.effects'))).toBe(
        'false',
    );
    await page.waitForTimeout(500);
    const renders = await canvas.getAttribute('data-terrain-renders');
    await page.waitForTimeout(400);
    await expect(canvas).toHaveAttribute('data-terrain-renders', renders!);
    expect(errors).toEqual([]);
});
