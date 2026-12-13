import { test, expect } from '@playwright/test';

test('map-first command navigation, research graph, search and accessibility preferences', async ({
    page,
}) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await page.locator('[data-action=start]').click();
    const nav = page.locator('#nav');
    const panel = page.locator('#right');
    await expect(nav.locator('button')).toHaveCount(7, { timeout: 30000 });
    const map = page.locator('.tactical-canvas');
    await expect(map).toBeVisible();
    const zoom = await map.getAttribute('data-map-zoom');
    const offset = await map.getAttribute('data-map-offset-x');
    await nav.locator('[data-value=researchPolicy]').click();
    await panel.locator('#screen-nav [data-value=technology]').click();
    await expect(page.locator('.workspace')).toHaveClass(/management-open/);
    await expect(panel.locator('.tech-node').first()).toBeVisible();
    expect(await panel.locator('.tech-edges path').count()).toBeGreaterThan(0);
    await panel.locator('.tech-node[data-value=industry]').click();
    await expect(panel.locator('.tech-inspector')).toContainText('Set research goal');
    await panel.locator('.tech-inspector [data-action=researchSystemGoal]').click();
    await panel.locator('.tech-inspector [data-value=researchProjects]').click();
    await expect(panel.locator('[data-research-id]').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.workspace')).not.toHaveClass(/management-open/);
    await expect(map).toHaveAttribute('data-map-zoom', zoom!);
    await expect(map).toHaveAttribute('data-map-offset-x', offset!);
    await page.keyboard.press('Control+k');
    await expect(panel.locator('#provinceSearch')).toBeFocused();
    await panel.locator('#provinceSearch').fill('industry');
    await panel.locator('[data-action=searchTech][data-value=industry]').click();
    await expect(panel.locator('.tech-inspector')).toContainText('Project queued');
    await panel.locator('.tech-inspector [data-value=researchProjects]').click();
    await panel
        .locator('[data-research-id]')
        .filter({ hasText: 'Industrial efficiency' })
        .getByRole('button', { name: 'Pause', exact: true })
        .click();
    await panel.locator('#screen-nav [data-value=technology]').click();
    await expect(panel.locator('.tech-inspector')).toContainText('Paused');
    await panel.locator('#screen-nav [data-value=researchDesigns]').click();
    await expect(panel.locator('.compare-table')).toBeVisible();
    await panel.locator('#compare-base').selectOption('rifle_1936');
    await expect(panel.locator('.compare-table')).toContainText('Work / item');
    await nav.locator('[data-value=overview]').click();
    await page.locator('[data-action=pauseMenu]').click();
    await page.locator('dialog [data-action=settings]').click();
    await page.locator('dialog[open] [data-input=autoPauseWar]').check();
    await page.locator('dialog[open] [data-input=uiTextSize]').selectOption('16');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).toHaveCSS('--ui-text-size', '16px');
    await page.setViewportSize({ width: 580, height: 800 });
    await nav.locator('[data-value=resources]').click();
    await expect(panel.locator('[data-material=coal]')).toBeVisible();
    const sizes = await panel.evaluate((e) => ({ width: e.clientWidth, scroll: e.scrollWidth }));
    expect(sizes.scroll).toBeLessThanOrEqual(sizes.width + 2);
    expect(errors).toEqual([]);
});
