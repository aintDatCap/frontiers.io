import { test, expect } from '@playwright/test';

test('Blender light tank is opt-in and compares both LODs and animations', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error' && /shader|WebGLProgram/i.test(m.text())) errors.push(m.text());
    });
    await page.goto('/model-studio.html?review');
    await expect(page.locator('#status')).toContainText('Loaded');
    await page.selectOption('#model', 'light_armor');
    await expect(page.locator('#stats')).toContainText('light_armor-lod2');
    await expect(page.locator('#infantry-source')).toHaveValue('procedural');
    await expect(page.locator('#stats')).not.toContainText('blender');
    await page.selectOption('#infantry-source', 'ab');
    await expect(page.locator('#status')).toContainText('2 exported models');
    await expect(page.locator('#stats')).toContainText('light-tank-blender-lod2');
    await expect(page.locator('#stats')).toContainText('light_armor-lod2');
    await expect(page.locator('#palette')).toBeDisabled();
    await page.selectOption('#lod', '1');
    await expect(page.locator('#stats')).toContainText('light-tank-blender-lod1');
    await page.selectOption('#infantry-source', 'blender');
    await expect(page.locator('#status')).toContainText('1 exported model');
    await page.locator('#compare').click();
    await expect(page.locator('#stats')).toContainText('light-tank-blender-lod2');
    for (const pose of ['idle', 'move', 'combat']) {
        await page.selectOption('#animation', pose);
        await page.locator('#phase').fill('0.18');
    }
    await page.locator('#play').click();
    await expect(page.locator('#play')).toHaveText('Pause');
    await page.locator('#play').click();
    const result = await page.evaluate(async () => {
        const review = window as unknown as {
            captureMiniatureAnimation: (
                key: string,
                pose: string,
                phases: number[],
                view: string,
            ) => Promise<string[]>;
            benchmarkInfantry: (
                key: string,
                count: number,
            ) => Promise<{ calls: number; triangles: number }>;
        };
        const key = 'light-tank-blender-lod2';
        const [idle, move, combat] = [
            await review.captureMiniatureAnimation(key, 'idle', [0, 0.18, 1], 'side'),
            await review.captureMiniatureAnimation(key, 'move', [0, 0.18, 1], 'side'),
            await review.captureMiniatureAnimation(key, 'combat', [0, 0.18, 1], 'side'),
        ];
        return {
            idleStable: idle[0] === idle[1] && idle[1] === idle[2],
            moveVisible: move[0] !== move[1],
            combatVisible: combat[0] !== combat[1],
            benchmark: await review.benchmarkInfantry(key, 4),
        };
    });
    expect(result.idleStable).toBe(true);
    expect(result.moveVisible).toBe(true);
    expect(result.combatVisible).toBe(true);
    expect(result.benchmark.calls).toBe(1);
    expect(result.benchmark.triangles).toBeGreaterThan(0);
    await page.selectOption('#model', 'medium_armor');
    await expect(page.locator('#infantry-source')).toBeDisabled();
    await expect(page.locator('#palette')).toBeEnabled();
    await expect(page.locator('#stats')).toContainText('medium_armor');
    await page.selectOption('#model', 'light_armor');
    await expect(page.locator('#infantry-source')).toHaveValue('procedural');
    expect(errors).toEqual([]);
});

test('missing Blender tank asset falls back without changing original availability', async ({
    page,
}) => {
    await page.route('**/light-tank-blender-lod2.glb', (r) => r.abort());
    await page.goto('/model-studio.html');
    await expect(page.locator('#status')).toContainText('Loaded');
    await page.selectOption('#model', 'light_armor');
    await expect(page.locator('#stats')).toContainText('light_armor-lod2');
    await page.selectOption('#infantry-source', 'blender');
    await expect(page.locator('#status')).toContainText('counter fallback');
    await expect(page.locator('#counter')).toBeVisible();
    await page.selectOption('#infantry-source', 'procedural');
    await expect(page.locator('#stats')).toContainText('light_armor-lod2');
    await expect(page.locator('#status')).toContainText('Loaded');
});

test('missing optional tank manifest leaves original and infantry available', async ({ page }) => {
    await page.route('**/light-tank-blender-manifest.json', (r) => r.abort());
    await page.goto('/model-studio.html');
    await expect(page.locator('#status')).toContainText('Loaded');
    await page.selectOption('#model', 'light_armor');
    await expect(page.locator('#stats')).toContainText('light_armor-lod2');
    await page.selectOption('#infantry-source', 'blender');
    await expect(page.locator('#status')).toContainText('counter fallback');
    await page.selectOption('#model', 'infantry');
    await expect(page.locator('#stats')).toContainText('infantry-blender-lod2');
});
