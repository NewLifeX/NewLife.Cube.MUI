import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers';

/**
 * 表单 ItemType 与校验（D-02/D-03/D-04 / 清单 §6.3）：
 * 文本/大文本/布尔/数字/日期/下拉/多选/密码/图片/HTML/地区/时长/Markdown，
 * 以及必填拦截与前端/后端 fieldErrors 定位到字段。
 */
function dialog(page: Page) {
  return page.getByRole('dialog');
}

async function openAdd(page: Page, path: string, header: string): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole('columnheader', { name: header })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: '新增' }).first().click();
  await expect(dialog(page)).toBeVisible();
}

async function pickOption(page: Page, label: string, option: string, scope = page): Promise<void> {
  await scope.getByLabel(label, { exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test.describe('表单 ItemType', () => {
  test('用户新增表单覆盖全部控件，保存后字段值落库', async ({ page }) => {
    const name = `e2e6-form-${Date.now()}`;
    await login(page);
    try {
      await openAdd(page, '/Admin/User', '名称');

      // 必填标记
      await expect(dialog(page).getByLabel(/^名称/)).toHaveAttribute('required', '');
      await expect(dialog(page).getByText('性别', { exact: true }).first()).toBeVisible();

      await dialog(page).getByLabel(/^名称/).fill(name);
      await pickOption(page, '性别', '男', dialog(page));
      await dialog(page).getByLabel('年龄', { exact: true }).fill('33');
      await dialog(page).getByLabel('生日', { exact: true }).fill('1993-06-15');
      // 多选（数据源）
      await dialog(page).getByLabel('角色组', { exact: true }).click();
      await page.getByRole('option', { name: '高级用户', exact: true }).click();
      await page.keyboard.press('Escape');
      // HTML 富文本（编辑 + 预览 iframe）
      await dialog(page).getByLabel('备注', { exact: true }).fill('<b>E2E</b>备注');
      // 图片上传入口
      await expect(dialog(page).getByText('点击或拖拽文件到此处上传').first()).toBeVisible();
      // 地区级联（area4）
      await pickOption(page, '地区（省）', '北京', dialog(page));
      await dialog(page).getByLabel('下级地区').first().click();
      await page.getByRole('option', { name: '市辖区', exact: true }).click();
      await dialog(page).getByLabel('下级地区').nth(1).click();
      await page.getByRole('option', { name: '东城', exact: true }).click();
      await dialog(page).getByLabel('下级地区').nth(2).click();
      await page.getByRole('option', { name: '东华门', exact: true }).click();
      // 布尔开关
      await expect(dialog(page).locator('input[type="checkbox"][role="switch"]').first()).toBeVisible();

      await dialog(page).getByRole('button', { name: '保存' }).click();
      await expect(page.getByText('新增成功')).toBeVisible();

      // 落库校验（列表字段不含年龄/生日/地区，改查详情接口）
      const list = await page.request.get(`/api/Admin/User?q=${encodeURIComponent(name)}`);
      const listBody = await list.json();
      const row = (listBody.data as Record<string, unknown>[]).find((item) => item['name'] === name);
      expect(row, '新增用户应落库').toBeTruthy();
      const detailRes = await page.request.get(`/api/Admin/User/${row!['id']}`);
      const detail = (await detailRes.json()).data as Record<string, unknown>;
      expect(detail['sex']).toBe(1);
      expect(typeof detail['age']).toBe('number');
      expect(String(detail['birthday'])).toContain('1993-06-15');
      expect(detail['areaId']).toBe(110101001);
      expect(String(detail['remark'])).toContain('<b>E2E</b>');
      expect(String(detail['roleId'] ?? detail['roleIds'])).toContain('2');
    } finally {
      await page.request.delete(`/api/Admin/User?q=${encodeURIComponent(name)}`).catch(() => undefined);
    }
  });

  test('空提交被必填校验拦截，逐字段给出提示', async ({ page }) => {
    await login(page);
    await openAdd(page, '/Admin/User', '名称');

    await dialog(page).getByRole('button', { name: '保存' }).click();
    await expect(page.getByText(/^名称\s*不能为空/).first()).toBeVisible();
    await expect(page.getByText(/性别\s*不能为空/).first()).toBeVisible();
    await expect(dialog(page)).toBeVisible();
  });

  test('后端 fieldErrors 定位到对应字段', async ({ page }) => {
    await login(page);
    await openAdd(page, '/Admin/User', '名称');

    await dialog(page).getByLabel(/^名称/).fill('e2e6-field-error');
    await pickOption(page, '性别', '男', dialog(page));

    await page.route('**/api/Admin/User', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          code: -2,
          message: '校验失败',
          fieldErrors: [{ field: 'Name', message: '名称已存在（服务端）' }],
        }),
      });
    });

    await dialog(page).getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('名称已存在（服务端）').first()).toBeVisible();
    await expect(dialog(page)).toBeVisible();
    await page.unroute('**/api/Admin/User');
  });

  test('大文本 / 时长 / 密码 / Markdown 控件按实体元数据渲染', async ({ page }) => {
    await login(page);

    // 大文本（textarea）
    await openAdd(page, '/Admin/Parameter', '名称');
    const longValue = page.getByLabel('长数值', { exact: true });
    await expect(longValue).toBeVisible();
    expect(await longValue.evaluate((el) => el.tagName)).toBe('TEXTAREA');

    // 时长（时/分/秒）
    await openAdd(page, '/Admin/AccessRule', '名称');
    await expect(page.getByLabel('时', { exact: true })).toBeVisible();
    await expect(page.getByLabel('分', { exact: true })).toBeVisible();
    await expect(page.getByLabel('秒', { exact: true })).toBeVisible();

    // 密码框不回显明文
    await openAdd(page, '/Admin/MailConfig', '名称');
    await expect(dialog(page).locator('input[type="password"]').first()).toBeVisible();

    // Markdown 编辑 + 预览渲染
    await openAdd(page, '/Admin/Role', '名称');
    await page.getByLabel('备注', { exact: true }).fill('**加粗**');
    await dialog(page).getByRole('button', { name: '预览' }).click();
    await expect(dialog(page).locator('strong', { hasText: '加粗' })).toBeVisible();
  });
});
