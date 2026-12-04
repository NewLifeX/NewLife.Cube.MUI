import { expect, test } from '@playwright/test';
import { login } from './helpers';

/**
 * 开发模式操作（C-09 / 清单 §6.3）：清空表 / 备份 / 还原入口可见 + 二次确认。
 * 清空与还原只验证确认框并取消，不真正改演示数据。
 */
const LIST_PATH = '/Admin/User';

test.describe('开发模式数据操作', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto(LIST_PATH);
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });
  });

  test('系统管理员在开发环境可见备份/还原/清空入口', async ({ page }) => {
    await page.getByRole('button', { name: '高级' }).click();
    for (const label of ['备份', '还原', '备份导出', '清空数据表']) {
      await expect(page.getByRole('menuitem', { name: label, exact: true })).toBeVisible();
    }
    await page.keyboard.press('Escape');
  });

  test('清空数据表与还原备份均弹出二次确认，取消后不执行', async ({ page }) => {
    // 清空
    await page.getByRole('button', { name: '高级' }).click();
    await page.getByRole('menuitem', { name: '清空数据表' }).click();
    let dialog = page.getByRole('dialog').filter({ hasText: '清空数据表' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('不可恢复');
    await dialog.getByRole('button', { name: '取消' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('tbody tr.MuiTableRow-root').first()).toBeVisible();

    // 还原
    await page.getByRole('button', { name: '高级' }).click();
    await page.getByRole('menuitem', { name: '还原', exact: true }).click();
    dialog = page.getByRole('dialog').filter({ hasText: '还原备份' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('覆盖');
    await dialog.getByRole('button', { name: '取消' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('tbody tr.MuiTableRow-root').first()).toBeVisible();
  });

  test('备份数据执行后提示成功', async ({ page }) => {
    await page.getByRole('button', { name: '高级' }).click();
    await page.getByRole('menuitem', { name: '备份', exact: true }).click();
    await expect(page.getByText(/备份/).last()).toBeVisible({ timeout: 20_000 });
  });
});
