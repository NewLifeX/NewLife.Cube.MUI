import { expect, test } from '@playwright/test';

/**
 * 登录页租户上下文（A-09 / A-11）。
 *
 * 仅模拟 LoginConfig 与 Site，不实际登录；验证提示条、切换后品牌与配置刷新、非法租户提示。
 */
test.describe('登录页租户切换', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  const configs: Record<string, Record<string, unknown>> = {
    alpha: {
      enableTenant: true,
      loginShowTenant: true,
      loginTenantSwitch: true,
      code: 'alpha',
      tenantName: '甲租户',
      login: { password: true, sms: false, mail: false },
      register: { enabled: false },
      oauth: [],
      tenants: [
        { id: 2, code: 'alpha', name: '甲租户' },
        { id: 3, code: 'beta', name: '乙租户' },
      ],
    },
    beta: {
      enableTenant: true,
      loginShowTenant: true,
      loginTenantSwitch: true,
      code: 'beta',
      tenantName: '乙租户',
      login: { password: true, sms: false, mail: false },
      register: { enabled: false },
      oauth: [],
      tenants: [
        { id: 2, code: 'alpha', name: '甲租户' },
        { id: 3, code: 'beta', name: '乙租户' },
      ],
    },
  };
  const sites: Record<string, Record<string, unknown>> = {
    alpha: { name: '甲站点', copyright: '甲站点版权' },
    beta: { name: '乙站点', copyright: '乙站点版权' },
  };

  test('展示当前租户，切换后刷新登录配置与品牌', async ({ page }) => {
    await page.route('**/Auth/LoginConfig*', async (route) => {
      const tenant = new URL(route.request().url()).searchParams.get('tenant') || 'alpha';
      const data = configs[tenant];
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(data ? { code: 0, data } : { code: 1, message: '租户不存在或已停用' }),
      });
    });
    await page.route('**/Cube/Site*', async (route) => {
      const tenant = new URL(route.request().url()).searchParams.get('tenant') || 'alpha';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, data: sites[tenant] || sites.alpha }),
      });
    });

    await page.goto('/login');
    const context = page.getByTestId('login-tenant-context');
    await expect(context).toBeVisible({ timeout: 15_000 });
    await expect(context).toContainText('正在登录：甲租户');
    await expect(page.getByText('甲站点').first()).toBeVisible();

    await page.getByTestId('login-tenant-switch').click();
    await page.getByRole('option', { name: '乙租户' }).click();
    await expect(context).toContainText('正在登录：乙租户', { timeout: 15_000 });
    await expect(page.getByText('乙站点').first()).toBeVisible();
    await expect(page.getByText('甲站点')).toHaveCount(0);
    // 换租户只更新配置与品牌，不把匿名用户带离登录页
    await expect(page).toHaveURL(/\/login$/);
  });

  test('非法租户显示明确错误', async ({ page }) => {
    await page.route('**/Auth/LoginConfig*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 1, message: '租户不存在或已停用' }),
      }),
    );
    await page.route('**/Cube/Site*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, data: { name: '魔方' } }),
      }),
    );
    await page.goto('/login?tenant=missing');
    await expect(page.getByTestId('login-config-error')).toContainText('租户不存在或已停用', { timeout: 15_000 });
    await expect(page.getByTestId('login-tenant-context')).toHaveCount(0);
  });
});
