import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe('工作台', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('编辑布局支持隐藏卡片、保存与重置', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByText('用户总数')).toBeVisible();

    await page.getByRole('button', { name: '编辑布局' }).click();
    const hide = page.getByRole('button', { name: '隐藏' }).first();
    await expect(hide).toBeVisible();
    await hide.click();
    await expect(page.getByText('已隐藏的卡片')).toBeVisible();
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByText('布局已保存')).toBeVisible();
    await page.getByRole('button', { name: '重置', exact: true }).click();
    await expect(page.getByText('布局已重置')).toBeVisible();
    await page.getByRole('button', { name: '完成', exact: true }).click();
  });

  test('性能监控卡片轮询展示 CPU 与内存', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByText(/CPU \d/).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/内存 \d/).first()).toBeVisible();
  });
});
