import { test, expect } from '@playwright/test';

test('Blender cavalry is opt-in, supports A/B, LODs, animation playback and pause', async ({
    page,
}) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error' && /shader|WebGLProgram/i.test(m.text())) errors.push(m.text());
    });
    await page.goto('/model-studio.html?review');
    await expect(page.locator('#status')).toContainText('Loaded');
    await page.selectOption('#model', 'cavalry');
    await expect(page.locator('#stats')).toContainText('cavalry-lod2');
    await expect(page.locator('#infantry-source')).toHaveValue('procedural');
    await expect(page.locator('#stats')).not.toContainText('blender');
    await page.selectOption('#infantry-source', 'ab');
    await expect(page.locator('#status')).toContainText('2 exported models');
    await expect(page.locator('#stats')).toContainText('cavalry-blender-lod2');
    await expect(page.locator('#stats')).toContainText('cavalry-lod2');
    await page.selectOption('#lod', '1');
    await expect(page.locator('#stats')).toContainText('cavalry-blender-lod1');
    await page.selectOption('#infantry-source', 'blender');
    await expect(page.locator('#status')).toContainText('1 exported model');
    await page.locator('#compare').click();
    await expect(page.locator('#stats')).toContainText('cavalry-blender-lod2');
    for (const pose of ['idle', 'move', 'combat']) {
        await page.selectOption('#animation', pose);
        await page.locator('#phase').fill('0.25');
    }
    await page.selectOption('#animation', 'move');
    await page.locator('#play').click();
    await expect(page.locator('#play')).toHaveText('Pause');
    const before = await page.locator('#phase').inputValue();
    await expect.poll(() => page.locator('#phase').inputValue()).not.toBe(before);
    // Run across multiple gait periods and switch while animation is playing.
    await page.waitForTimeout(1800);
    await page.selectOption('#animation', 'combat');
    await page.waitForTimeout(120);
    await page.selectOption('#lod', '2');
    await expect(page.locator('#stats')).toContainText('cavalry-blender-lod2');
    await page.selectOption('#animation', 'move');
    await page.waitForTimeout(120);
    await page.selectOption('#animation', 'idle');
    await page.locator('#play').click();
    const paused = await page.locator('#phase').inputValue();
    await page.waitForTimeout(180);
    expect(await page.locator('#phase').inputValue()).toBe(paused);
    await page.locator('#play').click();
    await expect.poll(() => page.locator('#phase').inputValue()).not.toBe(paused);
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
        const key = 'cavalry-blender-lod2';
        const idle = await review.captureMiniatureAnimation(key, 'idle', [0, 0.25, 1], 'side');
        const move = await review.captureMiniatureAnimation(key, 'move', [0, 0.25, 1], 'side');
        const combat = await review.captureMiniatureAnimation(key, 'combat', [0, 0.25, 1], 'side');
        return {
            moveVisible: move[0] !== move[1],
            combatVisible: combat[0] !== combat[1],
            poseDistinct: idle[0] !== combat[0],
            benchmark: await review.benchmarkInfantry(key, 4),
        };
    });
    expect(result.moveVisible).toBe(true);
    expect(result.combatVisible).toBe(true);
    expect(result.poseDistinct).toBe(true);
    expect(result.benchmark.calls).toBe(1);
    expect(result.benchmark.triangles).toBeGreaterThan(0);
    await page.selectOption('#model', 'medium_armor');
    await expect(page.locator('#infantry-source')).toBeDisabled();
    await expect(page.locator('#palette')).toBeEnabled();
    await page.selectOption('#model', 'cavalry');
    await expect(page.locator('#infantry-source')).toHaveValue('procedural');
    expect(errors).toEqual([]);
});

test('missing cavalry prototype manifest or GLB is isolated from original and other prototypes', async ({
    page,
}) => {
    await page.route('**/cavalry-blender-manifest.json', (r) => r.abort());
    await page.goto('/model-studio.html');
    await expect(page.locator('#status')).toContainText('Loaded');
    await page.selectOption('#model', 'cavalry');
    await expect(page.locator('#stats')).toContainText('cavalry-lod2');
    await page.selectOption('#infantry-source', 'blender');
    await expect(page.locator('#status')).toContainText('counter fallback');
    await page.selectOption('#model', 'light_armor');
    await expect(page.locator('#stats')).toContainText('light-tank-blender-lod2');
    await page.selectOption('#model', 'infantry');
    await expect(page.locator('#stats')).toContainText('infantry-blender-lod2');
    await page.unroute('**/cavalry-blender-manifest.json');
    await page.route('**/cavalry-blender-lod2.glb', (r) => r.abort());
    await page.reload();
    await expect(page.locator('#status')).toContainText('Loaded');
    await page.selectOption('#model', 'cavalry');
    await page.selectOption('#infantry-source', 'blender');
    await expect(page.locator('#status')).toContainText('counter fallback');
    await page.selectOption('#infantry-source', 'procedural');
    await expect(page.locator('#status')).toContainText('Loaded');
    await expect(page.locator('#stats')).toContainText('cavalry-lod2');
});
