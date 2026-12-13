import { test, expect } from '@playwright/test';
import { mapX, mapY, MAP_WIDTH, MAP_HEIGHT } from '../../src/map-raster';

test('3D map: camera, selection, orders, modes, Soviet geography and restart', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error' && /shader|webgl/i.test(m.text())) errors.push(m.text());
    });
    await page.goto('/');
    await expect(page.locator('h1')).toContainText('frontiers');
    await page.locator('[data-action=start]').click();
    await expect(page.locator('.terrain-canvas')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('.tactical-canvas')).toBeVisible();
    await expect(page.locator('#left h2')).toHaveText('Berlin');
    const canvas = page.locator('.tactical-canvas');
    await expect(canvas).toHaveAttribute('data-map-lod', 'strategic');
    await expect(canvas).toHaveAttribute('data-province-opacity', '0.000');
    await expect(canvas).toHaveAttribute('data-province-paths', '0');
    await expect(canvas).toHaveAttribute('data-terrain-triangles', '12000');
    await page.keyboard.press('F3');
    await expect(page.locator('.map-diagnostics')).toBeVisible();
    await expect(page.locator('.map-diagnostics')).toContainText('STRATEGIC');
    await page.keyboard.press('F3');
    await expect(page.locator('.map-diagnostics')).toBeHidden();
    await page.waitForTimeout(300);
    const idlePixi = await canvas.getAttribute('data-pixi-renders');
    const idleTerrain = await canvas.getAttribute('data-terrain-renders');
    const cachedBorders = await canvas.getAttribute('data-border-builds');
    await page.waitForTimeout(450);
    await expect(canvas).toHaveAttribute('data-pixi-renders', idlePixi!);
    await expect(canvas).toHaveAttribute('data-terrain-renders', idleTerrain!);
    const strategicOffset = Number(await canvas.getAttribute('data-map-offset-x'));
    await page.keyboard.down('ArrowRight');
    try {
        await expect(canvas).toHaveAttribute('data-terrain-resolution', '0.75');
        await expect
            .poll(
                async () =>
                    strategicOffset - Number(await canvas.getAttribute('data-map-offset-x')),
            )
            .toBeGreaterThan(80);
        await expect(canvas).toHaveAttribute('data-border-builds', cachedBorders!);
    } finally {
        await page.keyboard.up('ArrowRight');
    }
    await expect(canvas).toHaveAttribute('data-terrain-resolution', '1');
    await page.locator('[data-action=capital]').click();
    const box = (await page.locator('#map').boundingBox())!;
    const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
    await page.mouse.click(x, y);
    await expect(page.locator('#left h2')).toHaveText('Berlin');
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -350);
    await expect(canvas).toHaveAttribute('data-map-lod', 'operational');
    await expect
        .poll(async () => Number(await canvas.getAttribute('data-map-zoom')))
        .toBeGreaterThan(6.3);
    await expect(canvas).toHaveAttribute('data-terrain-resolution', '1');
    await expect(canvas).toHaveAttribute('data-province-opacity', '0.000');
    await expect(canvas).toHaveAttribute('data-province-paths', '0');
    await page.mouse.click(x, y);
    await expect(page.locator('#left h2')).toHaveText('Berlin');
    await page.mouse.click(x - 35, y, { button: 'right' });
    await expect(page.locator('#toast')).toContainText(/Orders? issued/);
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -2500);
    await expect(page.locator('.tactical-canvas')).toHaveAttribute('data-map-zoom', '48.000', {
        timeout: 25000,
    });
    await expect(canvas).toHaveAttribute('data-map-lod', 'tactical');
    await expect(canvas).toHaveAttribute('data-province-opacity', '1.000');
    await expect
        .poll(async () => Number(await canvas.getAttribute('data-province-paths')))
        .toBeGreaterThan(0);
    await expect
        .poll(async () => Number(await canvas.getAttribute('data-terrain-triangles')))
        .toBeLessThan(432000);
    await page.mouse.click(x, y);
    await expect(page.locator('#left h2')).toHaveText('Berlin');
    await page.screenshot({
        path: test.info().outputPath('terrain-tactical.jpg'),
        type: 'jpeg',
        quality: 90,
    });
    await page.locator('[data-action=mode][data-value=terrain]').click();
    await expect(page.locator('#map-label')).toHaveText('TERRAIN MAP');
    await page.mouse.move(x, y);
    const offset = Number(await canvas.getAttribute('data-map-offset-x'));
    await page.keyboard.down('ArrowRight');
    try {
        await expect
            .poll(async () => offset - Number(await canvas.getAttribute('data-map-offset-x')), {
                timeout: 15000,
            })
            .toBeGreaterThan(350);
    } finally {
        await page.keyboard.up('ArrowRight');
    }
    await page.mouse.click(x, y);
    await expect(page.locator('#left h2')).not.toHaveText('Berlin');
    await page.locator('[data-action=worldView]').click();
    await page.locator('[data-action=mode][data-value=political]').click();
    await expect(canvas).toHaveAttribute('data-map-lod', 'strategic');
    await expect(canvas).toHaveAttribute('data-province-paths', '0');
    await page.screenshot({
        path: test.info().outputPath('terrain-strategic.jpg'),
        type: 'jpeg',
        quality: 90,
    });
    const fit = Math.min(box.width / MAP_WIDTH, box.height / MAP_HEIGHT);
    const ox = box.x + (box.width - MAP_WIDTH * fit) / 2,
        oy = box.y + (box.height - MAP_HEIGHT * fit) / 2;
    for (const [lon, lat] of [
        [175, 67],
        [-175, 66],
    ]) {
        await page.mouse.click(ox + mapX(lon) * fit, oy + mapY(lat) * fit);
        await expect(page.locator('#left .panel-header')).toContainText('Soviet Union');
    }
    await page.locator('[data-action=capital]').click();
    await expect(page.locator('#left h2')).toHaveText('Berlin');
    await page.locator('[data-action=pauseMenu]').click();
    await page.locator('dialog [data-action=confirmMenu]').click();
    await page.locator('dialog [data-action=leaveCampaign]').click();
    await expect(page.locator('#map canvas')).toHaveCount(0);
    await page.locator('[data-action=start]').click();
    await expect(page.locator('.terrain-canvas')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('#map canvas')).toHaveCount(2);
    expect(errors).toEqual([]);
});
