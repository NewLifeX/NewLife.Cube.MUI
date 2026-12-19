import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers';

/**
 * 导出多格式（C-06 / 清单 §6.3）：Excel / Csv / Json / Xml / Zip 各一次真实下载，
 * 以及搜索条件透传到导出请求。
 */
const LIST_PATH = '/Admin/User';
const FORMATS = [
  { label: '导出 Excel', value: 'Excel', ext: '.xlsx' },
  { label: '导出 CSV', value: 'Csv', ext: '.csv' },
  { label: '导出 JSON', value: 'Json', ext: '.json' },
  { label: '导出 XML', value: 'Xml', ext: '.xml' },
  { label: '导出 Zip', value: 'Zip', ext: '.zip' },
];

/** 记录导出请求地址 */
function trackExport(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'GET' && request.url().includes('/export?')) urls.push(request.url());
  });
  return urls;
}

async function exportFormat(page: Page, label: string, ext: string): Promise<void> {
  await page.getByRole('button', { name: '高级' }).click();
  const item = page.getByRole('menuitem', { name: label });
  await expect(item).toBeVisible();
  const downloadPromise = page.waitForEvent('download', { timeout: 20_000 });
  await item.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename().toLowerCase()).toContain(ext);
  await expect(page.getByText('导出成功')).toBeVisible();
}

test.describe('导出多格式', () => {
  test('Excel / Csv / Json / Xml / Zip 各下载一次对应格式', async ({ page }) => {
    const urls = trackExport(page);
    await login(page);
    await page.goto(LIST_PATH);
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });

    for (const format of FORMATS) {
      await exportFormat(page, format.label, format.ext);
    }
    for (const format of FORMATS) {
      expect(urls.some((url) => url.includes(`format=${format.value}`)), `缺少 ${format.value} 导出请求`).toBeTruthy();
    }
    // 导出请求必须带 /api 前缀（历史缺陷：直接下载会拿到 index.html）
    expect(urls.every((url) => url.includes('/api/Admin/User/export'))).toBeTruthy();
  });

  test('导出请求透传当前搜索条件', async ({ page }) => {
    const urls = trackExport(page);
    await login(page);
    await page.goto(LIST_PATH);
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });

    await page.goto(`${LIST_PATH}?q=admin`);
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('tbody tr.MuiTableRow-root').first()).toContainText('管理员');

    await exportFormat(page, '导出 CSV', '.csv');
    await expect.poll(() => urls.find((url) => url.includes('format=Csv'))).toBeTruthy();
    expect(urls.find((url) => url.includes('format=Csv'))).toContain('q=admin');
  });
});
