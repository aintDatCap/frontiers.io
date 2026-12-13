import { test, expect } from '@playwright/test';

test('industry line filters, forecasts, civilian priorities and embargo actions', async ({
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
    await panel.locator('#industry-line-filter').selectOption('armament');
    const visible = lines.filter({ visible: true });
    expect(await visible.count()).toBeGreaterThan(0);
    for (const card of await visible.all())
        await expect(card).toHaveAttribute('data-sector', 'armament');
    await visible.first().locator('.industry-forecast summary').click();
    await expect(visible.first().locator('.industry-forecast')).toContainText(
        'Forecast output at last rate',
    );
    await expect(visible.first().locator('.industry-forecast')).toContainText('Requested capacity');
    await panel.locator('#industry-line-filter').selectOption('');
    await panel.locator('#industry-line-sort').selectOption('priority');
    const priorities = await lines.evaluateAll((items) =>
        items.map((item) => Number((item as HTMLElement).dataset.priority)),
    );
    expect(priorities.every(Number.isFinite)).toBe(true);
    for (const group of await panel.locator('.strategic-sector-group').all()) {
        const p = await group
            .locator('[data-line-id]')
            .evaluateAll((items) =>
                items.map((item) => Number((item as HTMLElement).dataset.priority)),
            );
        expect(p).toEqual([...p].sort((a, b) => b - a));
    }

    const first = lines.first();
    const id = await first.getAttribute('data-line-id');
    await first.locator('details.production-line-settings > summary').click();
    const cancel = first.getByRole('button', { name: 'Cancel line' });
    await cancel.focus();
    page.once('dialog', (dialog) => dialog.dismiss());
    await cancel.press('Space');
    await expect(panel.locator('[data-line-id="' + id + '"]')).toBeVisible();
    await expect(page.locator('#toast')).toContainText('No change');

    await page.locator('#nav [data-value=resources]').click();
    await page.locator('#screen-nav [data-value=industry]').click();
    await panel.locator('details.civilian-priority-advanced > summary').click();
    await panel.locator('#civilian-priority-supply').fill('0.4');
    await panel.locator('#civilian-priority-investment').fill('0.6');
    await panel.locator('#civilian-priority-training').fill('0.8');
    await panel.getByRole('button', { name: 'Apply civilian priorities' }).click();
    await expect(panel.locator('#civilian-priority-supply')).toHaveValue('0.4');
    await expect(panel.locator('#civilian-priority-investment')).toHaveValue('0.6');
    await expect(panel.locator('#civilian-priority-training')).toHaveValue('0.8');
    await panel.getByRole('button', { name: 'Balanced', exact: true }).click();
    await expect(panel.locator('#civilian-priority-training')).toHaveValue('1');
    await panel
        .locator('details')
        .filter({ has: page.locator('#industry-project-kind') })
        .locator('summary')
        .click();
    await panel.locator('#industry-project-kind').selectOption('expand');
    await panel.locator('#industry-project-sector').selectOption('civilian');
    await panel.locator('#industry-project-amount').fill('0.1');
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

    await page.locator('#nav [data-value=researchPolicy]').click();
    await page.locator('#screen-nav [data-value=researchPolicy]').click();
    await expect(panel).toContainText('National research strategy');
    await panel.locator('details.research-policy > summary').click();
    await panel.locator('#research-public-share').fill('100');
    await expect(panel.locator('#research-private-share-preview')).toHaveText('0% private');
    await panel.getByRole('button', { name: 'Apply strategy' }).click();
    await expect(panel.locator('#research-public-share')).toHaveValue('100');
    await expect(panel.locator('#research-private-share-preview')).toHaveText('0% private');
    await page.locator('#screen-nav [data-value=technology]').click();
    await panel.locator('.tech-node[data-value=industry]').click();
    await panel.locator('[data-action=researchSystemGoal]').click();
    await page.locator('#screen-nav [data-value=researchProjects]').click();
    await expect(panel.locator('[data-research-id]').first()).toBeVisible();
    await page.setViewportSize({ width: 580, height: 800 });
    await page.locator('#nav [data-value=production]').click();
    await expect(panel.locator('#industry-line-filter')).toBeVisible();
    const sizes = await panel.evaluate((element) => ({
        width: element.clientWidth,
        scroll: element.scrollWidth,
    }));
    expect(sizes.scroll).toBeLessThanOrEqual(sizes.width + 2);
    expect(errors).toEqual([]);
});
