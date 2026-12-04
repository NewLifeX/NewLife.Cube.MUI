/**
 * 全链路手工冒烟 E2E（《皮肤功能清单》§6.4）
 *
 * 登录 → 工作台 → 主题/语言 → 列表 → 搜索 → 新增 → 导出 → 消息中心 →
 * 个人中心/安全中心 → 退出。每一步都校验真实数值、请求或下载，不做空断言。
 * 用例内新增的数据在退出前用 API 删除，不触碰演示库既有数据。
 */
import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers';

test.setTimeout(120_000);

const ROW = 'tbody tr.MuiTableRow-root';

/** 从文本中读取第一个数字（兼容千分位） */
function firstNumber(text: string | null | undefined): number {
  const match = /-?[\d,]+/.exec(text || '');
  return match ? Number(match[0].replace(/,/g, '')) : NaN;
}

/** 在搜索区按关键字查询，返回列表接口的响应数据 */
async function search(page: Page, keyword: string): Promise<{ status: number; rows: number }> {
  const responsePromise = page.waitForResponse(
    (r) =>
      r.request().method() === 'GET' &&
      r.url().includes('/api/Admin/User?') &&
      r.url().includes(`q=${encodeURIComponent(keyword)}`),
    { timeout: 20000 },
  );
  await page.getByLabel('关键字').fill(keyword);
  await page.getByRole('button', { name: '搜索', exact: true }).click();
  const response = await responsePromise;
  const body = await response.json();
  return { status: response.status(), rows: Array.isArray(body.data) ? body.data.length : -1 };
}

test('登录 → 工作台 → 列表/搜索/新增/导出 → 通知 → 个人/安全中心 → 退出', async ({ page }) => {
  const name = `journey-${Date.now()}`;
  let created = false;

  try {
    // ── 1. 登录 admin/admin → 工作台 KPI 真实数值 ─────────────────────────
    await login(page);
    await expect(page.getByText('用户总数')).toBeVisible({ timeout: 30_000 });
    const cards = page.locator('.MuiCard-root');
    expect(await cards.count()).toBeGreaterThanOrEqual(3);
    const kpiValue = firstNumber(
      await cards.filter({ hasText: '用户总数' }).locator('h4').first().innerText(),
    );
    expect(kpiValue, '用户总数应为真实数值').toBeGreaterThan(0);

    // ── 2. 主题切换：根节点底色与本地持久化同步变化，再切回 ──────────────
    const readTheme = () =>
      page.evaluate(() => ({
        dark: localStorage.getItem('cube-dark-mode') === '1',
        bg: getComputedStyle(document.body).backgroundColor,
      }));
    const beforeTheme = await readTheme();
    await page.getByRole('button', { name: '外观设置' }).click();
    const panel = page.locator('.MuiPopover-root');
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: beforeTheme.dark ? '浅色' : '深色' }).click();
    await expect
      .poll(async () => (await readTheme()).dark)
      .toBe(!beforeTheme.dark);
    const afterTheme = await readTheme();
    expect(afterTheme.bg, '根节点底色应随主题变化').not.toBe(beforeTheme.bg);
    await panel.getByRole('button', { name: beforeTheme.dark ? '深色' : '浅色' }).click();
    await expect.poll(async () => (await readTheme()).dark).toBe(beforeTheme.dark);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(beforeTheme.bg);
    await page.keyboard.press('Escape');

    // ── 3. 语言切换：英文侧栏/列头与 html lang，再切回中文 ────────────────
    await page.goto('/Admin/User');
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: '外观设置' }).click();
    await page.locator('.MuiPopover-root').getByRole('button', { name: '简体中文' }).click();
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('menuitem', { name: 'English' }).click(),
    ]);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    await expect(page.locator('nav').first()).toContainText('System');
    await expect(page.getByRole('columnheader', { name: 'Name', exact: true })).toBeVisible({ timeout: 30_000 });

    await page.getByRole('button', { name: 'Appearance' }).click();
    await page.locator('.MuiPopover-root').getByRole('button', { name: 'English' }).click();
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('menuitem', { name: '简体中文' }).click(),
    ]);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: '外观设置' })).toBeVisible();

    // ── 4. 列表：数据行、分页与总数（接口 totalCount 对齐） ───────────────
    await page.goto('/Admin/User');
    const rows = page.locator(ROW);
    await expect(rows.first()).toBeVisible({ timeout: 30_000 });
    const listResponse = await page.request.get('/api/Admin/User?pageIndex=1&pageSize=20');
    expect(listResponse.ok()).toBeTruthy();
    const listBody = await listResponse.json();
    expect(listBody.data.length).toBeGreaterThan(0);
    // 首屏数据可能异步到达，等表格行数与接口返回一致
    await expect.poll(async () => rows.count(), { timeout: 15000 }).toBe(listBody.data.length);
    const rowCount = await rows.count();
    const totalCount = Number(listBody.page.totalCount);
    expect(totalCount).toBeGreaterThanOrEqual(rowCount);
    await expect(page.locator('.MuiTablePagination-root')).toBeVisible();
    const displayed = await page.locator('.MuiTablePagination-displayedRows').innerText();
    expect(firstNumber(displayed.split('/').pop())).toBe(totalCount);
    const totalHeading = await page.getByText(/共\s*[\d,]+\s*条/).first().innerText();
    expect(firstNumber(totalHeading)).toBe(totalCount);

    // ── 5. 关键字搜索：请求带 q，结果数变为 0 ────────────────────────────
    const before = await search(page, name);
    expect(before.status).toBe(200);
    expect(before.rows).toBe(0);
    await expect(page.getByText('没有匹配的数据')).toBeVisible();
    await expect(page.locator(ROW, { hasText: name })).toHaveCount(0);

    // ── 6. 新增（只填名称/性别两个必填项）→ 列表可查 ─────────────────────
    await page.getByRole('button', { name: '新增' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(/^名称/).fill(name);
    await dialog.getByLabel('性别', { exact: true }).click();
    await page.getByRole('option', { name: '男', exact: true }).click();
    const createResponsePromise = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/api/Admin/User'),
      { timeout: 20000 },
    );
    await dialog.getByRole('button', { name: '保存' }).click();
    const createResponse = await createResponsePromise;
    expect(createResponse.status()).toBe(200);
    expect((await createResponse.json()).code).toBe(0);
    await expect(page.getByText('新增成功')).toBeVisible();
    created = true;

    const after = await search(page, name);
    expect(after.status).toBe(200);
    expect(after.rows).toBe(1);
    await expect(page.locator(ROW, { hasText: name })).toHaveCount(1, { timeout: 15000 });

    // ── 7. 导出 CSV：真实 download + 文件名 ─────────────────────────────
    await page.getByRole('button', { name: '高级' }).click();
    const exportItem = page.getByRole('menuitem', { name: '导出 CSV' });
    await expect(exportItem).toBeVisible();
    const exportRequest = page.waitForRequest((r) => r.url().includes('/export'), { timeout: 20000 });
    const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
    await exportItem.click();
    const [request, download] = await Promise.all([exportRequest, downloadPromise]);
    expect(request.url()).toContain('format=Csv');
    expect(download.suggestedFilename().toLowerCase()).toMatch(/\.csv$/);

    // ── 8. 通知铃铛：真实 /Notify/Recent 响应，无数据时断言空态 ──────────
    const recentResponsePromise = page.waitForResponse((r) => r.url().includes('/Notify/Recent'), { timeout: 20000 });
    await page.getByRole('button', { name: '通知' }).click();
    const recentResponse = await recentResponsePromise;
    expect(recentResponse.status()).toBe(200);
    const recent = (await recentResponse.json()).data as Array<{ title?: string }>;
    await expect(page.getByText('消息通知').first()).toBeVisible();
    if (recent.length > 0) {
      await expect(page.locator('.MuiPopover-paper').getByText(recent[0].title || '新消息').first()).toBeVisible();
    } else {
      await expect(page.getByText('暂无通知')).toBeVisible();
    }

    // ── 9. 个人中心 / 安全中心 ───────────────────────────────────────────
    await page.goto('/profile');
    await expect(page.getByText('基础信息', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('第三方授权', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '安全设置' }).click();
    await expect(page).toHaveURL(/\/profile\/security$/);
    await expect(page.getByText('修改密码', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('双重验证（MFA）')).toBeVisible();
    await expect(page.getByRole('button', { name: '注销账号' })).toBeVisible();
  } finally {
    if (created) {
      const response = await page.request.delete(`/api/Admin/User?q=${encodeURIComponent(name)}`);
      expect(response.ok()).toBeTruthy();
    }
  }

  // ── 10. 退出登录 → 登录页；再访问 /Admin/User 被重定向登录 ───────────
  await page.getByLabel('用户').click();
  await page.getByRole('menuitem', { name: '退出登录' }).click();
  await page.waitForURL(/\/login/, { timeout: 15000 });
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible();

  await page.goto('/Admin/User');
  await page.waitForURL(/\/login\?redirect=/, { timeout: 15000 });
  expect(page.url()).toContain(encodeURIComponent('/Admin/User'));
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible();
});
