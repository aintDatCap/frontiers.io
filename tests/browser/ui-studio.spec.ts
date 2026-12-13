import { expect, test } from '@playwright/test';

test('UI Studio renders shared artwork and interactive synthetic specimens', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/ui-studio.html');
    await expect(page.getByRole('heading', { name: 'UI Studio' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open actual game' })).toHaveAttribute(
        'href',
        './',
    );
    const atlas = page.locator('.studio-atlas-grid');
    expect(await atlas.locator('img').count()).toBeGreaterThan(50);
    await expect
        .poll(() =>
            atlas
                .locator('img')
                .evaluateAll((images) =>
                    images.every(
                        (image) =>
                            image instanceof HTMLImageElement &&
                            image.complete &&
                            image.naturalWidth > 0,
                    ),
                ),
        )
        .toBe(true);
    const frame = page.frameLocator('iframe');
    await expect(frame.getByRole('heading', { name: 'Production lines' })).toBeVisible();
    await frame.getByRole('button', { name: 'Increase assigned work' }).click();
    await expect(frame.locator('#capacity')).toHaveText('16.1');
    await frame.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(frame.locator('#line-status')).toHaveText('Paused');
    await frame.getByRole('button', { name: 'Lock', exact: true }).click();
    await expect(frame.getByRole('button', { name: 'Unlock', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
    );

    await page.getByLabel('Fixture').selectOption('shortage');
    await expect(frame.locator('#line-status')).toHaveText('Blocked — fuel shortage');
    await page.getByRole('combobox', { name: 'Specimen' }).selectOption('researchProjects');
    await expect(frame.locator('#research-status')).toHaveText('Blocked — materials');
    await frame.getByRole('button', { name: 'Cancel research project' }).click();
    await expect(frame.getByRole('dialog')).toBeVisible();
    await frame.getByRole('button', { name: 'Keep project' }).click();
    await expect(frame.getByRole('dialog')).not.toBeVisible();

    await page.getByLabel('Fixture').selectOption('pending');
    await expect(frame.locator('#research-status')).toHaveText('Awaiting settlement');
    await page.getByLabel('Fixture').selectOption('war');
    await page.getByRole('combobox', { name: 'Specimen' }).selectOption('army');
    await frame.getByRole('button', { name: '2nd Armoured Division' }).click();
    await expect(frame.locator('#formation-name')).toHaveText('2nd Armoured Division');
    await expect(frame.locator('#personnel')).toHaveText('3,200 / 3,600');

    await page.getByLabel('Viewport').selectOption('580x800');
    await page.getByLabel('Text size').selectOption('22');
    await expect(page.locator('iframe')).toHaveAttribute('width', '580');
    await expect(page.locator('iframe')).toHaveAttribute('height', '800');
    await expect(frame.locator('.panel-body')).toHaveCSS('font-size', '22px');
    await expect(frame.getByRole('heading', { name: 'Forces' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        1440,
    );
    await page.getByRole('combobox', { name: 'Specimen' }).selectOption('overview');
    await expect(frame.getByRole('heading', { name: 'HUD & command briefing' })).toBeVisible();
    await expect(frame.getByText('War — synthetic situation')).toBeVisible();
    expect(errors).toEqual([]);
});
