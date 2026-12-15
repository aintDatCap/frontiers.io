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
    await expect(
        frame.getByRole('heading', { name: 'Production lines', exact: true }),
    ).toBeVisible();
    const card = frame.locator('[data-line-id]').first();
    await expect(card).toBeVisible();
    await expect(frame.locator('.panel-body > :first-child')).toHaveClass('production-jump');
    const cardId = await card.getAttribute('data-line-id');
    const sector = (await card.getAttribute('data-sector')) ?? '';
    const originalCard = await card.elementHandle();
    await frame.locator('#industry-line-filter').selectOption(sector);
    await frame.locator('#industry-line-sort').selectOption('output');
    expect(await originalCard?.evaluate((element) => element.isConnected)).toBe(true);
    const chosen = frame.locator('[data-line-id="' + cardId + '"]');
    await chosen.locator('.industry-forecast summary').click();
    await chosen.locator('.production-line-settings summary').click();
    const original = Number(await chosen.locator('.strategic-line-capacity b').textContent());
    await chosen.getByRole('button', { name: '+1', exact: true }).click();
    await expect(chosen.locator('.strategic-line-capacity b')).toHaveText(String(original + 1));
    await expect(frame.locator('#industry-line-filter')).toHaveValue(sector);
    await expect(frame.locator('#industry-line-sort')).toHaveValue('output');
    await expect(chosen.locator('.industry-forecast')).toHaveAttribute('open', '');
    await expect(chosen.locator('.production-line-settings')).toHaveAttribute('open', '');
    await chosen.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(chosen).toContainText('Paused');
    await chosen.getByRole('button', { name: 'Delegate', exact: true }).click();
    await expect(chosen.getByRole('button', { name: 'Lock', exact: true })).toBeVisible();
    await page.getByLabel('Fixture').selectOption('shortage');
    await expect(frame.locator('[data-line-id]').first()).toContainText(
        /shortage|unavailable|no output/i,
    );
    await page.getByRole('combobox', { name: 'Specimen' }).selectOption('technology');
    await expect(frame.locator('[data-research-id="armor:3"]')).toBeVisible();
    await frame
        .locator('[data-research-id="armor:3"]')
        .getByRole('button', { name: 'Pause', exact: true })
        .click();
    await expect(frame.locator('[data-research-id="armor:3"]')).toContainText('Paused');
    await frame
        .locator('[data-research-id="armor:3"]')
        .getByRole('button', { name: 'Cancel goal' })
        .click();
    await expect(frame.locator('[data-research-id="armor:3"]')).toHaveCount(0);
    await page.getByLabel('Fixture').selectOption('pending');
    await expect(frame.getByText('Program slots', { exact: true })).toBeVisible();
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
    await expect(frame.locator('.panel-body > :first-child')).toHaveClass(/economy-alerts/);
    expect(errors).toEqual([]);
});
