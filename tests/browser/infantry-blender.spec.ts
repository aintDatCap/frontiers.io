import { test, expect } from '@playwright/test';

test('Blender infantry prototype remains opt-in and supports A/B, LODs and poses', async ({
    page,
}) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error' && /shader|WebGLProgram/i.test(m.text())) errors.push(m.text());
    });
    await page.goto('/model-studio.html?review');
    await expect(page.locator('#status')).toContainText('Loaded');
    await expect(page.locator('#infantry-source')).toHaveValue('procedural');
    await expect(page.locator('#stats')).not.toContainText('blender');
    await page.selectOption('#infantry-source', 'ab');
    await expect(page.locator('#stats')).toContainText('infantry-blender-lod2');
    await expect(page.locator('#stats')).toContainText('infantry-lod2');
    await expect(page.locator('#palette')).toBeDisabled();
    await page.selectOption('#lod', '1');
    await expect(page.locator('#stats')).toContainText('infantry-blender-lod1');
    await page.selectOption('#infantry-source', 'blender');
    await expect(page.locator('#status')).toContainText('1 exported model');
    await page.locator('#compare').click();
    await expect(page.locator('#stats')).toContainText('infantry-blender-lod2');
    for (const pose of ['idle', 'move', 'combat']) {
        await page.selectOption('#animation', pose);
        await page.locator('#phase').fill('0.5');
    }
    await page.locator('#play').click();
    await expect(page.locator('#play')).toHaveText('Pause');
    await page.locator('#play').click();
    const stats = await page.evaluate(async () => {
        const review = window as unknown as {
            benchmarkInfantry: (
                key: string,
                count: number,
            ) => Promise<{ calls: number; triangles: number }>;
        };
        return review.benchmarkInfantry('infantry-blender-lod2', 4);
    });
    expect(stats.calls).toBe(1);
    expect(stats.triangles).toBeGreaterThan(0);
    await page.selectOption('#model', 'medium_armor');
    await expect(page.locator('#infantry-source')).toBeDisabled();
    await expect(page.locator('#palette')).toBeEnabled();
    await expect(page.locator('#stats')).toContainText('medium_armor');
    expect(errors).toEqual([]);
});
