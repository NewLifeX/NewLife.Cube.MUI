import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe('页签右键菜单', () => {
  test('右键目标页签关闭其他、固定首页保护与键盘打开', async ({ page }) => {
    await login(page);
    const tabs = page.getByTestId('page-tabs');

    await page.goto('/Admin/User');
    await expect(page.locator('.MuiTable-root').first()).toBeVisible({ timeout: 30_000 });
    await page.goto('/Admin/Role');
    await expect(tabs.getByRole('tab', { name: /角色/ })).toBeVisible({ timeout: 20_000 });

    await tabs.getByRole('tab', { name: /用户/ }).click({ button: 'right' });
    await expect(page.getByTestId('tab-menu-refresh')).toBeVisible();
    await expect(page.getByTestId('tab-menu-close')).toBeEnabled();
    await page.getByTestId('tab-menu-close-others').click();

    await expect(tabs.getByRole('tab')).toHaveCount(2);
    await expect(tabs.getByRole('tab', { name: /用户/ })).toBeVisible();
    await expect(tabs.getByRole('tab', { name: /角色/ })).toHaveCount(0);
    await expect(page).toHaveURL(/\/Admin\/User$/);

    // 固定首页可刷新、可关闭其他，但不能单独关闭
    await tabs.getByRole('tab', { name: '工作台' }).click({ button: 'right' });
    await expect(page.getByTestId('tab-menu-close')).toBeDisabled();
    await expect(page.getByTestId('tab-menu-refresh')).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('tab-menu-refresh')).toHaveCount(0);

    // 键盘 Shift+F10 打开同一菜单
    await tabs.getByRole('tab', { name: /用户/ }).focus();
    await page.keyboard.press('Shift+F10');
    await expect(page.getByTestId('tab-menu-close')).toBeVisible();
    await page.getByTestId('tab-menu-close').click();
    await expect(tabs.getByRole('tab')).toHaveCount(1);
    await expect(page).toHaveURL(/\/home$/);
  });
});
