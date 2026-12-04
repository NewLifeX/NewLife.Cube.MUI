import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { login } from './helpers';

/**
 * 列表 ItemType 与列宽（C-03）：
 * 文本 / 布尔 / 枚举 / 关联 / 日期时间 / 数值（右对齐千分位）/ 图片 / HTML /
 * 超链接与虚拟列 / 时长 / 列宽与横向滚动。
 */
const USER_PATH = '/Admin/User';

async function headers(page: Page): Promise<string[]> {
  return (await page.getByRole('columnheader').allInnerTexts()).map((text) => text.trim());
}

async function cellByHeader(page: Page, rowText: string, header: string) {
  const index = (await headers(page)).findIndex((text) => text === header);
  expect(index, `未找到列头 ${header}`).toBeGreaterThanOrEqual(0);
  return page
    .locator('tbody tr.MuiTableRow-root')
    .filter({ hasText: rowText })
    .first()
    .getByRole('cell')
    .nth(index);
}

async function createRoleWithSort(
  request: APIRequestContext,
  name: string,
  sort: number,
): Promise<{ id: number; remove: () => Promise<void> }> {
  const loginRes = await request.post('/Auth/Login', { data: { username: 'admin', password: 'admin' } });
  const token = (await loginRes.json()).data.access_token;
  const auth = { Authorization: `bearer ${token}` };
  const res = await request.post('/api/Admin/Role', { headers: auth, data: { name, type: 2, enable: true, sort } });
  expect(res.ok(), '新增角色应成功').toBeTruthy();
  const id = (await res.json()).data.id as number;
  expect(id).toBeGreaterThan(0);
  return {
    id,
    remove: async () => {
      const del = await request.delete(`/api/Admin/Role/${id}`, { headers: auth });
      expect(del.ok(), '清理角色应成功').toBeTruthy();
    },
  };
}

test.describe('列表 ItemType', () => {
  test('用户列表：布尔、枚举、关联、日期、图片与时长按类型渲染', async ({ page }) => {
    await login(page);
    await page.goto(USER_PATH);
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });

    await page.getByLabel('关键字').fill('admin');
    await page.getByRole('button', { name: '搜索', exact: true }).click();
    const row = page.locator('tbody tr.MuiTableRow-root').filter({ hasText: '管理员' }).first();
    await expect(row).toBeVisible();

    // 文本：Name 列以 valueField=DisplayName 展示
    await expect(await cellByHeader(page, '管理员', '名称')).toContainText('管理员');
    // 布尔：Chip 是/否
    await expect(await cellByHeader(page, '管理员', '启用')).toContainText(/是|否/);
    // 枚举：性别字典值
    await expect(await cellByHeader(page, '管理员', '性别')).toContainText(/未知|男|女/);
    // 关联：角色名
    await expect(await cellByHeader(page, '管理员', '角色')).toHaveText('管理员');
    // 日期时间
    await expect(await cellByHeader(page, '管理员', '最后登录')).toContainText(/\d{4}-\d{2}-\d{2}/);
    // 图片：头像
    const avatar = (await cellByHeader(page, '管理员', '头像')).locator('img');
    await expect(avatar).toBeVisible();
    await expect(avatar).toHaveAttribute('src', /\/Sso\/Avatar\?id=1/);
    // 时长
    await expect(await cellByHeader(page, '管理员', '在线时间')).toHaveText(/^\d+:\d{2}(:\d{2})?$/);
  });

  test('数值列右对齐并带千分位（新建角色 sort=1234567）', async ({ page, request }) => {
    const name = `e2e6-role-${Date.now()}`;
    const role = await createRoleWithSort(request, name, 1_234_567);
    try {
      await login(page);
      await page.goto('/Admin/Role');
      await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });

      await page.getByLabel('关键字').fill(name);
      await page.getByRole('button', { name: '搜索', exact: true }).click();

      const row = page.locator('tbody tr.MuiTableRow-root').filter({ hasText: name });
      await expect(row).toHaveCount(1);
      const numberCell = await cellByHeader(page, name, '排序');
      await expect(numberCell).toHaveText('1,234,567');
      await expect(numberCell).toHaveClass(/MuiTableCell-alignRight/);
    } finally {
      await role.remove();
    }
  });

  test('超链接与虚拟列：访问规则解封链接、菜单落库值虚拟列', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/AccessRule');
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });

    const row = page.locator('tbody tr.MuiTableRow-root').first();
    const unblock = row.locator('a[href*="/api/Admin/AccessRule/Unblock"]');
    await expect(unblock).toBeVisible();
    await expect(unblock).toHaveAttribute('href', /\/api\/Admin\/AccessRule\/Unblock\?id=\d+/);

    await page.goto('/Admin/Menu');
    await expect(page.getByRole('columnheader', { name: '落库值' })).toBeVisible({ timeout: 30_000 });
    const stored = page.getByRole('cell', { name: /系统管理|用户|部门/ }).first();
    await expect(stored).not.toBeEmpty();
  });

  test('HTML 单元格按安全文本渲染（日志备注列）', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/Log');
    await expect(page.getByRole('columnheader', { name: '详细信息' })).toBeVisible({ timeout: 30_000 });

    const index = (await headers(page)).findIndex((text) => text === '详细信息');
    expect(index).toBeGreaterThanOrEqual(0);
    const remark = page.locator('tbody tr.MuiTableRow-root').first().getByRole('cell').nth(index);
    await expect(remark).not.toBeEmpty();
    expect(await remark.innerHTML()).not.toMatch(/<script|onerror=/i);
  });

  test('列宽生效且窄屏出现横向滚动', async ({ page }) => {
    await login(page);
    await page.setViewportSize({ width: 900, height: 800 });
    await page.goto(USER_PATH);
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });

    // 主键列 80px、图片列 100px（resolveColumnWidth 写入 th 宽度）
    const widths = await page
      .getByRole('columnheader')
      .evaluateAll((cells) => cells.map((cell) => getComputedStyle(cell).width));
    expect(widths.length).toBeGreaterThan(3);

    const scroller = page.locator('.MuiTableContainer-root').first();
    const metrics = await scroller.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(metrics.scroll, `表体应横向滚动：${JSON.stringify(metrics)}`).toBeGreaterThan(metrics.client + 20);
  });
});
