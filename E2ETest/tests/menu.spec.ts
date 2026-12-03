import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe('菜单搜索与导航', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('Ctrl+K 打开菜单搜索并按拼音跳转', async ({ page }) => {
    await page.goto('/home');
    await page.keyboard.press('Control+k');
    const input = page.getByPlaceholder('输入菜单名称或拼音');
    await expect(input).toBeVisible();
    await input.fill('yh');
    await expect(page.getByText('系统管理 › 用户', { exact: true })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/Admin\/User$/);
  });

  test('点击侧边菜单打开实体页并生成标签', async ({ page }) => {
    await page.goto('/home');
    await page.getByRole('button', { name: '教务系统' }).click();
    await page.getByRole('button', { name: '学生', exact: true }).click();
    await expect(page).toHaveURL(/\/School\/Student$/);
    await expect(page.getByRole('columnheader', { name: /名称/ })).toBeVisible();
  });
});
