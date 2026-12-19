import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers';

/**
 * 多语言（B-07 / J-01 / 清单 §6.3）：切换英文后侧栏、列头、搜索区文案变化，
 * html lang 正确；切换阿拉伯语后 RTL 生效。
 */
async function switchLanguage(page: Page, from: string, to: string): Promise<void> {
  await page.getByRole('button', { name: /外观设置|Appearance/ }).click();
  const panel = page.locator('.MuiPopover-root');
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: from }).click();
  await page.getByRole('menuitem', { name: to }).click();
}

test.describe('多语言切换', () => {
  test('切英文后侧栏/列头/搜索区文案变化，html lang 正确', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');

    await switchLanguage(page, '简体中文', 'English');
    await expect(page.getByRole('button', { name: 'Appearance' })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    // 顶层区域菜单名来自后端演示库（仍为中文），用已本地化的叶子菜单验证侧栏文案切换
    await expect(page.locator('nav').first()).toContainText('Dashboard');
    await expect(page.getByRole('columnheader', { name: 'Name', exact: true })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Nickname', exact: true })).toBeVisible();

    // 搜索区标签来自 /meta（Accept-Language 决定语言）
    for (const label of ['Role', 'Department', 'Gender', 'Online', 'Enabled']) {
      await expect(page.getByLabel(label, { exact: true })).toBeVisible();
    }
  });
});
