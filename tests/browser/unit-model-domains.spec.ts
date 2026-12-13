import { test, expect } from '@playwright/test';
test('selected land, HQ, aircraft and naval miniatures in a real campaign', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error' && /shader|webgl/i.test(m.text())) errors.push(m.text());
    });
    await page.goto('/');
    await page.locator('[data-action=start]').click();
    const canvas = page.locator('.tactical-canvas');
    await expect(canvas).toHaveAttribute('data-unit-model-lod', '0');
    const box = (await page.locator('#map').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -1400);
    await expect(canvas).toHaveAttribute('data-unit-model-lod', '2', { timeout: 20000 });
    for (const [kind, key] of [
        ['land', 'infantry'],
        ['hq', 'hq'],
        ['air', 'fighter'],
    ]) {
        await page
            .locator('#left .unit-row')
            .filter({ has: page.locator('.unit-icon.' + kind) })
            .first()
            .click();
        await expect(canvas).toHaveAttribute(
            'data-unit-model-selected',
            new RegExp('^' + key + '-lod2$'),
            { timeout: 20000 },
        );
        await page.screenshot({ path: test.info().outputPath(kind + '-selected.png') });
        const hit = JSON.parse((await canvas.getAttribute('data-unit-model-selected-hit'))!);
        const b = (await canvas.boundingBox())!;
        await page.mouse.click(b.x + hit.x, b.y + hit.y);
        await expect(page.locator('#left .unit-row.active .unit-icon')).toHaveClass(
            new RegExp(kind),
        );
    }
    await page.locator('[data-action=tab][data-value=army]').first().click();
    const fleet = page.getByRole('button', { name: 'Locate 1st Fleet' }).first();
    await expect(fleet).toBeVisible();
    await fleet
        .locator(
            "xpath=ancestor::div[contains(concat(' ',normalize-space(@class),' '),' force-row ')]",
        )
        .locator('[data-action=inspectFormation]')
        .click();
    await fleet.click();
    await expect(canvas).toHaveAttribute(
        'data-unit-model-selected',
        /^(destroyer|light_cruiser)-lod2$/,
        { timeout: 20000 },
    );
    await page.screenshot({ path: test.info().outputPath('naval-selected.png') });
    const domains = JSON.parse((await canvas.getAttribute('data-unit-model-domains'))!);
    expect(domains.naval).toBeGreaterThan(0);
    await page.locator('#nav [data-value=army]').click();
    await page.locator('#nav [data-value=overview]').click();
    await page.locator('[data-action=pauseMenu]').click();
    await page.locator('dialog [data-action=settings]').click();
    const fog = page.getByRole('checkbox', { name: 'Map fog of war' });
    await expect(fog).toBeChecked();
    await fog.uncheck();
    await expect(fog).not.toBeChecked();
    await fog.check();
    await expect(fog).toBeChecked();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.locator('[data-action=mode][data-value=terrain]').click();
    await expect(page.locator('#map-label')).toHaveText('TERRAIN MAP');
    expect(errors).toEqual([]);
});
