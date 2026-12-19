import { expect, request, test, type Page } from '@playwright/test';
import { login } from './helpers';

/** 当前登录用户的 /Auth/Info 数据 */
async function currentInfo(page: Page): Promise<{ id: number; isSystemAdmin?: boolean; enableTenant?: boolean }> {
  const res = await page.request.get('/Auth/Info');
  const body = await res.json();
  return body?.data ?? {};
}

test.describe('UserNav 用户导航', () => {
  test('本人账户：资料与账号安全切换，租户页与当前项保持一致', async ({ page }) => {
    await login(page);
    await page.goto('/profile');
    await expect(page.getByTestId('user-nav')).toHaveAttribute('data-kind', 'self');
    await expect(page.getByTestId('user-nav')).toHaveAttribute('aria-label', '用户导航');
    await expect(page.getByTestId('user-nav-profile')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('user-nav-security')).toBeVisible();
    // 演示库未开启多租户：不应出现租户项
    await expect(page.getByTestId('user-nav-tenants')).toHaveCount(0);

    await page.getByTestId('user-nav-security').click();
    await expect(page).toHaveURL(/\/profile\/security$/);
    await expect(page.getByTestId('user-nav-security')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('user-nav-profile')).not.toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('修改密码', { exact: true }).first()).toBeVisible();

    // 已经位于租户页时必须保留「我的租户」，即使多租户开关为 false
    await page.goto('/profile/tenants');
    await expect(page.getByTestId('user-nav-tenants')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('user-nav')).toBeVisible();

    await page.getByTestId('user-nav-profile').click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByTestId('user-nav-profile')).toHaveAttribute('aria-current', 'page');
  });

  test('开启多租户后出现我的租户项并可切换', async ({ page }) => {
    await login(page);
    await page.route('**/Auth/Info', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      if (body?.data) body.data.enableTenant = true;
      await route.fulfill({ response, json: body });
    });
    await page.route('**/Auth/Tenants', async (route) => {
      await route.fulfill({
        json: {
          code: 0,
          data: {
            enableTenant: true,
            currentTenantId: 0,
            tenantMode: 1,
            isSystemAdmin: true,
            items: [
              {
                tenantId: 1,
                code: 'demo',
                name: '演示租户',
                enable: true,
                tenantEnable: true,
                isCurrent: true,
                canSwitch: false,
                roleNames: '管理员',
                joinTime: '2026-01-01T00:00:00',
              },
            ],
          },
        },
      });
    });

    await page.goto('/profile');
    await expect(page.getByTestId('user-nav-tenants')).toBeVisible();
    await page.getByTestId('user-nav-tenants').click();
    await expect(page).toHaveURL(/\/profile\/tenants$/);
    await expect(page.getByTestId('user-nav-tenants')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('演示租户').first()).toBeVisible({ timeout: 20_000 });
  });

  test('管理员用户上下文：六项导航保持目标、SPA 切换且刷新可用', async ({ page }) => {
    await login(page);
    const info = await currentInfo(page);
    expect(info.id).toBeGreaterThan(0);

    // 无关页面与无目标用户列表不显示 UserNav
    await page.goto('/home');
    await expect(page.getByTestId('user-nav')).toHaveCount(0);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('user-nav')).toHaveCount(0);
    await expect(page.locator('.MuiTable-root').first()).toBeVisible({ timeout: 30_000 });

    await page.goto(`/Admin/User/Detail?Id=${info.id}`);
    await expect(page.getByTestId('user-detail')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('user-nav')).toHaveAttribute('data-kind', 'admin');
    await expect(page.getByTestId('user-nav')).toHaveAttribute('aria-label', '用户导航');
    await expect(page.getByTestId('user-nav-detail')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('user-nav-target')).toHaveText('管理员');
    await expect(page.getByTestId('user-nav-context')).toContainText(`ID ${info.id}`);

    // 在同一个 SPA 内切换：window 上打标记，若整页刷新会丢失
    await page.evaluate(() => {
      (window as unknown as { __userNavMarker?: string }).__userNavMarker = 'kept';
    });

    const steps: Array<{ key: string; path: string; api: string }> = [
      { key: 'connects', path: '/Admin/UserConnect', api: '/api/Admin/UserConnect?' },
      { key: 'tokens', path: '/Admin/UserToken', api: '/api/Admin/UserToken?' },
      { key: 'oauth', path: '/Admin/OAuthLog', api: '/api/Admin/OAuthLog?' },
      { key: 'logs', path: '/Admin/Log', api: '/api/Admin/Log?' },
      { key: 'notifications', path: '/Admin/NotificationRecord', api: '/api/Admin/NotificationRecord?' },
    ];

    for (const step of steps) {
      const responsePromise = page.waitForResponse(
        (res) => res.url().includes(step.api) && res.request().method() === 'GET' && res.status() === 200,
        { timeout: 30_000 },
      );
      await page.getByTestId(`user-nav-${step.key}`).click();
      await expect(page).toHaveURL(
        new RegExp(
          `${step.path.replace(/\//g, '\\/')}\\?userId=${info.id}${step.key === 'notifications' ? '&channel=InApp' : ''}$`,
        ),
      );
      const url = new URL(page.url());
      expect(url.pathname.toLowerCase()).toBe(step.path.toLowerCase());
      expect(url.searchParams.get('userId')).toBe(String(info.id));
      if (step.key === 'notifications') expect(url.searchParams.get('channel')).toBe('InApp');
      else expect(url.searchParams.get('channel')).toBeNull();
      await responsePromise;
      await expect(page.getByTestId('user-nav')).toBeVisible();
      await expect(page.getByTestId(`user-nav-${step.key}`)).toHaveAttribute('aria-current', 'page');
      await expect(page.getByTestId('user-nav-target')).toHaveText('管理员');
      await expect(page.locator('.MuiTable-root').first()).toBeVisible({ timeout: 30_000 });
      expect(await page.evaluate(() => (window as unknown as { __userNavMarker?: string }).__userNavMarker)).toBe('kept');
    }

    // 刷新后目标与激活态仍保持
    await page.reload();
    await expect(page.getByTestId('user-nav')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('user-nav-notifications')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('user-nav-target')).toHaveText('管理员');
    expect(page.url()).toContain(`userId=${info.id}`);
    expect(page.url()).toContain('channel=InApp');

    // 从通知记录返回资料详情，激活「资料详情」
    await page.getByTestId('user-nav-detail').click();
    await expect(page).toHaveURL(new RegExp(`/Admin/User/Detail\\?Id=${info.id}$`));
    await expect(page.getByTestId('user-detail')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('user-nav-detail')).toHaveAttribute('aria-current', 'page');

    // Edit 路径也激活资料详情（规范化到实体元数据，不报无元数据）
    await page.goto(`/Admin/User/Edit?Id=${info.id}`);
    await expect(page.getByTestId('user-nav-detail')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.MuiTable-root').first()).toBeVisible({ timeout: 30_000 });
  });

  test('非系统管理员不能生成或切换到他人用户上下文', async ({ page, baseURL }) => {
    const api = await request.newContext({ baseURL });
    const loginRes = await api.post('/Auth/Login', { data: { username: 'admin', password: 'admin' } });
    const token = (await loginRes.json()).data.access_token;
    const auth = { Authorization: `bearer ${token}` };
    const adminInfo = await api.get('/Auth/Info', { headers: auth });
    const adminId = (await adminInfo.json()).data.id as number;
    const suffix = Date.now();
    const userName = `e2e-usernav-${suffix}`;
    let userId = 0;
    try {
      const created = await api.post('/api/Admin/User', {
        headers: auth,
        data: { name: userName, password: 'Test@123', enable: true },
      });
      expect(created.ok()).toBeTruthy();
      userId = (await created.json()).data.id as number;
      expect(userId).toBeGreaterThan(0);

      await login(page, userName, 'Test@123');
      await page.goto('/profile');
      await expect(page.getByTestId('user-nav')).toHaveAttribute('data-kind', 'self');
      await expect(page.getByTestId('user-nav')).not.toContainText('关联账号');

      // 非系统管理员访问带他人 userId 的用户页：不渲染管理员导航，也没有指向他人的链接
      await page.goto(`/Admin/UserConnect?userId=${adminId}`);
      await expect(page.getByTestId('user-nav')).toHaveCount(0);
      await expect(page.locator(`a[href*="userId=${adminId}"]`)).toHaveCount(0);

      // 在本人账户页追加 userId 也不影响上下文
      await page.goto(`/profile?userId=${adminId}`);
      await expect(page.getByTestId('user-nav')).toHaveAttribute('data-kind', 'self');
      await expect(page.locator(`a[href*="userId=${adminId}"]`)).toHaveCount(0);
    } finally {
      if (userId > 0) await api.delete(`/api/Admin/User/${userId}`, { headers: auth }).catch(() => undefined);
      await api.dispose();
    }
  });

  test('手机宽度可横向滚动且无页面级溢出，键盘焦点可操作', async ({ page }) => {
    await login(page);
    const info = await currentInfo(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/Admin/UserConnect?userId=${info.id}`);
    await expect(page.getByTestId('user-nav')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.MuiTable-root').first()).toBeVisible({ timeout: 30_000 });

    const metrics = await page.evaluate(() => {
      const scroll = document.querySelector('[data-testid="user-nav-scroll"]') as HTMLElement | null;
      if (scroll) scroll.scrollLeft = 80;
      return {
        docWidth: document.documentElement.scrollWidth,
        winWidth: window.innerWidth,
        scrollWidth: scroll?.scrollWidth ?? 0,
        clientWidth: scroll?.clientWidth ?? 0,
        scrollLeft: scroll?.scrollLeft ?? 0,
      };
    });
    expect(metrics.docWidth).toBeLessThanOrEqual(metrics.winWidth + 1);
    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);
    expect(metrics.scrollLeft).toBeGreaterThan(0);

    // 焦点从资料详情移到关联账号，Enter 触发客户端路由
    await page.getByTestId('user-nav-detail').focus();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe('user-nav-connects');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/Admin/UserConnect\\?userId=${info.id}$`));
    await expect(page.getByTestId('user-nav-connects')).toHaveAttribute('aria-current', 'page');
    const widthAfter = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth }));
    expect(widthAfter.doc).toBeLessThanOrEqual(widthAfter.win + 1);

    // 普通页面不显示导航
    await page.goto('/home');
    await expect(page.getByTestId('user-nav')).toHaveCount(0);
  });
});
