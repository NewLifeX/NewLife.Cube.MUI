/**
 * SPA-12 我的租户页面隔离验证（Playwright + 全量接口 mock）。
 *
 * 不启动真实 .NET 后端、不访问数据库或外网：/Auth、/Cube、/Notify 等接口全部由
 * page.route 截获。mock 使用真实 HttpOnly 租户 Cookie，并通过 allHeaders 读取 Cookie，
 * 按后端 X-Tenant 头 > X-Tenant-Id 头 > 查询参数 > Cookie 的优先级解析当前租户。
 *
 * 运行：E2E_MOCK_BASE_URL=http://127.0.0.1:<port> playwright test -c playwright.mock.config.ts
 */
import { expect, test, type Page, type Request, type Route } from '@playwright/test';
import { abortForeignOrigin, foreignRequests } from './mock-guard';

test.beforeEach(() => {
  foreignRequests.length = 0;
});

test.afterEach(() => {
  expect(foreignRequests, `越界请求: ${foreignRequests.join(' | ')}`).toEqual([]);
});

interface SwitchCall {
  url: string;
  method: string;
  postData: string | null;
  headers: Record<string, string>;
}

interface ResolvedRequest {
  path: string;
  tenantId: number;
  headerTenant: string;
  headerTenantId: string;
  cookieTenant: string;
}

interface TenantState {
  enableTenant?: boolean;
  isSystemAdmin?: boolean;
  /** 覆盖 /Auth/Info.tenants（默认按 GetSwitchable 计算） */
  infoTenantIds?: number[];
  failSwitch?: boolean;
  failLoad?: boolean;
  http400Switch?: boolean;
  http403Switch?: boolean;
  http401Switch?: boolean;
  business401Switch?: '401' | '4001';
  /** 全局客户端会对 503 弹提示，用来证明租户静默客户端不重复提示 */
  http503Switch?: boolean;
  networkSwitch?: boolean;
  /** 非约定响应，见 MalformedKind */
  malformedSwitch?: 'empty204' | 'emptyBody' | 'html' | 'dataFalse' | 'stringCode';
  malformedTenants?: 'empty204' | 'emptyBody' | 'html' | 'missingFields';
  /** 切换请求挂起，直到 release()，用于并发用例 */
  switchGate?: { promise: Promise<void>; release: () => void };
  resolved?: ResolvedRequest[];
}

interface PrepareOptions {
  initialTenantId?: number;
  token?: string;
}

/** 与后端一致：TenantId-{SysConfig.Current.Name} */
const TENANT_COOKIE = 'TenantId-UserCenter';
const MOCK_HOST = new URL(process.env.E2E_MOCK_BASE_URL || 'http://127.0.0.1').hostname;
const tenantNames = [
  '租户一', '租户二', '租户三', '租户四', '租户五', '租户六', '租户七',
  '租户八', '租户九', '租户十', '租户十一', '租户十二', '租户十三',
];

/** 13 条成员关系：超过常见分页默认的 10 条；第 3 条成员停用但租户启用，第 4 条租户停用 */
const tenantItems = tenantNames.map((name, index) => {
  const tenantId = index + 1;
  return {
    tenantId,
    code: `t${tenantId}`,
    name,
    enable: tenantId !== 3,
    tenantEnable: tenantId !== 4,
    roleNames: tenantId === 3 || tenantId === 4 ? '访客' : '管理员',
    joinTime: `2026-01-${String(tenantId).padStart(2, '0')}T00:00:00`,
  };
});

function fulfillJson(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

/** 非约定响应：204、空体、HTTP 200 HTML 错页、code=0 但 data=false、字符串业务码、/Auth/Tenants 缺必需字段 */
type MalformedKind = 'empty204' | 'emptyBody' | 'html' | 'dataFalse' | 'stringCode' | 'missingFields';

function fulfillMalformed(route: Route, kind: MalformedKind) {
  if (kind === 'empty204') return route.fulfill({ status: 204 });
  if (kind === 'emptyBody') return route.fulfill({ status: 200, contentType: 'application/json', body: '' });
  if (kind === 'html') return route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Bad Gateway</body></html>' });
  if (kind === 'stringCode') return fulfillJson(route, { code: '401', message: '字符串码错误消息' });
  if (kind === 'missingFields') return fulfillJson(route, { code: 0, data: { enableTenant: true, items: [] } });
  return fulfillJson(route, { code: 0, data: false, message: 'ok' });
}

function cookieValue(cookieHeader: string | undefined, name: string): string {
  if (!cookieHeader) return '';
  for (const part of cookieHeader.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return '';
}

function tenantNameById(tenantId: number): string {
  if (tenantId === 0) return '';
  if (tenantId === 99) return '非成员租户';
  return tenantNames[tenantId - 1] || `#${tenantId}`;
}

function tenantCodeById(tenantId: number): string {
  if (tenantId === 0) return '';
  if (tenantId === 99) return 'ext';
  return `t${tenantId}`;
}

/** 与 TenantMembershipHelper 一致：租户启用且（系统管理员或成员启用）才可切换 */
function canSwitch(item: (typeof tenantItems)[number], state: TenantState): boolean {
  return item.tenantEnable !== false && (state.isSystemAdmin !== false || item.enable !== false);
}

/** 模拟 /Auth/Info 的 tenants：后端 GetSwitchable 只返回 canSwitch=true 的租户 */
function switchableTenants(state: TenantState) {
  if (state.infoTenantIds) return tenantItems.filter((item) => state.infoTenantIds!.includes(item.tenantId));
  return tenantItems.filter((item) => canSwitch(item, state));
}

function createGate() {
  let release: () => void = () => {};
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { promise, release };
}

/**
 * 模拟后端租户解析：X-Tenant 头 > X-Tenant-Id 头 > 查询参数 tenantId > Cookie。
 * 必须用 allHeaders，request.headers() 不保证包含 Cookie。
 */
async function resolveTenant(request: Request): Promise<Omit<ResolvedRequest, 'path'>> {
  const headers = await request.allHeaders();
  const headerTenant = (headers['x-tenant'] || '').trim();
  const headerTenantId = (headers['x-tenant-id'] || '').trim();
  const queryTenant = (new URL(request.url()).searchParams.get('tenantId') || '').trim();
  const cookieTenant = cookieValue(headers['cookie'], TENANT_COOKIE);
  if (headerTenant) {
    const hit = tenantItems.find((item) => item.code.toLowerCase() === headerTenant.toLowerCase());
    return { tenantId: hit ? hit.tenantId : -1, headerTenant, headerTenantId, cookieTenant };
  }
  if (headerTenantId) {
    return { tenantId: Number(headerTenantId), headerTenant, headerTenantId, cookieTenant };
  }
  if (queryTenant) {
    return { tenantId: Number(queryTenant), headerTenant, headerTenantId, cookieTenant };
  }
  return { tenantId: cookieTenant ? Number(cookieTenant) : 0, headerTenant, headerTenantId, cookieTenant };
}

async function installMocks(page: Page, state: TenantState, calls: SwitchCall[], loginRequests: string[]) {
  page.on('request', (request) => {
    if (request.isNavigationRequest() && new URL(request.url()).pathname === '/login') loginRequests.push(request.url());
  });

  await page.context().route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    // 越界请求（origin 不等于基址）一律 abort 并记录，用例结束时断言为空
    const foreign = abortForeignOrigin(route);
    if (foreign) return foreign;
    // SPA 页面与静态资源交给前端服务
    if (request.resourceType() === 'document') return route.continue();

    const path = url.pathname;
    if (!/^\/(Auth|Cube|Notify|Sso|Mfa|Ai|Admin|api)\//i.test(path)) return route.continue();

    const resolved = await resolveTenant(request);
    const tenantId = resolved.tenantId;
    const enableTenant = state.enableTenant !== false;
    if (/^\/Auth\/(Info|Tenants)$/i.test(path)) {
      (state.resolved ??= []).push({ path, ...resolved });
    }
    if (/^\/Auth\/Info$/i.test(path)) {
      return fulfillJson(route, {
        code: 0,
        data: {
          id: 1,
          name: 'alice',
          displayName: 'Alice',
          enableTenant,
          tenantId: enableTenant ? tenantId : 0,
          tenantName: enableTenant ? tenantNameById(tenantId) : '',
          tenantCode: enableTenant ? tenantCodeById(tenantId) : '',
          isSystemAdmin: state.isSystemAdmin !== false,
          // 顶栏切换器只应看到后端 GetSwitchable 的结果
          tenants: enableTenant
            ? switchableTenants(state).map((item) => ({ id: item.tenantId, code: item.code, name: item.name }))
            : [],
        },
      });
    }
    if (/^\/Auth\/Tenants$/i.test(path)) {
      if (state.failLoad) return fulfillJson(route, { code: 500, message: '租户列表不可用' });
      if (state.malformedTenants) return fulfillMalformed(route, state.malformedTenants);
      if (!enableTenant) {
        return fulfillJson(route, {
          code: 0,
          data: { enableTenant: false, currentTenantId: 0, tenantMode: 0, isSystemAdmin: state.isSystemAdmin !== false, items: [] },
        });
      }
      return fulfillJson(route, {
        code: 0,
        data: {
          enableTenant: true,
          currentTenantId: tenantId,
          isSystemAdmin: state.isSystemAdmin !== false,
          items: tenantItems.map((item) => ({
            ...item,
            isCurrent: item.tenantId === tenantId,
            canSwitch: canSwitch(item, state),
          })),
        },
      });
    }
    if (/^\/Auth\/SwitchTenant$/i.test(path)) {
      calls.push({ url: request.url(), method: request.method(), postData: request.postData(), headers: await request.allHeaders() });
      if (state.switchGate) await state.switchGate.promise;
      if (state.networkSwitch) return route.abort('failed');
      if (state.malformedSwitch) return fulfillMalformed(route, state.malformedSwitch);
      if (state.http401Switch) return fulfillJson(route, { code: 401, message: '登录已过期' }, 401);
      if (state.business401Switch) return fulfillJson(route, { code: Number(state.business401Switch), message: '登录已过期' });
      if (state.http400Switch) return fulfillJson(route, { code: 400, message: '租户已停用，无法切换' }, 400);
      if (state.http403Switch) return fulfillJson(route, { code: 403, message: '无权切换到该租户' }, 403);
      if (state.http503Switch) return fulfillJson(route, { code: 503, message: '服务器繁忙，请稍后再试' }, 503);
      if (state.failSwitch) return fulfillJson(route, { code: 500, message: '无法切换到该租户' });
      // 真实优先级：X-Tenant > X-Tenant-Id > 查询参数 > Cookie；切换请求上下文取解析结果
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'set-cookie': `${TENANT_COOKIE}=${tenantId}; Path=/; HttpOnly; SameSite=Lax` },
        body: JSON.stringify({ code: 0, data: true, message: 'ok' }),
      });
    }
    if (/^\/Cube\/MenuTree$/i.test(path)) return fulfillJson(route, { code: 0, data: [] });
    if (/^\/Cube\/Site$/i.test(path)) {
      return fulfillJson(route, {
        code: 0,
        data: { name: '租户切换 Mock', logo: '', language: 'zh-CN', enableTenant },
      });
    }
    // 其余服务接口（通知、AI、用户资料等）统一返回空数据
    return fulfillJson(route, { code: 0, data: null });
  });
}

async function prepare(page: Page, state: TenantState, calls: SwitchCall[], options: PrepareOptions = {}) {
  const loginRequests: string[] = [];
  const initialTenantId = options.initialTenantId ?? 1;
  await page.context().addCookies([
    { name: TENANT_COOKIE, value: String(initialTenantId), domain: MOCK_HOST, path: '/', httpOnly: true, sameSite: 'Lax' },
    { name: 'token', value: options.token ?? 'e2e-token', domain: MOCK_HOST, path: '/', httpOnly: false, sameSite: 'Lax' },
  ]);
  await page.addInitScript(() => localStorage.setItem('cube-language', 'zh-CN'));
  await installMocks(page, state, calls, loginRequests);
  return loginRequests;
}

function tenantRow(page: Page, tenantId: number) {
  return page.getByTestId(`tenant-row-${tenantId}`);
}

function switchButton(page: Page, tenantId: number) {
  return tenantRow(page, tenantId).getByRole('button', { name: '切换租户' });
}

function expectSwitchRequest(call: SwitchCall | undefined, tenantId: number) {
  expect(call).toBeTruthy();
  const url = new URL(call!.url);
  expect(call!.method).toBe('POST');
  expect(url.pathname).toBe('/Auth/SwitchTenant');
  expect(url.searchParams.get('tenantId')).toBe(String(tenantId));
  expect([...url.searchParams.keys()]).toEqual(['tenantId']);
  expect(call!.postData ?? '').toBe('');
  // 旧租户头必须被清空，不能覆盖查询参数与新的租户 Cookie
  expect(call!.headers['x-tenant'] ?? '').toBe('');
  expect(call!.headers['x-tenant-id'] ?? '').toBe('');
}

async function tenantCookie(page: Page) {
  const cookies = await page.context().cookies();
  return cookies.find((item) => item.name === TENANT_COOKIE);
}

async function expectUnauthorizedRedirect(page: Page, loginRequests: string[]) {
  await expect
    .poll(() => {
      const url = new URL(page.url());
      return `${url.pathname}|${url.searchParams.get('redirect')}`;
    })
    .toBe('/login|/profile/tenants');
  const cookies = await page.context().cookies();
  expect(cookies.find((item) => item.name === 'token')?.value ?? '').toBe('');
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
  expect(loginRequests).toHaveLength(1);
}

async function switchFromTopbar(page: Page, tenantId: number) {
  await page.getByTestId('tenant-switch').click();
  await page.getByTestId(`tenant-option-${tenantId}`).click();
}

const toasts = (page: Page) => page.locator('.MuiSnackbar-root');

/** 标记当前文档，用于判断页面是否被整页刷新 */
async function markDocument(page: Page) {
  await page.evaluate(() => ((window as unknown as { __docMark?: number }).__docMark = 1));
}

async function expectNotReloaded(page: Page) {
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as unknown as { __docMark?: number }).__docMark)).toBe(1);
}

/** 页面内联错误：只出现一次，且不产生全局 toast */
async function expectInlineErrorOnce(page: Page, message: string) {
  const inline = page.getByTestId('tenant-switch-error');
  await expect(inline).toBeVisible({ timeout: 10_000 });
  await expect(inline).toContainText(message);
  await page.waitForTimeout(500);
  await expect(page.getByText(message)).toHaveCount(1);
  await expect(toasts(page)).toHaveCount(0);
}

/** 顶栏错误：只出现一次全局 toast，且页面内无重复内联提示 */
async function expectToastOnce(page: Page, message: string) {
  await expect(toasts(page).getByText(message)).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(500);
  await expect(page.getByText(message)).toHaveCount(1);
  await expect(toasts(page)).toHaveCount(1);
  await expect(page.getByTestId('tenant-switch-error')).toHaveCount(0);
}

test('展示全部 13 条成员关系，超过 10 条仍可见可操作', async ({ page }) => {
  const state: TenantState = {};
  await prepare(page, state, []);

  await page.goto('/profile/tenants');
  await expect(page.getByRole('heading', { name: '我的租户' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid^="tenant-row-"]')).toHaveCount(13);
  await expect(tenantRow(page, 13).getByText('租户十三', { exact: true })).toBeVisible();
  await expect(switchButton(page, 13)).toBeVisible();

  const currentRow = tenantRow(page, 1);
  await expect(currentRow.getByText('当前租户')).toBeVisible();
  await expect(currentRow.getByRole('button', { name: '切换租户' })).toHaveCount(0);

  // 系统管理员：成员关系停用但租户启用，仍可切换
  const disabledMembership = tenantRow(page, 3);
  await expect(disabledMembership.getByText('已停用', { exact: true })).toBeVisible();
  await expect(disabledMembership.getByText('成员关系已停用')).toBeVisible();
  await expect(switchButton(page, 3)).toBeVisible();

  // 租户停用：不可切换
  const disabledTenant = tenantRow(page, 4);
  await expect(disabledTenant.getByText('已停用', { exact: true })).toBeVisible();
  await expect(disabledTenant.getByText('租户已停用')).toBeVisible();
  await expect(disabledTenant.getByText('不可切换')).toBeVisible();
  await expect(switchButton(page, 4)).toHaveCount(0);

  // 角色与加入时间
  await expect(tenantRow(page, 2).getByText('管理员')).toBeVisible();
  await expect(tenantRow(page, 2).getByText('2026-01-02')).toBeVisible();
});

test('普通成员：成员关系停用的租户以后端 canSwitch 为准，不可切换', async ({ page }) => {
  const state: TenantState = { isSystemAdmin: false };
  await prepare(page, state, []);

  await page.goto('/profile/tenants');
  await expect(tenantRow(page, 3)).toBeVisible({ timeout: 15_000 });
  await expect(tenantRow(page, 3).getByText('不可切换')).toBeVisible();
  await expect(switchButton(page, 3)).toHaveCount(0);
  await expect(switchButton(page, 2)).toBeVisible();
  await expect(page.getByTestId('tenant-admin-console')).toHaveCount(0);
});

test('/Auth/Info 的 tenants 模拟 GetSwitchable：只含可切换租户', async ({ page }) => {
  const state: TenantState = { isSystemAdmin: true };
  await prepare(page, state, []);

  await page.goto('/profile/tenants');
  await page.getByTestId('tenant-switch').click();
  // 系统管理员：成员停用但租户启用的租户三在 GetSwitchable 中；租户停用的租户四不在
  await expect(page.getByTestId('tenant-option-3')).toBeVisible();
  await expect(page.getByTestId('tenant-option-4')).toHaveCount(0);
});

test('用户菜单可进入我的租户', async ({ page }) => {
  await prepare(page, {}, []);

  await page.goto('/home');
  await page.getByRole('button', { name: '用户', exact: true }).click();
  await page.getByTestId('user-menu-tenants').click();
  await expect(page).toHaveURL(/\/profile\/tenants$/);
  await expect(page.getByTestId('tenant-table')).toBeVisible({ timeout: 15_000 });
});

test('第 13 条成员关系可切换，证明前端不分页截断', async ({ page }) => {
  const state: TenantState = {};
  const calls: SwitchCall[] = [];
  await prepare(page, state, calls);

  await page.goto('/profile/tenants');
  await expect(switchButton(page, 13)).toBeVisible({ timeout: 15_000 });

  const switchResponse = page.waitForResponse((response) => response.url().includes('/Auth/SwitchTenant'));
  await switchButton(page, 13).click();
  await switchResponse;

  expectSwitchRequest(calls[0], 13);
  expect((await tenantCookie(page))?.value).toBe('13');
  await expect(tenantRow(page, 13).getByText('当前租户')).toBeVisible({ timeout: 15_000 });
  await expect(switchButton(page, 13)).toHaveCount(0);
});

test('系统管理员可切换成员关系停用但租户启用的租户', async ({ page }) => {
  const state: TenantState = { isSystemAdmin: true };
  const calls: SwitchCall[] = [];
  await prepare(page, state, calls);

  await page.goto('/profile/tenants');
  await expect(switchButton(page, 3)).toBeVisible({ timeout: 15_000 });

  const switchResponse = page.waitForResponse((response) => response.url().includes('/Auth/SwitchTenant'));
  await switchButton(page, 3).click();
  await switchResponse;

  expectSwitchRequest(calls[0], 3);
  expect((await tenantCookie(page))?.value).toBe('3');
  await expect(tenantRow(page, 3).getByText('当前租户')).toBeVisible({ timeout: 15_000 });
});

test('租户列表加载失败显示业务消息且不误报未开启多租户', async ({ page }) => {
  const state: TenantState = { failLoad: true };
  await prepare(page, state, []);

  await page.goto('/profile/tenants');
  const error = page.getByTestId('tenant-load-error');
  await expect(error).toContainText('租户列表不可用', { timeout: 15_000 });
  await expect(page.getByText('租户列表不可用')).toHaveCount(1);
  await expect(page.getByText('当前系统未启用多租户')).toHaveCount(0);
  await expect(page.locator('[data-testid^="tenant-row-"]')).toHaveCount(0);
  await expect(toasts(page)).toHaveCount(0);

  state.failLoad = false;
  await error.getByRole('button', { name: '重试' }).click();
  await expect(page.locator('[data-testid^="tenant-row-"]')).toHaveCount(13);
});

test('个人资料页展示当前租户与我的租户摘要', async ({ page }) => {
  await prepare(page, {}, []);

  await page.goto('/profile');
  const summary = page.getByTestId('tenant-summary');
  await expect(summary).toBeVisible({ timeout: 15_000 });
  await expect(summary.getByText('当前租户')).toBeVisible();
  await expect(summary.getByTestId('tenant-summary-current')).toHaveText('租户一');
  const tags = summary.getByTestId('tenant-summary-tags');
  await expect(tags.getByText('租户一', { exact: true })).toBeVisible();
  await expect(tags.getByText('租户二', { exact: true })).toBeVisible();
  await expect(tags.getByText('租户四 · 已停用')).toBeVisible();

  await summary.getByRole('button', { name: '查看全部' }).click();
  await expect(page).toHaveURL(/\/profile\/tenants$/);
});

test('切换成功：POST 查询参数、空请求体、不含租户头、写入新 HttpOnly Cookie 并刷新读取', async ({ page }) => {
  // 初始 Cookie=3，切换到租户二；刷新后的 mock 按请求里的 Cookie 解析
  const state: TenantState = {};
  const calls: SwitchCall[] = [];
  await prepare(page, state, calls, { initialTenantId: 3 });

  await page.goto('/profile/tenants');
  await expect(tenantRow(page, 3).getByText('当前租户')).toBeVisible({ timeout: 15_000 });
  const before = await tenantCookie(page);
  expect(before?.value).toBe('3');
  expect(before?.domain).toBe(MOCK_HOST);
  await expect(switchButton(page, 2)).toBeVisible();

  const switchResponse = page.waitForResponse((response) => response.url().includes('/Auth/SwitchTenant'));
  await switchButton(page, 2).click();
  await switchResponse;

  expectSwitchRequest(calls[0], 2);
  expect(calls[0].headers['authorization']).toBe('Bearer e2e-token');
  const cookie = await tenantCookie(page);
  expect(cookie?.value).toBe('2');
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.domain).toBe(MOCK_HOST);
  await expect(tenantRow(page, 2).getByText('当前租户')).toBeVisible({ timeout: 15_000 });
  await expect(switchButton(page, 2)).toHaveCount(0);

  // 刷新后的 mock 实际按 Cookie=2 解析，而不是只看浏览器 context 里的 Cookie
  const after = state.resolved?.filter((item) => item.path === '/Auth/Tenants').at(-1);
  expect(after?.tenantId).toBe(2);
  expect(after?.cookieTenant).toBe('2');
  expect(after?.headerTenant).toBe('');
  expect(after?.headerTenantId).toBe('');
  // 皮肤自身从不写租户头：所有解析记录里都没有非空的 X-Tenant / X-Tenant-Id
  expect(state.resolved?.every((item) => item.headerTenant === '' && item.headerTenantId === '')).toBe(true);
  expect(calls).toHaveLength(1);
});

test('顶栏切换成功：请求不含租户头，Cookie 写成新租户', async ({ page }) => {
  const state: TenantState = {};
  const calls: SwitchCall[] = [];
  await prepare(page, state, calls, { initialTenantId: 1 });

  await page.goto('/profile/tenants');
  await expect(page.getByTestId('tenant-switch')).toBeVisible({ timeout: 15_000 });

  const switchResponse = page.waitForResponse((response) => response.url().includes('/Auth/SwitchTenant'));
  await switchFromTopbar(page, 2);
  await switchResponse;

  expectSwitchRequest(calls[0], 2);
  expect((await tenantCookie(page))?.value).toBe('2');
  await expect(tenantRow(page, 2).getByText('当前租户')).toBeVisible({ timeout: 15_000 });
  expect(calls).toHaveLength(1);
});

test('业务错误只在本页内联提示一次，保留真实 message', async ({ page }) => {
  const state: TenantState = { failSwitch: true };
  const calls: SwitchCall[] = [];
  await prepare(page, state, calls);

  await page.goto('/profile/tenants');
  await expect(switchButton(page, 2)).toBeVisible({ timeout: 15_000 });
  await switchButton(page, 2).click();

  await expectInlineErrorOnce(page, '无法切换到该租户');
  expectSwitchRequest(calls[0], 2);
  await expect(tenantRow(page, 2).getByText('当前租户')).toHaveCount(0);
  await expect(switchButton(page, 2)).toBeEnabled();
});

for (const [title, flag, message] of [
  ['HTTP 400 租户已停用', 'http400Switch', '租户已停用，无法切换'],
  ['HTTP 403', 'http403Switch', '无权切换到该租户'],
  ['HTTP 503', 'http503Switch', '服务器繁忙，请稍后再试'],
] as const) {
  test(`${title}：页面只提示一次保留后端 message`, async ({ page }) => {
    const state: TenantState = { [flag]: true };
    const calls: SwitchCall[] = [];
    await prepare(page, state, calls);

    await page.goto('/profile/tenants');
    await expect(switchButton(page, 2)).toBeVisible({ timeout: 15_000 });
    await switchButton(page, 2).click();

    await expectInlineErrorOnce(page, message);
    expectSwitchRequest(calls[0], 2);
  });

  test(`顶栏 ${title}：只提示一次保留后端 message`, async ({ page }) => {
    const state: TenantState = { [flag]: true };
    const calls: SwitchCall[] = [];
    await prepare(page, state, calls);

    await page.goto('/profile/tenants');
    await expect(page.getByTestId('tenant-switch')).toBeVisible({ timeout: 15_000 });
    await switchFromTopbar(page, 2);

    await expectToastOnce(page, message);
    expectSwitchRequest(calls[0], 2);
  });
}

test('网络错误：页面只提示一次使用本地兜底文案', async ({ page }) => {
  const state: TenantState = { networkSwitch: true };
  await prepare(page, state, []);

  await page.goto('/profile/tenants');
  await expect(switchButton(page, 2)).toBeVisible({ timeout: 15_000 });
  await switchButton(page, 2).click();

  await expectInlineErrorOnce(page, '切换租户失败');
});

test('顶栏网络错误：只提示一次使用本地兜底文案', async ({ page }) => {
  const state: TenantState = { networkSwitch: true };
  await prepare(page, state, []);

  await page.goto('/profile/tenants');
  await expect(page.getByTestId('tenant-switch')).toBeVisible({ timeout: 15_000 });
  await switchFromTopbar(page, 2);

  await expectToastOnce(page, '切换租户失败');
});

for (const [title, flag] of [
  ['HTTP 401', 'http401Switch'],
  ['业务码 401', 'business401Switch'],
] as const) {
  test(`租户${title}：沿用全局行为，清 token、单次跳转登录并保留原地址`, async ({ page }) => {
    const state: TenantState = flag === 'http401Switch' ? { http401Switch: true } : { business401Switch: '401' };
    const calls: SwitchCall[] = [];
    const loginRequests = await prepare(page, state, calls);

    await page.goto('/profile/tenants');
    await expect(switchButton(page, 2)).toBeVisible({ timeout: 15_000 });
    await switchButton(page, 2).click();

    await expectUnauthorizedRedirect(page, loginRequests);
    expectSwitchRequest(calls[0], 2);
    expect(calls[0].headers['authorization']).toBe('Bearer e2e-token');
  });
}

test('租户业务码 4001：沿用全局行为，清 token、单次跳转登录并保留原地址', async ({ page }) => {
  const state: TenantState = { business401Switch: '4001' };
  const calls: SwitchCall[] = [];
  const loginRequests = await prepare(page, state, calls);

  await page.goto('/profile/tenants');
  await expect(switchButton(page, 2)).toBeVisible({ timeout: 15_000 });
  await switchButton(page, 2).click();

  await expectUnauthorizedRedirect(page, loginRequests);
  expectSwitchRequest(calls[0], 2);
});

test('顶栏租户 HTTP 401：沿用全局行为，清 token、单次跳转登录并保留原地址', async ({ page }) => {
  const state: TenantState = { http401Switch: true };
  const calls: SwitchCall[] = [];
  const loginRequests = await prepare(page, state, calls);

  await page.goto('/profile/tenants');
  await expect(page.getByTestId('tenant-switch')).toBeVisible({ timeout: 15_000 });
  await switchFromTopbar(page, 2);

  await expectUnauthorizedRedirect(page, loginRequests);
  expectSwitchRequest(calls[0], 2);
});

test('系统管理员进入非成员租户时当前名称来自 /Auth/Info tenantName', async ({ page }) => {
  const state: TenantState = { isSystemAdmin: true };
  await prepare(page, state, [], { initialTenantId: 99 });

  await page.goto('/profile/tenants');
  const current = page.getByTestId('tenant-current');
  await expect(current.getByText('非成员租户')).toBeVisible({ timeout: 15_000 });
  await expect(current.getByText('ext')).toBeVisible();
  await expect(page.getByTestId('tenant-admin-console')).toBeVisible();

  await page.goto('/profile');
  await expect(page.getByTestId('tenant-summary-current')).toHaveText('非成员租户', { timeout: 15_000 });
});

test('系统管理员返回管理后台：tenantId=0 原样下发并读取 Cookie=0', async ({ page }) => {
  const state: TenantState = { isSystemAdmin: true };
  const calls: SwitchCall[] = [];
  await prepare(page, state, calls, { initialTenantId: 2 });

  await page.goto('/profile/tenants');
  const consoleButton = page.getByRole('button', { name: '返回管理后台' });
  await expect(consoleButton).toBeVisible({ timeout: 15_000 });

  const switchResponse = page.waitForResponse((response) => response.url().includes('/Auth/SwitchTenant'));
  await consoleButton.click();
  await switchResponse;

  expectSwitchRequest(calls[0], 0);
  const cookie = await tenantCookie(page);
  expect(cookie?.value).toBe('0');
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.domain).toBe(MOCK_HOST);
  await expect(page.getByRole('button', { name: '返回管理后台' })).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('tenant-current').getByText('系统管理后台')).toBeVisible();
  const after = state.resolved?.filter((item) => item.path === '/Auth/Tenants').at(-1);
  expect(after?.tenantId).toBe(0);
  expect(after?.cookieTenant).toBe('0');
});

test('未开启多租户：页面友好提示，摘要与用户菜单入口不出现', async ({ page }) => {
  const state: TenantState = { enableTenant: false };
  await prepare(page, state, []);

  await page.goto('/profile/tenants');
  await expect(page.getByTestId('tenant-disabled')).toContainText('当前系统未启用多租户', { timeout: 15_000 });
  await expect(page.getByTestId('tenant-table')).toHaveCount(0);
  await expect(toasts(page)).toHaveCount(0);

  await page.getByRole('button', { name: '用户', exact: true }).click();
  await expect(page.getByTestId('user-menu-tenants')).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: '个人资料' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('tenant-summary')).toHaveCount(0);
});

const malformedKinds = [
  ['HTTP 204 无响应体', 'empty204'],
  ['HTTP 200 空体', 'emptyBody'],
  ['HTTP 200 HTML 错页', 'html'],
  ['code=0 但 data=false', 'dataFalse'],
] as const;

for (const [title, kind] of malformedKinds) {
  test(`切换响应为${title}：按失败处理，页面只提示一次且不刷新`, async ({ page }) => {
    const state: TenantState = { malformedSwitch: kind };
    const calls: SwitchCall[] = [];
    await prepare(page, state, calls);

    await page.goto('/profile/tenants');
    await expect(switchButton(page, 2)).toBeVisible({ timeout: 15_000 });
    await markDocument(page);
    await switchButton(page, 2).click();

    await expectInlineErrorOnce(page, '切换租户失败');
    expectSwitchRequest(calls[0], 2);
    await expectNotReloaded(page);
    expect(calls).toHaveLength(1);
    await expect(tenantRow(page, 2).getByText('当前租户')).toHaveCount(0);
    await expect(switchButton(page, 2)).toBeEnabled();
  });

  test(`顶栏切换响应为${title}：按失败处理，只提示一次且不刷新`, async ({ page }) => {
    const state: TenantState = { malformedSwitch: kind };
    const calls: SwitchCall[] = [];
    await prepare(page, state, calls);

    await page.goto('/profile/tenants');
    await expect(page.getByTestId('tenant-switch')).toBeVisible({ timeout: 15_000 });
    await markDocument(page);
    await switchFromTopbar(page, 2);

    await expectToastOnce(page, '切换租户失败');
    expectSwitchRequest(calls[0], 2);
    await expectNotReloaded(page);
    expect(calls).toHaveLength(1);
  });
}

for (const [title, kind] of [
  ['HTTP 204 无响应体', 'empty204'],
  ['HTTP 200 空体', 'emptyBody'],
  ['HTTP 200 HTML 错页', 'html'],
  ['缺少 currentTenantId/isSystemAdmin 必需字段', 'missingFields'],
] as const) {
  test(`租户列表响应为${title}：显示加载失败，不误报未开启多租户`, async ({ page }) => {
    const state: TenantState = { malformedTenants: kind };
    await prepare(page, state, []);

    await page.goto('/profile/tenants');
    await expect(page.getByTestId('tenant-load-error')).toContainText('加载租户失败', { timeout: 15_000 });
    await expect(page.getByText('当前系统未启用多租户')).toHaveCount(0);
    await expect(page.getByTestId('tenant-table')).toHaveCount(0);
    await expect(toasts(page)).toHaveCount(0);
  });
}

test('字符串业务码 "401"：不走全局未授权跳转，页内显示一次后端消息且不刷新', async ({ page }) => {
  const state: TenantState = { malformedSwitch: 'stringCode' };
  const calls: SwitchCall[] = [];
  const loginRequests = await prepare(page, state, calls);

  await page.goto('/profile/tenants');
  await expect(switchButton(page, 2)).toBeVisible({ timeout: 15_000 });
  await markDocument(page);
  await switchButton(page, 2).click();

  await expectInlineErrorOnce(page, '字符串码错误消息');
  expectSwitchRequest(calls[0], 2);
  await expectNotReloaded(page);
  expect(loginRequests).toHaveLength(0);
  expect(new URL(page.url()).pathname).toBe('/profile/tenants');
});

test('字符串业务码 "401"：顶栏只提示一次后端消息', async ({ page }) => {
  const state: TenantState = { malformedSwitch: 'stringCode' };
  const calls: SwitchCall[] = [];
  const loginRequests = await prepare(page, state, calls);

  await page.goto('/profile/tenants');
  await expect(page.getByTestId('tenant-switch')).toBeVisible({ timeout: 15_000 });
  await switchFromTopbar(page, 2);

  await expectToastOnce(page, '字符串码错误消息');
  expect(loginRequests).toHaveLength(0);
});

test('顶栏切换器：管理员在管理后台且只有一个可切换目标时仍显示，可切换', async ({ page }) => {
  const state: TenantState = { isSystemAdmin: true, infoTenantIds: [1] };
  const calls: SwitchCall[] = [];
  await prepare(page, state, calls, { initialTenantId: 0 });

  await page.goto('/profile/tenants');
  await expect(page.getByTestId('tenant-switch')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('tenant-switch').click();
  await expect(page.getByTestId('tenant-option-1')).toBeVisible();
  await expect(page.getByTestId('tenant-admin-option')).toHaveCount(0);

  await page.getByTestId('tenant-option-1').click();
  await expect.poll(() => calls.length).toBe(1);
  expectSwitchRequest(calls[0], 1);
  await expect.poll(async () => (await tenantCookie(page))?.value).toBe('1');
});

test('顶栏切换器：管理员在租户内（可切换目标只有当前租户）提供返回管理后台 tenantId=0', async ({ page }) => {
  const state: TenantState = { isSystemAdmin: true, infoTenantIds: [2] };
  const calls: SwitchCall[] = [];
  await prepare(page, state, calls, { initialTenantId: 2 });

  await page.goto('/profile/tenants');
  await expect(page.getByTestId('tenant-switch')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('tenant-switch').click();
  await expect(page.getByTestId('tenant-admin-option')).toBeVisible();

  const switchResponse = page.waitForResponse((response) => response.url().includes('/Auth/SwitchTenant'));
  await page.getByTestId('tenant-admin-option').click();
  await switchResponse;

  expectSwitchRequest(calls[0], 0);
  expect((await tenantCookie(page))?.value).toBe('0');
  await expect(page.getByTestId('tenant-current').getByText('系统管理后台')).toBeVisible({ timeout: 15_000 });
  expect(calls).toHaveLength(1);
});

test('顶栏切换器：管理员进入非成员租户时显示可切换目标与返回管理后台', async ({ page }) => {
  const state: TenantState = { isSystemAdmin: true, infoTenantIds: [1] };
  await prepare(page, state, [], { initialTenantId: 99 });

  await page.goto('/profile/tenants');
  await expect(page.getByTestId('tenant-switch')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('tenant-switch').click();
  await expect(page.getByTestId('tenant-option-1')).toBeVisible();
  await expect(page.getByTestId('tenant-admin-option')).toBeVisible();
});

test('顶栏切换器：普通成员只有当前租户时隐藏', async ({ page }) => {
  const state: TenantState = { isSystemAdmin: false, infoTenantIds: [1] };
  await prepare(page, state, [], { initialTenantId: 1 });

  await page.goto('/profile/tenants');
  await expect(tenantRow(page, 1)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('tenant-switch')).toHaveCount(0);
});

test('并发：我的租户页切换进行中，页面与顶栏所有切换入口禁用，重复调用被拒绝', async ({ page }) => {
  const gate = createGate();
  const state: TenantState = { isSystemAdmin: true, switchGate: gate };
  const calls: SwitchCall[] = [];
  await prepare(page, state, calls, { initialTenantId: 2 });

  await page.goto('/profile/tenants');
  await expect(switchButton(page, 3)).toBeVisible({ timeout: 15_000 });
  await switchButton(page, 3).click();
  await expect.poll(() => calls.length).toBe(1);

  // 页面内所有切换入口禁用，包括返回管理后台
  await expect(switchButton(page, 5)).toBeDisabled();
  await expect(switchButton(page, 13)).toBeDisabled();
  await expect(page.getByTestId('tenant-admin-console')).toBeDisabled();
  // 顶栏入口同样禁用；强行派发点击也不会发出第二个请求
  await page.getByTestId('tenant-switch').click();
  await expect(page.getByTestId('tenant-option-5')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId('tenant-admin-option')).toHaveAttribute('aria-disabled', 'true');
  await page.getByTestId('tenant-option-5').dispatchEvent('click');
  await page.getByTestId('tenant-admin-option').dispatchEvent('click');
  await page.waitForTimeout(400);
  expect(calls).toHaveLength(1);
  await expect(toasts(page)).toHaveCount(0);

  state.switchGate = undefined;
  gate.release();
  await expect.poll(async () => (await tenantCookie(page))?.value).toBe('3');
  await expect(tenantRow(page, 3).getByText('当前租户')).toBeVisible({ timeout: 15_000 });
  expect(calls).toHaveLength(1);
});

test('并发：顶栏切换进行中，我的租户页所有切换入口禁用', async ({ page }) => {
  const gate = createGate();
  const state: TenantState = { isSystemAdmin: true, switchGate: gate };
  const calls: SwitchCall[] = [];
  await prepare(page, state, calls, { initialTenantId: 2 });

  await page.goto('/profile/tenants');
  await expect(page.getByTestId('tenant-switch')).toBeVisible({ timeout: 15_000 });
  await switchFromTopbar(page, 3);
  await expect.poll(() => calls.length).toBe(1);

  await expect(switchButton(page, 5)).toBeDisabled();
  await expect(switchButton(page, 13)).toBeDisabled();
  await expect(page.getByTestId('tenant-admin-console')).toBeDisabled();
  await page.getByTestId('tenant-switch').click();
  await expect(page.getByTestId('tenant-option-5')).toHaveAttribute('aria-disabled', 'true');
  await page.getByTestId('tenant-option-5').dispatchEvent('click');
  await page.waitForTimeout(400);
  expect(calls).toHaveLength(1);

  state.switchGate = undefined;
  gate.release();
  await expect.poll(async () => (await tenantCookie(page))?.value).toBe('3');
  expect(calls).toHaveLength(1);
});

test('路径带尾斜杠：标题、标签与面包屑仍为“我的租户”', async ({ page }) => {
  await prepare(page, {}, []);

  await page.goto('/profile/tenants/');
  await expect(page.getByRole('heading', { name: '我的租户' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.MuiBreadcrumbs-root').getByText('我的租户', { exact: true })).toBeVisible();
  await expect(page.locator('.MuiBreadcrumbs-root').getByText('个人资料', { exact: true })).toBeVisible();
  await expect(page.getByTestId('page-tabs').getByText('我的租户', { exact: true })).toBeVisible();
});
