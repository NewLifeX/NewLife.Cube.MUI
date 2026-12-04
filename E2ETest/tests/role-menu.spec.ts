import { expect, request, test } from '@playwright/test';
import { login } from './helpers';

/**
 * 角色菜单差异与无权限拦截（B-02 / J-02 / 清单 §6.3）。
 * 用 API 创建“只读用户页”角色 + 账号，登录后验证菜单与按钮差异、越权页面提示。
 */
test.describe('角色菜单与权限拦截', () => {
  test('受限角色只看到授权菜单，列表只读且越权页给出提示', async ({ page, baseURL }) => {
    const context = await request.newContext({ baseURL });
    const loginRes = await context.post('/Auth/Login', { data: { username: 'admin', password: 'admin' } });
    const token = (await loginRes.json()).data.access_token;
    const auth = { Authorization: `bearer ${token}` };

    const suffix = Date.now();
    const roleName = `e2e6-menu-role-${suffix}`;
    const userName = `e2e6-menu-user-${suffix}`;
    let roleId = 0;
    let userId = 0;

    try {
      const meta = await context.get('/api/Admin/User/meta', { headers: auth });
      const menuId = (await meta.json()).data.setting.menuId as number;
      expect(menuId).toBeGreaterThan(0);
      const menuRes = await context.get(`/api/Admin/Menu/${menuId}`, { headers: auth });
      const parentId = (await menuRes.json()).data.parentId as number;
      const permission = parentId > 0 ? `${parentId}#1,${menuId}#1` : `${menuId}#1`;

      const roleRes = await context.post('/api/Admin/Role', {
        headers: auth,
        data: { name: roleName, type: 2, enable: true, permission, dataScope: 0 },
      });
      expect(roleRes.ok()).toBeTruthy();
      roleId = (await roleRes.json()).data.id;

      const userRes = await context.post('/api/Admin/User', {
        headers: auth,
        data: { name: userName, password: 'Test@123', roleId, enable: true },
      });
      expect(userRes.ok()).toBeTruthy();
      userId = (await userRes.json()).data.id;
      expect(userId).toBeGreaterThan(0);

      // 角色实体带缓存：等授权信息对新账号生效后再登录 UI（条件等待，不靠固定 sleep）
      const loginRes = await context.post('/Auth/Login', { data: { username: userName, password: 'Test@123' } });
      const userToken = (await loginRes.json()).data.access_token;
      const userHeaders = { Authorization: `bearer ${userToken}` };
      await expect
        .poll(
          async () => {
            const info = await context.get('/api/Admin/User/Info', { headers: userHeaders });
            return (await info.json()).data?.permission as string;
          },
          { timeout: 20_000 },
        )
        .toContain(`${menuId}#1`);
      await expect
        .poll(
          async () => {
            const tree = await context.get('/Cube/MenuTree', { headers: userHeaders });
            return JSON.stringify(await tree.json());
          },
          { timeout: 20_000 },
        )
        .toContain('/Admin/User');

      await login(page, userName, 'Test@123');
      const sidebar = page.locator('.MuiDrawer-root nav').first();
      await expect(sidebar).toBeVisible({ timeout: 20_000 });
      await expect(sidebar).toContainText('系统管理');
      await sidebar.getByRole('button', { name: '系统管理' }).click();
      await expect(sidebar.getByRole('button', { name: '用户', exact: true })).toBeVisible();
      await expect(sidebar).not.toContainText('角色');
      await expect(sidebar).not.toContainText('部门');

      await page.goto('/Admin/User');
      await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('tbody tr.MuiTableRow-root').first()).toBeVisible();
      await expect(page.getByRole('button', { name: '新增' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: /删除全部/ })).toHaveCount(0);

      await page.goto('/Admin/Role');
      await expect(page.getByText(/需要查看权限|没有访问权限|页面暂不支持/).first()).toBeVisible({ timeout: 20_000 });
      // 越权时后端拒绝列表请求，页面展示空状态而不是数据
      await expect(page.getByText(/没有数据/).first()).toBeVisible();
    } finally {
      if (userId > 0) await context.delete(`/api/Admin/User/${userId}`, { headers: auth });
      if (roleId > 0) await context.delete(`/api/Admin/Role/${roleId}`, { headers: auth });
      await context.dispose();
    }
  });
});
