import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { login } from './helpers';

/**
 * 批量操作（C-08 / C-10）：批量停用/启用、批量删除、删除全部。
 * 测试数据统一 e2e6- 前缀，用例内清理。
 */
const LIST_PATH = '/Admin/User';

async function adminHeaders(request: APIRequestContext): Promise<Record<string, string>> {
  const res = await request.post('/Auth/Login', { data: { username: 'admin', password: 'admin' } });
  const token = (await res.json()).data.access_token;
  return { Authorization: `bearer ${token}` };
}

async function createUser(request: APIRequestContext, headers: Record<string, string>, name: string): Promise<number> {
  const res = await request.post('/api/Admin/User', { headers, data: { name, password: 'Test@123', enable: true } });
  expect(res.ok(), `新增用户 ${name} 应成功`).toBeTruthy();
  const id = (await res.json()).data.id as number;
  expect(id).toBeGreaterThan(0);
  return id;
}

async function listUsers(page: Page, keyword: string): Promise<Record<string, unknown>[]> {
  const res = await page.request.get(`/api/Admin/User?q=${encodeURIComponent(keyword)}&pageSize=50`);
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  return (body.data as Record<string, unknown>[]).filter((row) => String(row['name']).startsWith(keyword));
}

/**
 * 批量用例只需准备“符合条件的两条数据”。
 * 新版 /meta 不再下发旧关键字搜索控件，这里用后端仍支持的 q 固定筛选进入列表。
 */
async function searchByKeyword(page: Page, keyword: string): Promise<void> {
  await page.goto(`${LIST_PATH}?q=${encodeURIComponent(keyword)}`);
  await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });
}

/** 勾选当前页全部行 */
async function checkAllRows(page: Page): Promise<void> {
  await page.locator('thead input[type="checkbox"]').first().check();
}

test.describe('批量操作', () => {
  test('批量停用 / 启用并落库', async ({ page, request }) => {
    const prefix = `e2e6-batch-${Date.now()}`;
    const headers = await adminHeaders(request);
    const ids: number[] = [];
    try {
      ids.push(await createUser(request, headers, `${prefix}-a`));
      ids.push(await createUser(request, headers, `${prefix}-b`));

      await login(page);
      await searchByKeyword(page, prefix);
      await expect(page.locator('tbody tr.MuiTableRow-root')).toHaveCount(2);

      await checkAllRows(page);
      await expect(page.getByText('已选择 2 项')).toBeVisible();

      // 批量停用
      await page.getByRole('button', { name: '批量停用' }).click();
      await page.getByRole('dialog').getByRole('button', { name: '确定' }).click();
      await expect.poll(async () => (await listUsers(page, prefix)).every((row) => row['enable'] === false)).toBeTruthy();

      // 批量启用
      await page.locator('tbody tr.MuiTableRow-root').first().waitFor();
      await checkAllRows(page);
      await page.getByRole('button', { name: '批量启用' }).click();
      await page.getByRole('dialog').getByRole('button', { name: '确定' }).click();
      await expect.poll(async () => (await listUsers(page, prefix)).every((row) => row['enable'] === true)).toBeTruthy();
    } finally {
      for (const id of ids) await request.delete(`/api/Admin/User/${id}`, { headers });
      await request.delete(`/api/Admin/User?q=${encodeURIComponent(prefix)}`, { headers });
    }
  });

  test('批量删除选中记录', async ({ page, request }) => {
    const prefix = `e2e6-del-${Date.now()}`;
    const headers = await adminHeaders(request);
    try {
      await createUser(request, headers, `${prefix}-a`);
      await createUser(request, headers, `${prefix}-b`);

      await login(page);
      await searchByKeyword(page, prefix);
      await expect(page.locator('tbody tr.MuiTableRow-root')).toHaveCount(2);

      await checkAllRows(page);
      await page.getByRole('button', { name: '删除选中', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: '删除' }).click();
      await expect.poll(async () => (await listUsers(page, prefix)).length).toBe(0);
    } finally {
      await request.delete(`/api/Admin/User?q=${encodeURIComponent(prefix)}`, { headers });
    }
  });

  test('删除全部：无条件时拒绝，有条件时二次确认并按条件删除', async ({ page, request }) => {
    const prefix = `e2e6-all-${Date.now()}`;
    const headers = await adminHeaders(request);
    try {
      await createUser(request, headers, `${prefix}-a`);
      await createUser(request, headers, `${prefix}-b`);

      await login(page);
      await page.goto(LIST_PATH);
      await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });

      // 无条件：直接拒绝
      await page.getByRole('button', { name: '高级' }).click();
      await page.getByRole('menuitem', { name: '删除全部' }).click();
      await expect(page.getByText('请先设置查询条件，避免误删全部数据')).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      // 带条件：使用仍受支持的 q 固定筛选，二次确认后按条件删除
      await page.goto(`${LIST_PATH}?q=${encodeURIComponent(prefix)}`);
      await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('tbody tr.MuiTableRow-root')).toHaveCount(2);

      await page.getByRole('button', { name: '高级' }).click();
      await page.getByRole('menuitem', { name: '删除全部' }).click();
      const dialog = page.getByRole('dialog').filter({ hasText: '删除全部' });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText('不可恢复');
      await dialog.getByRole('button', { name: '删除' }).click();

      await expect.poll(async () => (await listUsers(page, prefix)).length).toBe(0);
    } finally {
      await request.delete(`/api/Admin/User?q=${encodeURIComponent(prefix)}`, { headers });
    }
  });
});
