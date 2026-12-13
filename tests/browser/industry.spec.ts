import { test, expect } from '@playwright/test';

test('industry accounts, production lines, science and contract controls persist', async ({
    page,
}) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/');
    await page.locator('[data-action=start]').click();
    const right = page.locator('#right');
    await expect(page.locator('#nav')).toBeVisible({ timeout: 30000 });

    await page.locator('#nav [data-value=resources]').click();
    await expect(right).toContainText('Material and energy ledger');
    await expect(right.locator('[data-material]')).toHaveCount(11);
    await expect(right.locator('[data-material=energy]')).toContainText('Daily flow only');
    const coal = right.locator('[data-material=coal]');
    await coal.locator('summary').click();
    await right.locator('details.resource-policy > summary').click();
    await right.locator('[data-action=industryReservePolicy][data-value=strategic]').click();
    await expect(
        right.locator('[data-action=industryReservePolicy][data-value=strategic]'),
    ).toBeDisabled();
    await expect(coal).toContainText('No daily industrial settlement yet');

    await page.locator('#nav [data-value=resources]').click();
    await page.locator('#screen-nav [data-value=industry]').click();
    await expect(right).toContainText('Industrial capacity · work/day');
    await expect(right).toContainText('Civilian economy');
    await expect(right).toContainText('Construction and investment');

    await page.locator('#nav [data-value=production]').click();
    await expect(right).not.toContainText('IC allocation');
    const lines = right.locator('[data-line-id]');
    const initial = await lines.count();
    await right.locator('details.production-policy > summary').click();
    await right.locator('#industry-line-model').selectOption('rifle_1936');
    await right.locator('#industry-line-capacity').fill('0.1');
    await right.locator('#industry-line-goal').selectOption('fixed-order');
    await right.locator('#industry-line-target').fill('10');
    await right.getByRole('button', { name: 'Queue production line' }).click();
    await expect(lines).toHaveCount(initial + 1);
    const added = right.locator('[data-line-id]').filter({ hasText: 'Infantry equipment' }).last();
    const id = await added.getAttribute('data-line-id');
    await added.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(added).toContainText('Paused');
    await expect(added.getByRole('button', { name: 'Unlock', exact: true })).toBeVisible();
    await added.locator('details.production-line-settings > summary').click();
    await added.locator('#line-switch-' + id).selectOption('support_1936');
    await added.getByRole('button', { name: 'Switch model', exact: true }).click();
    await expect(added).toContainText('Retool');
    await expect(added.locator('#line-switch-' + id)).toHaveValue('support_1936');

    await page.locator('#nav [data-value=army]').click();
    await page.locator('#screen-nav [data-value=logistics]').click();
    await expect(right).toContainText('Equipment inventory · items');
    await page.locator('#nav [data-value=army]').click();
    await right.locator('[data-action=inspectFormation]').first().click();
    await expect(right).toContainText('Equipment readiness');

    await page.locator('#nav [data-value=researchPolicy]').click();
    await page.locator('#screen-nav [data-value=researchPolicy]').click();
    await expect(right).toContainText('Science and industrial R&D');
    await expect(right).toContainText('National research strategy');
    await right.locator('details.research-policy > summary').click();
    await right.locator('#research-public-share').fill('75');
    await right.getByRole('button', { name: 'Apply strategy' }).click();
    await expect(right.locator('#research-public-share')).toHaveValue('75');
    await right.getByText('Research domain priorities', { exact: true }).click();
    await right.locator('[data-action=researchSystemPriority][data-value=science]').click();
    await page.locator('#screen-nav [data-value=technology]').click();
    await right.locator('.tech-node[data-value=industry]').click();
    await right.locator('[data-action=researchSystemGoal][data-value=industry]').click();
    await page.locator('#screen-nav [data-value=researchProjects]').click();
    await expect(
        right.locator('[data-research-id]').filter({ hasText: /Industrial efficiency/i }),
    ).toHaveCount(1);
    await page.locator('#screen-nav [data-value=researchDesigns]').click();
    await right.locator('#research-design-model').selectOption('rifle_1936');
    await right.getByRole('button', { name: 'Commission design' }).click();
    await page.locator('#screen-nav [data-value=researchProjects]').click();
    await expect(
        right
            .locator('[data-research-id]')
            .filter({ hasText: /Infantry equipment/i })
            .first(),
    ).toBeVisible();

    await page.locator('[data-action=pauseMenu]').click();
    await page.locator('dialog [data-action=save]').click();
    await expect(page.locator('#menuFeedback')).toContainText(/saved/i);
    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    await page.locator('[data-action=pauseMenu]').click();
    await page.locator('dialog [data-action=confirmMenu]').click();
    await page.locator('dialog [data-action=leaveCampaign]').click();
    await page.locator('[data-action=continue]').click();
    await expect(page.locator('#nav')).toBeVisible({ timeout: 30000 });
    await page.locator('#nav [data-value=production]').click();
    await expect(right.locator('[data-line-id="' + id + '"]')).toContainText('Paused');
    await page.locator('#nav [data-value=resources]').click();
    await right.locator('[data-material=coal] summary').click();
    await expect(
        right.locator('[data-action=industryReservePolicy][data-value=strategic]'),
    ).toBeDisabled();
    await page.locator('#nav [data-value=researchPolicy]').click();
    await page.locator('#screen-nav [data-value=researchPolicy]').click();
    await expect(right.locator('#research-public-share')).toHaveValue('75');
    expect(errors).toEqual([]);
});
