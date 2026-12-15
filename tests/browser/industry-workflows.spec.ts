import { test, expect } from '@playwright/test';

test('industry line filters, forecasts, civilian commitments and embargo actions', async ({
    page,
}) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/');
    await page.locator('[data-action=start]').click();
    const panel = page.locator('#right');
    await expect(page.locator('#nav')).toBeVisible({ timeout: 30000 });
    await page.locator('#nav [data-value=resources]').click();
    await expect(panel.getByRole('region', { name: 'Economic alerts' })).toBeVisible();

    await page.locator('#nav [data-value=production]').click();
    const lines = panel.locator('[data-line-id]');
    expect(await lines.count()).toBeGreaterThan(0);
    await expect(panel.locator('.panel-body > :first-child')).toHaveClass('production-jump');
    const originalCard = await lines.first().elementHandle();
    const groups = panel.locator('.strategic-sector-group');
    const empty = await groups.evaluateAll((elements) =>
        elements.map((element) => element.classList.contains('empty-sector')),
    );
    expect(empty).toEqual([...empty].sort((a, b) => Number(a) - Number(b)));
    await panel.locator('#industry-line-filter').selectOption('armament');
    await expect(panel.locator('.strategic-sector-group').filter({ visible: true })).toHaveCount(1);
    await expect(
        panel.locator('.strategic-sector-group').filter({ visible: true }),
    ).toHaveAttribute('data-sector', 'armament');
    const visible = lines.filter({ visible: true });
    expect(await visible.count()).toBeGreaterThan(0);
    for (const card of await visible.all())
        await expect(card).toHaveAttribute('data-sector', 'armament');
    const forecastId = await visible.first().getAttribute('data-line-id');
    await visible.first().locator('.industry-forecast summary').click();
    await expect(visible.first().locator('.industry-forecast')).toContainText(
        'Forecast output at last rate',
    );
    await expect(visible.first().locator('.industry-forecast')).toContainText('Requested capacity');
    await panel.locator('#industry-line-filter').selectOption('');
    await expect(lines.first()).toHaveAttribute('data-output', '');
    await panel.locator('#industry-line-sort').selectOption('output');
    for (const group of await groups.all()) {
        const ids = await group
            .locator('[data-line-id]')
            .evaluateAll((cards) => cards.map((card) => Number(card.getAttribute('data-line-id'))));
        expect(ids).toEqual([...ids].sort((a, b) => a - b));
    }
    await panel.locator('#industry-line-sort').selectOption('model');
    expect(await originalCard?.evaluate((card) => card.isConnected)).toBe(true);
    for (const group of await panel.locator('.strategic-sector-group').all()) {
        const models = await group
            .locator('[data-line-id] .strategic-line-identity b')
            .allTextContents();
        expect(models).toEqual([...models].sort((a, b) => a.localeCompare(b)));
    }

    await panel.locator('#industry-line-filter').selectOption('armament');
    const first = lines.filter({ visible: true }).first();
    const id = await first.getAttribute('data-line-id');
    await first.locator('details.production-line-settings > summary').click();
    const capacity = panel.locator('#line-capacity-' + id);
    const range = first.locator('[data-allocation-input]');
    const draft = await range.evaluate((element: HTMLInputElement) => {
        element.value = element.value === '0' ? element.max : '0';
        element.dispatchEvent(new Event('input', { bubbles: true }));
        return element.value;
    });
    await expect(capacity).toHaveValue(draft);
    await panel.locator('details.production-policy > summary').click();
    const cancel = first.getByRole('button', { name: 'Cancel line' });
    await cancel.focus();
    page.once('dialog', (dialog) => dialog.dismiss());
    await cancel.press('Space');
    await expect(panel.locator('[data-line-id="' + id + '"]')).toBeVisible();
    await expect(page.locator('#toast')).toContainText('No change');

    await page.locator('#nav [data-value=resources]').click();
    await page.locator('#screen-nav [data-value=industry]').click();
    await expect(panel).toContainText('Civilian commitments');
    await expect(panel.locator('#civilian-priority-supply')).toHaveCount(0);
    await panel
        .locator('details')
        .filter({ has: page.locator('#industry-project-kind') })
        .locator('summary')
        .click();
    await panel.locator('#industry-project-kind').selectOption('retool');
    await panel.locator('#industry-project-sector').selectOption('civilian');
    await panel.locator('#industry-project-origin').selectOption('civilian');
    await expect(panel.getByRole('button', { name: 'Queue investment' })).toBeDisabled();
    await panel.locator('#industry-project-kind').selectOption('expand');
    await panel.locator('#industry-project-sector').selectOption('civilian');
    await panel.locator('#industry-project-amount').fill('1');
    await panel.getByRole('button', { name: 'Queue investment' }).click();
    await expect(panel.locator('[data-project-id]').last()).toContainText('Completion forecast');

    await page.locator('#nav [data-value=diplomacy]').click();
    const impose = panel.getByRole('button', { name: 'Impose embargo' });
    page.once('dialog', (dialog) => dialog.accept());
    await impose.click();
    await expect(panel).toContainText('Your embargo is active.');
    await expect(panel.getByRole('button', { name: 'Create trade' })).toBeDisabled();
    await panel.getByRole('button', { name: 'Lift embargo' }).click();
    await expect(panel).not.toContainText('Your embargo is active.');

    await page.locator('#nav [data-value=technology]').click();
    await expect(panel).toContainText('National research');
    await panel.locator('[data-action=researchSystemInvestment][data-value=limited]').click();
    await expect(
        panel.locator('[data-action=researchSystemInvestment][data-value=limited]'),
    ).toBeDisabled();
    await panel.locator('.tech-node[data-value="industry:3"]').click();
    await panel.locator('[data-action=researchSystemGoal]').click();
    await expect(panel.locator('[data-research-id="industry:3"]')).toBeVisible();
    await page.setViewportSize({ width: 580, height: 800 });
    await page.locator('#nav [data-value=production]').click();
    await expect(panel.locator('#industry-line-filter')).toBeVisible();
    await expect(panel.locator('#industry-line-filter')).toHaveValue('armament');
    await expect(panel.locator('#industry-line-sort')).toHaveValue('model');
    await expect(
        panel.locator('[data-line-id="' + forecastId + '"] .industry-forecast'),
    ).toHaveAttribute('open', '');
    await expect(
        panel.locator('[data-line-id="' + id + '"] .production-line-settings'),
    ).toHaveAttribute('open', '');
    await expect(panel.locator('details.production-policy')).toHaveAttribute('open', '');
    await expect(capacity).toHaveValue(draft);
    await expect(panel.locator('[data-allocation-input="line-capacity-' + id + '"]')).toHaveValue(
        draft,
    );
    await panel.locator('.production-jump').click();
    await expect(
        lines
            .filter({ visible: true })
            .first()
            .locator('button:not(:disabled), input:not(:disabled)')
            .first(),
    ).toBeFocused();
    const sizes = await panel.evaluate((element) => ({
        width: element.clientWidth,
        scroll: element.scrollWidth,
    }));
    expect(sizes.scroll).toBeLessThanOrEqual(sizes.width + 2);
    expect(errors).toEqual([]);
});
