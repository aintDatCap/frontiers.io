import { test, expect } from '@playwright/test';

for (const kind of ['missing manifest', 'corrupt compressed asset'] as const) {
    test('Strategic Atlas fails safely to canonical 2D map: ' + kind, async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        if (kind === 'missing manifest')
            await page.route('**/atlas/manifest.json', (route) =>
                route.fulfill({ status: 404, body: 'missing' }),
            );
        else
            await page.route('**/atlas/patterns.bin', (route) =>
                route.fulfill({ status: 200, body: 'invalid bytes' }),
            );
        await page.goto('/');
        await page.locator('[data-action=start]').click();
        const canvas = page.locator('.tactical-canvas');
        await expect(canvas).toHaveAttribute(
            'data-terrain-fallback',
            /manifest unavailable|checksum mismatch/,
            { timeout: 30000 },
        );
        await expect(page.locator('.terrain-canvas')).toHaveCount(0);
        await expect(page.locator('#left h2')).toHaveText('Berlin');
        await page.locator('[data-action=capital]').click();
        const box = (await page.locator('#map').boundingBox())!;
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await expect(page.locator('#left h2')).toHaveText('Berlin');
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, -2500);
        await expect(canvas).toHaveAttribute('data-map-zoom', '48.000', { timeout: 15000 });
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await expect(page.locator('#left h2')).toHaveText('Berlin');
        await page.locator('[data-action=mode][data-value=supply]').click();
        await expect(page.locator('#map-label')).toHaveText('SUPPLY MAP');
        expect(errors).toEqual([]);
    });
}
