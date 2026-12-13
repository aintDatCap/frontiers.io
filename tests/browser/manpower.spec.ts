import { test, expect } from '@playwright/test';

test('manpower HUD, ledger, reserve production and refunds', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await page.locator('[data-action=start]').click();
    const mp = page.locator('#stocks button.stock[data-value=ledger]');
    await expect(mp).toBeVisible({ timeout: 30000 });
    await expect(mp.locator('b')).toHaveText(/^\d+(?:\.\d+)?[kMB]$/);
    await expect(mp).toHaveAttribute('title', /Available: [\d,]+/);
    const original = await mp.getAttribute('aria-label');
    await mp.click();
    await expect(page.locator('#right')).toContainText('Military personnel');
    await page.locator('[data-input=casualtyView]').selectOption('battle');
    await expect(page.locator('#right')).toContainText('No attributed battles yet');
    await page.locator('#nav [data-value=needs]').click();
    await page.locator('#screen-nav [data-value=recruitment]').click();
    await expect(page.locator('[data-action=build][data-value=infantry]')).toContainText('9k MP');
    const reserve = page.locator('[data-action=buildReserve][data-value=infantry]');
    await expect(reserve).toContainText('5.4k MP');
    await reserve.click();
    await expect(page.locator('#right .queue')).toContainText('Infantry division (reserve)');
    await expect(mp).not.toHaveAttribute('aria-label', original!);
    await page.locator('[data-action=cancelProduction]').click();
    await expect(mp).toHaveAttribute('aria-label', original!);
    expect(errors).toEqual([]);
});
