import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

test('campaign launch controls are reachable on desktop and narrow viewports', async ({ page }) => {
    const folder = 'test-results/game-interface';
    await mkdir(folder, { recursive: true });
    for (const [width, height] of [
        [1280, 720],
        [1440, 900],
        [1920, 1080],
        [580, 800],
    ]) {
        await page.setViewportSize({ width, height });
        await page.goto('/');
        const start = page.locator('[data-action=start]');
        await expect(start).toBeVisible();
        const rect = await page.locator('.menu-launch').boundingBox();
        expect(rect).not.toBeNull();
        expect(rect!.y).toBeGreaterThanOrEqual(0);
        expect(rect!.y + rect!.height).toBeLessThanOrEqual(height + 1);
        await page.screenshot({ path: folder + '/menu-' + width + '.png' });
    }
});

test('command interface preserves camera and exposes real settled resource flows', async ({
    page,
}) => {
    test.setTimeout(90000);
    const errors: string[] = [];
    const missing: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => {
        if (r.url().includes('/assets/ui/') && !r.ok()) missing.push(r.url());
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.locator('[data-action=start]').click();
    const nav = page.locator('#nav');
    await expect(nav.locator('button')).toHaveCount(7, { timeout: 30000 });
    const map = page.locator('.tactical-canvas');
    await expect(map).toBeVisible();
    const manpower = page.locator('[aria-label^="Manpower:"]');
    await manpower.hover();
    await expect(page.locator('#command-tooltip')).toContainText('Available:');
    await page.keyboard.press('Escape');
    await expect(page.locator('#command-tooltip')).toBeHidden();
    const initialZoom = await map.getAttribute('data-map-zoom');
    await page.locator('[data-action=zoom][data-value="1"]').click();
    // Wait for the eased camera animation to reach its target before sampling it.
    await expect
        .poll(async () =>
            Math.abs(Number(await map.getAttribute('data-map-zoom')) - Number(initialZoom) * 1.3),
        )
        .toBeLessThan(0.002);
    const before = await map.getAttribute('data-map-zoom');
    const beforeX = await map.getAttribute('data-map-offset-x');
    const beforeY = await map.getAttribute('data-map-offset-y');
    const bounds = await page.evaluate(() => {
        const panel = document.querySelector('#left')?.getBoundingClientRect();
        const tools = document.querySelector('.map-bottom')?.getBoundingClientRect();
        if (!panel || !tools) throw new Error('Missing map regions');
        return {
            panelBottom: panel.bottom,
            toolsTop: tools.top,
            panelRight: panel.right,
            toolsLeft: tools.left,
        };
    });
    expect(
        bounds.panelBottom <= bounds.toolsTop + 1 || bounds.panelRight <= bounds.toolsLeft + 1,
    ).toBe(true);
    await nav.locator('[data-value=resources]').click();
    const coal = page.locator('#right [data-material=coal]');
    await expect(coal).toBeVisible();
    await coal.locator('summary').click();
    await expect(coal).toContainText(/settlement|settled|pending/i);
    await page.locator('[data-action=step]').click();
    await expect(coal).toContainText('Actual settled net/day', { timeout: 30000 });
    await expect(coal).toContainText('Domestic extraction / production');
    await nav.locator('[data-value=production]').click();
    await expect(page.locator('#right [data-line-id]').first()).toBeVisible();
    await nav.locator('[data-value=technology]').click();
    await page.locator('#screen-nav [data-value=technology]').click();
    await page.locator('.tech-node[data-value="synthetic_fuel:1"]').click();
    await expect(page.locator('.tech-inspector')).toContainText('Prerequisites:');
    await expect(page.locator('.tech-edge.dependency-path')).not.toHaveCount(0);
    await page.locator('.tech-node[data-value="agriculture:1"]').click();
    await expect(page.locator('.tech-benefit')).toContainText('Reduces civilian goods demand');
    await nav.locator('[data-value=politics]').click();
    const balanced = page.locator('#right [data-action=leadershipPreset][data-value=Balanced]');
    await balanced.click();
    await expect(page.locator('#right')).toContainText('Current leadership allocation');
    await expect(page.locator('#right .line').filter({ hasText: 'research' }).last()).toContainText(
        '40%',
    );
    await expect(page.locator('#right #leadership-research')).toHaveCount(0);
    await nav.locator('[data-value=army]').click();
    await expect(page.locator('#right')).toContainText('Order of battle', { ignoreCase: true });
    await nav.locator('[data-value=overview]').click();
    await expect(map).toHaveAttribute('data-map-zoom', before!);
    await expect(map).toHaveAttribute('data-map-offset-x', beforeX!);
    await expect(map).toHaveAttribute('data-map-offset-y', beforeY!);
    expect(errors).toEqual([]);
    expect(missing).toEqual([]);
});

test('narrow command views jump to actionable production and formation controls', async ({
    page,
}) => {
    await page.setViewportSize({ width: 580, height: 800 });
    await page.goto('/');
    await page.locator('[data-action=start]').click();
    const nav = page.locator('#nav');
    await expect(nav.locator('button')).toHaveCount(7, { timeout: 30000 });
    await nav.locator('[data-value=production]').click();
    const firstLineControl = page.locator('#right [data-line-id] button:not(:disabled)').first();
    await expect(firstLineControl).toBeVisible();
    await firstLineControl.focus();
    await expect(firstLineControl).toBeFocused();
    await nav.locator('[data-value=army]').click();
    const row = page.locator('#right [data-action=inspectFormation]').first();
    const back = page.locator('[data-action=returnFormationList]');
    await expect(back).toHaveText('Return to formation list');
    await back.click();
    await expect(row).toBeFocused();
    await expect(row).toBeInViewport();
    await row.click();
    await expect(page.locator('#formation-inspector')).toBeFocused();
    await expect(page.locator('#formation-inspector h3').first()).toBeInViewport();
    await page.screenshot({ path: 'test-results/game-interface/narrow-formation.png' });
    await page.locator('[data-action=returnFormationList]').click();
    await expect(row).toBeFocused();
    await expect(row).toBeInViewport();
});
