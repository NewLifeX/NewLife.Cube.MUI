import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe('登录页', () => {
  test('页面渲染站点品牌与登录表单', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto('/login');
    await expect(page.getByLabel('用户名', { exact: true })).toBeVisible();
    await expect(page.getByLabel('密码', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '注册账号' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('错误口令提示登录失败并停留在登录页', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('用户名', { exact: true }).fill('no-such-user');
    await page.getByLabel('密码', { exact: true }).fill('wrong-password');
    await page.getByRole('button', { name: '登录', exact: true }).click();

    await expect(page.locator('.MuiAlert-message')).toBeVisible({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/login/);
  });

  test('登录成功进入工作台并展示聚合数据', async ({ page }) => {
    await login(page);
    await expect(page.getByRole('button', { name: '刷新' })).toBeVisible();
    await expect(page.getByText('用户总数')).toBeVisible();
    await expect(page.getByText('系统信息')).toBeVisible();
    // 多标签页固定首页
    await expect(page.getByText('工作台').first()).toBeVisible();
  });
});
