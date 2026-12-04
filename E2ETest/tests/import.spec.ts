import { expect, test } from '@playwright/test';
import { login } from './helpers';

/**
 * 导入（C-07 / 清单 §6.3）：CSV 真实落库 + 非法文件明确报错。
 * Zip 导入已有用例见 list.spec.ts。
 */
const LIST_PATH = '/Admin/User';

async function openImport(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('button', { name: '高级' }).click();
  await page.getByRole('menuitem', { name: '导入文件' }).click();
}

test.describe('导入文件', () => {
  test('导入 CSV 新增用户并落库', async ({ page }) => {
    await login(page);
    await page.goto(LIST_PATH);
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });

    const name = `e2e6-csv-${Date.now()}`;
    const id = 9_600_000 + (Date.now() % 90_000);
    const csv = `Id,Name,DisplayName,Password\n${id},${name},Csv导入,admin123\n`;

    await openImport(page);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'users.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf8'),
    });

    const dialog = page.getByRole('dialog').filter({ hasText: '导入结果' });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(dialog).toContainText(/成功|新增|导入/);

    // 落库校验
    const res = await page.request.get(`/api/Admin/User?q=${encodeURIComponent(name)}`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    const row = (body.data as Record<string, unknown>[]).find((item) => item['name'] === name);
    expect(row, '导入的用户应能查到').toBeTruthy();
    expect(row!['displayName']).toBe('Csv导入');

    await page.request.delete(`/api/Admin/User/${row!['id']}`);
  });

  test('非法文件类型得到明确错误提示', async ({ page }) => {
    await login(page);
    await page.goto(LIST_PATH);
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });

    await openImport(page);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'users.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Name\nbad\n', 'utf8'),
    });

    // 服务端拒绝并反馈失败原因（不是静默成功）
    await expect(page.getByText(/导入文件解析失败|导入失败|不支持|格式/).first()).toBeVisible({ timeout: 20_000 });
  });
});
