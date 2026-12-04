import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe('账号中心与界面设置', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('个人资料与安全设置页可用', async ({ page }) => {
    await page.goto('/profile');
    await expect(page.getByText('基础信息', { exact: true })).toBeVisible();
    await expect(page.getByText('第三方授权', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '上传头像' })).toBeVisible();

    await page.getByRole('button', { name: '安全设置' }).click();
    await expect(page).toHaveURL(/\/profile\/security$/);
    await expect(page.getByText('修改密码', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('双重验证（MFA）')).toBeVisible();
    await expect(page.getByRole('button', { name: '注销账号' })).toBeVisible();
  });

  test('深浅主题切换写入本地偏好', async ({ page }) => {
    await page.goto('/home');
    await page.getByRole('button', { name: '外观设置' }).click();
    const panel = page.locator('.MuiPopover-root');
    await expect(panel).toBeVisible();

    await panel.getByRole('button', { name: '深色' }).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('cube-dark-mode'))).toBe('1');

    await panel.getByRole('button', { name: '浅色' }).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('cube-dark-mode'))).toBe('0');
  });

  test('界面语言切换为英文并还原', async ({ page }) => {
    await page.goto('/home');
    await page.getByRole('button', { name: '外观设置' }).click();
    await page.locator('.MuiPopover-root').getByRole('button', { name: '简体中文' }).click();
    await page.getByRole('menuitem', { name: 'English' }).click();

    // 切换语言后整页刷新，菜单与元数据按新语言重新加载
    await expect(page.getByRole('button', { name: 'Appearance' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Dashboard').first()).toBeVisible();

    await page.getByRole('button', { name: 'Appearance' }).click();
    await page.locator('.MuiPopover-root').getByRole('button', { name: 'English' }).click();
    await page.getByRole('menuitem', { name: '简体中文' }).click();
    await expect(page.getByRole('button', { name: '外观设置' })).toBeVisible({ timeout: 15_000 });
  });
});
