import { expect, test } from '@playwright/test';
import { login } from './helpers';

/**
 * 工作台（E-01 / E-02 / 清单 §6.3）：卡片渲染 + 布局隐藏/保存/刷新保持/重置。
 */
test.describe('工作台与布局', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('KPI 与内容卡片渲染', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByText('用户总数')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('系统信息').first()).toBeVisible();
    const widgets = page.locator('[data-widget]');
    await expect(widgets.first()).toBeVisible();
    expect(await widgets.count()).toBeGreaterThanOrEqual(3);
  });

  test('隐藏卡片后保存、刷新保持，重置可恢复', async ({ page }) => {
    await page.goto('/home');
    const widgets = page.locator('[data-widget]');
    await expect(widgets.first()).toBeVisible({ timeout: 30_000 });

    const name = await widgets.first().getAttribute('data-widget');
    const title = (await widgets.first().innerText()).split('\n')[0].trim();
    expect(name).toBeTruthy();

    await page.getByRole('button', { name: '编辑布局' }).click();
    await expect(page.getByText('拖动卡片调整顺序，点击隐藏按钮可隐藏卡片')).toBeVisible();
    await widgets.first().getByRole('button', { name: '隐藏' }).click();
    await expect(page.getByText('已隐藏的卡片')).toBeVisible();
    await expect(page.getByText(`${title}（点击恢复）`)).toBeVisible();
    await expect(page.locator(`[data-widget="${name}"]`)).toHaveCount(0);

    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByText('布局已保存')).toBeVisible();
    await page.reload();
    await expect(page.getByText('用户总数')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(`[data-widget="${name}"]`)).toHaveCount(0);

    // 重置后重新加载工作台确认恢复（监控卡片由 loader 每次加载追加）
    await page.getByRole('button', { name: '编辑布局' }).click();
    await page.getByRole('button', { name: '重置', exact: true }).click();
    await expect(page.getByText('布局已重置')).toBeVisible();
    await page.getByRole('button', { name: '完成', exact: true }).click();
    await page.reload();
    await expect(page.locator(`[data-widget="${name}"]`)).toBeVisible({ timeout: 30_000 });
  });
});
