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
  await coal.locator('#reserve-coal').fill('12');
  await coal.getByRole('button', { name: 'Set reserve' }).click();
  await expect(coal.locator('#reserve-coal')).toHaveValue('12');

  await page.locator('#nav [data-value=resources]').click();
  await page.locator('#screen-nav [data-value=industry]').click();
  await expect(right).toContainText('Industrial capacity · work/day');
  await expect(right).toContainText('Civilian economy');
  await expect(right).toContainText('Construction and investment');

  await page.locator('#nav [data-value=production]').click();
  await expect(right).not.toContainText('IC allocation');
  const lines = right.locator('[data-line-id]');
  const initial = await lines.count();
  await right.locator('#industry-line-model').selectOption('rifle_1936');
  await right.locator('#industry-line-capacity').fill('0.1');
  await right.locator('#industry-line-target').fill('10');
  await right.getByRole('button', { name: 'Queue production line' }).click();
  await expect(lines).toHaveCount(initial + 1);
  const added = lines.last();
  const id = await added.getAttribute('data-line-id');
  await added.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(added).toContainText('Paused');
  await added.getByRole('button', { name: 'Lock', exact: true }).click();
  await expect(added.getByRole('button', { name: 'Unlock', exact: true })).toBeVisible();
  await added.locator('#line-switch-' + id).selectOption('support_1936');
  await added.getByRole('button', { name: 'Switch model', exact: true }).click();
  await expect(added).toContainText('Retool');
  await expect(added.locator('#line-switch-' + id)).toHaveValue('support_1936');

  await page.locator('#nav [data-value=army]').click();
  await page.locator('#screen-nav [data-value=logistics]').click();
  await expect(right).toContainText('Equipment inventory · items');
  await page.locator('#nav [data-value=army]').click();
  await right.locator('[data-action=locateUnit]').first().click();
  await expect(right).toContainText('Equipment readiness');

  await page.locator('#nav [data-value=technology]').click();
  await page.locator('#screen-nav [data-value=researchPolicy]').click();
  await expect(right).toContainText('Science and industrial R&D');
  await expect(right).toContainText('Organizations');
  await right.locator('#research-public-funding').fill('0.75');
  await right.getByRole('button', { name: 'Apply funding' }).click();
  await expect(right.locator('#research-public-funding')).toHaveValue('0.75');
  await right.locator('[data-action=researchSystemScience][data-value=physics]').click();
  await page.locator('#screen-nav [data-value=researchProjects]').click();
  await expect(right.locator('[data-research-id]').filter({ hasText: 'physics' })).toHaveCount(1);
  await page.locator('#screen-nav [data-value=researchDesigns]').click();
  await right.locator('#research-design-model').selectOption('rifle_1936');
  await right.getByRole('button', { name: 'Commission design' }).click();
  await page.locator('#screen-nav [data-value=researchProjects]').click();
  await expect(
    right.locator('[data-research-id]').filter({ hasText: 'industrial' }).first(),
  ).toBeVisible();

  await page.locator('[data-action=save]').click();
  await expect(page.locator('#toast')).toContainText('Campaign saved');
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('[data-action=menu]').click();
  await page.locator('[data-action=continue]').click();
  await expect(page.locator('#nav')).toBeVisible({ timeout: 30000 });
  await page.locator('#nav [data-value=production]').click();
  await expect(right.locator('[data-line-id="' + id + '"]')).toContainText('Paused');
  await page.locator('#nav [data-value=resources]').click();
  await right.locator('[data-material=coal] summary').click();
  await expect(right.locator('#reserve-coal')).toHaveValue('12');
  await page.locator('#nav [data-value=technology]').click();
  await page.locator('#screen-nav [data-value=researchPolicy]').click();
  await expect(right.locator('#research-public-funding')).toHaveValue('0.75');
  expect(errors).toEqual([]);
});
