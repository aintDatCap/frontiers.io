import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

for (const [width, height] of [
    [1280, 720],
    [1920, 1080],
    [2560, 1080],
    [580, 800],
])
    test('Strategic Command layouts ' + width + 'x' + height, async ({ page }) => {
        test.setTimeout(240000);
        const errors: string[] = [];
        const broken: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('response', (r) => {
            if (r.url().includes('/assets/ui/') && !r.ok()) broken.push(r.url());
        });
        await page.goto('/');
        await page.locator('[data-action=start]').click();
        await expect(page.locator('#nav')).toBeVisible({ timeout: 30000 });
        const right = page.locator('#right');
        const folder = 'test-results/strategic-command/screenshots';
        await mkdir(folder, { recursive: true });
        const capture = async (name: string) => {
            await page.locator('img.ui-icon').evaluateAll(async (imgs) => {
                await Promise.all(
                    imgs.map((img) => (img as HTMLImageElement).decode().catch(() => {})),
                );
            });
            await page.screenshot({ path: folder + '/' + name + '.png', animations: 'disabled' });
            expect(await page.locator('.ui-missing').count()).toBe(0);
            const bad = await page
                .locator('img.ui-icon')
                .evaluateAll((imgs) =>
                    imgs
                        .filter((img) => !(img as HTMLImageElement).naturalWidth)
                        .map((img) => (img as HTMLImageElement).src),
                );
            expect(bad).toEqual([]);
        };
        {
            await page.setViewportSize({ width, height });
            for (const [primary, secondary] of [
                ['overview', ''],
                ['resources', ''],
                ['resources', 'industry'],
                ['resources', 'construction'],
                ['production', ''],
                ['production', 'needs'],
                ['army', 'recruitment'],
                ['researchPolicy', ''],
                ['researchPolicy', 'technology'],
                ['researchPolicy', 'researchProjects'],
                ['researchPolicy', 'researchDesigns'],
                ['politics', ''],
                ['politics', 'government'],
                ['politics', 'decisions'],
                ['diplomacy', ''],
                ['diplomacy', 'intelligence'],
                ['army', ''],
                ['army', 'theaters'],
                ['army', 'logistics'],
                ['army', 'plans'],
                ['army', 'ledger'],
                ['overview', 'chronicle'],
            ]) {
                await page.locator('#nav [data-value=' + primary + ']').click();
                if (secondary)
                    await page
                        .locator(
                            (secondary === 'chronicle' ? '.map-tools' : '#screen-nav') +
                                ' [data-value=' +
                                secondary +
                                ']',
                        )
                        .click();
                await capture(width + 'x' + height + '-' + (secondary || primary));
                const overflow = await right.evaluate((e) => e.scrollWidth - e.clientWidth);
                expect(overflow, secondary || primary).toBeLessThanOrEqual(3);
                const bounds = await page.evaluate(() => {
                    const game = document.querySelector('.game')!.getBoundingClientRect();
                    const workspace = document.querySelector('.workspace')!.getBoundingClientRect();
                    const menu = document.querySelector('.menu-trigger')!.getBoundingClientRect();
                    return {
                        game: game.right,
                        workspace: workspace.right,
                        menu: menu.right,
                        width: innerWidth,
                    };
                });
                expect(
                    Math.max(bounds.game, bounds.workspace, bounds.menu),
                    secondary || primary,
                ).toBeLessThanOrEqual(bounds.width + 1);
            }
            await page.locator('#nav [data-value=diplomacy]').click();
            await right.locator('[data-action=pickCountry]').first().click();
            await expect(right.locator('#countryQuery')).toBeFocused();
            await right.locator('#countryQuery').fill('France');
            await expect(
                right.locator('[data-action=chooseCountry][data-value=FRA]'),
            ).toBeVisible();
            await capture(width + 'x' + height + '-country-picker');
            await right.locator('[data-action=chooseCountry][data-value=FRA]').click();
            await expect(right).toContainText('France');
            await page.locator('[data-action=pauseMenu]').click();
            await capture(width + 'x' + height + '-pause');
            await page.locator('dialog[open] [data-action=credits]').click();
            await capture(width + 'x' + height + '-credits');
            await page.keyboard.press('Escape');
            await page.locator('dialog[open] [data-action=settings]').click();
            await capture(width + 'x' + height + '-settings');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
        }
        await page.setViewportSize({ width, height });
        await page.locator('#nav [data-value=production]').click();
        await page.locator('#screen-nav [data-value=needs]').click();
        if (
            !(await right
                .locator('details.needs-policy')
                .evaluate((e) => (e as HTMLDetailsElement).open))
        )
            await right.locator('details.needs-policy > summary').click();
        await right.locator('[data-action=industryPreviewPlan]').click();
        await expect(right).toContainText('Proposed orders');
        await capture(width + 'x' + height + '-assisted-preview');
        if (width === 580) {
            await page.locator('[data-action=pauseMenu]').click();
            await page.locator('dialog[open] [data-action=settings]').click();
            await page.locator('[data-input=uiTextSize]').selectOption('18');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await capture('580x800-large-text');
            expect(
                await right.evaluate((e) => e.getBoundingClientRect().right),
            ).toBeLessThanOrEqual(width);
            expect(await right.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(
                3,
            );
        }
        expect(errors).toEqual([]);
        expect(broken).toEqual([]);
    });
