import { expect, test } from '@playwright/test';
import { login } from './helpers';
import { buildZip } from './zip';

test.describe('实体列表与表单', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('列表页渲染工具条、表格与分页', async ({ page }) => {
    await page.goto('/Admin/User');
    await expect(page.getByRole('columnheader', { name: /名称/ })).toBeVisible();
    // 空数据时表格内还有一处“新增”空状态按钮，这里只取工具条上的第一个
    await expect(page.getByRole('button', { name: '新增' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: '高级' })).toBeVisible();
    await expect(page.getByRole('button', { name: '列设置' })).toBeVisible();
    await expect(page.getByText('每页行数')).toBeVisible();
  });

  test('新增表单必填校验拦截空提交', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.getByRole('button', { name: '新增' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page.locator('.MuiAlert-message')).toContainText('不能为空');
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('列设置隐藏列后持久化，恢复默认可还原', async ({ page }) => {
    await page.goto('/Admin/User');
    const phoneHeader = page.getByRole('columnheader', { name: '手机' });
    await expect(phoneHeader).toBeVisible();

    await page.getByRole('button', { name: '列设置' }).click();
    const dialog = page.locator('.MuiPopover-root');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('checkbox', { name: '手机' }).uncheck();
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(phoneHeader).toHaveCount(0);

    // 刷新后仍生效（服务端用户级持久化）
    await page.reload();
    await expect(page.getByRole('button', { name: '新增' }).first()).toBeVisible();
    await expect(page.getByRole('columnheader', { name: '手机' })).toHaveCount(0);

    // 恢复默认，避免污染后续用例
    await page.getByRole('button', { name: '列设置' }).click();
    await page.locator('.MuiPopover-root').getByRole('button', { name: '恢复默认' }).click();
    await expect(page.getByRole('columnheader', { name: '手机' })).toBeVisible();
  });

  test('树形表格可展开子节点', async ({ page }) => {
    await page.goto('/Admin/Menu');
    // 默认展开有子节点的根，先收起再展开验证交互
    const collapse = page.getByRole('button', { name: '收起' }).first();
    await expect(collapse).toBeVisible({ timeout: 20_000 });
    const expandedRows = await page.getByRole('row').count();
    await collapse.click();
    await expect.poll(() => page.getByRole('row').count()).toBeLessThan(expandedRows);
    const expand = page.getByRole('button', { name: '展开' }).first();
    await expect(expand).toBeVisible();
    await expand.click();
    await expect.poll(() => page.getByRole('row').count()).toBeGreaterThanOrEqual(expandedRows);
  });

  test('高级菜单包含导出、导入与开发操作', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.getByRole('button', { name: '高级' }).click();
    await expect(page.getByRole('menuitem', { name: '导出 Excel' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: '导出 CSV' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: '导入文件' })).toBeVisible();
    // 开发模式 + 系统管理员才显示
    await expect(page.getByRole('menuitem', { name: '备份', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: '清空数据表' })).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('表格/图表视图可切换', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.getByRole('button', { name: '图表', exact: true }).click();
    await expect(page.getByText('暂无图表').or(page.locator('canvas').first())).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: '表格', exact: true }).click();
    await expect(page.getByRole('columnheader', { name: /名称/ })).toBeVisible();
  });

  test('导出 CSV 携带令牌下载文件', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.getByRole('button', { name: '高级' }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: '导出 CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.csv$/i);
  });

  test('导出 Zip 触发 zip 下载', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.getByRole('button', { name: '高级' }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: '导出 Zip' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.zip$/i);
  });

  test('导入 Zip（内含 Csv）新增用户并落库', async ({ page }) => {
    await page.goto('/Admin/User');
    const name = `e2e-zip-${Date.now()}`;
    // 显式主键，避免 Merge 命中已有行
    const id = 9_700_000 + (Date.now() % 90_000);
    const csv = `Id,Name,DisplayName,Password\n${id},${name},Zip导入,admin123\n`;

    await page.getByRole('button', { name: '高级' }).click();
    await page.getByRole('menuitem', { name: '导入文件' }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'users.zip',
      mimeType: 'application/zip',
      buffer: buildZip([{ name: 'users.csv', content: csv }]),
    });

    // C-07：Zip 自动解包导入，结果弹窗给出汇总
    const dialog = page.getByRole('dialog').filter({ hasText: '导入结果' });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(dialog.getByText(/成功/)).toBeVisible();
    await dialog.getByRole('button', { name: /确定|关闭/ }).click();

    // 落库校验：按关键字查接口确认新行存在
    const res = await page.request.get(`/api/Admin/User?q=${encodeURIComponent(name)}`);
    expect(res.ok()).toBeTruthy();
    expect(JSON.stringify(await res.json())).toContain('Zip导入');

    // 用例内清理
    await page.request.delete(`/api/Admin/User?q=${encodeURIComponent(name)}`);
  });
});
