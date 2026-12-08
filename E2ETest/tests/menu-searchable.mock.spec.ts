/**
 * 菜单搜索 searchable 排除（Playwright + 全量接口 mock）。
 *
 * 仅显式 searchable=false 的菜单不进入 Ctrl+K 搜索结果；这些菜单仍用于页头/面包屑匹配与路由，
 * 未标记的隐藏菜单保持既有行为（仍可搜索）。不启动真实后端，接口全部由 page.route 截获。
 *
 * 运行：E2E_MOCK_BASE_URL=http://127.0.0.1:<port> playwright test -c playwright.mock.config.ts
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import { abortForeignOrigin, foreignRequests } from './mock-guard';

interface MockMenu {
  id: number;
  name: string;
  displayName: string;
  parentId: number;
  url: string;
  icon: string;
  visible: boolean;
  searchable?: boolean;
  newWindow: boolean;
  permissions: Record<string, unknown>;
  pinYin: string;
  initials: string;
  remark: string;
  children: MockMenu[];
}

function menu(
  id: number,
  name: string,
  displayName: string,
  url: string,
  visible: boolean,
  options: { parentId?: number; searchable?: boolean; children?: MockMenu[] } = {},
): MockMenu {
  return {
    id,
    name,
    displayName,
    parentId: 0,
    url,
    icon: 'user',
    visible,
    newWindow: false,
    permissions: {},
    pinYin: '',
    initials: '',
    remark: '',
    children: [],
    ...options,
  };
}

const MENUS: MockMenu[] = [
  menu(100, 'System', '系统管理', '~', true, {
    children: [
      // 真实场景：租户成员菜单默认隐藏且显式不参与搜索。
      menu(1, 'TenantUser', '租户成员', '/Admin/TenantUser', false, { parentId: 100, searchable: false }),
      // 隐藏菜单未标记 searchable 时沿用原行为，仍可搜索。
      menu(2, 'LegacyHidden', '未标记隐藏', '/Admin/LegacyHidden', false, { parentId: 100 }),
      // 可见菜单显式 searchable=false 同样不参与搜索。
      menu(3, 'VisibleDisabled', '显式禁搜', '/Admin/VisibleDisabled', true, { parentId: 100, searchable: false }),
      // 对照组：普通菜单与隐藏但显式可搜的菜单。
      menu(4, 'User', '用户管理', '/Admin/User', true, { parentId: 100, searchable: true }),
      menu(5, 'HiddenSearchable', '隐藏可搜', '/Admin/HiddenSearchable', false, { parentId: 100, searchable: true }),
      // 父节点禁搜不应株连未标记的子菜单。
      menu(6, 'Group', '分组禁搜', '/Admin/Group', true, {
        parentId: 100,
        searchable: false,
        children: [menu(7, 'Child', '可搜子页', '/Admin/Group/Child', true, { parentId: 6 })],
      }),
    ],
  }),
];

function fulfillJson(route: Route, body: unknown) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

async function installMocks(page: Page, pageErrors: string[]) {
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.context().route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const foreign = abortForeignOrigin(route);
    if (foreign) return foreign;
    if (request.resourceType() === 'document') return route.continue();

    const path = url.pathname;
    if (!/^\/(Auth|Cube|Notify|Sso|Mfa|Ai|Admin|api)\//i.test(path)) return route.continue();

    if (/^\/Auth\/Info$/i.test(path)) {
      return fulfillJson(route, {
        code: 0,
        data: { id: 1, name: 'admin', displayName: '管理员', isSystemAdmin: true, permission: '', enableTenant: false, tenants: [] },
      });
    }
    if (/^\/Cube\/MenuTree$/i.test(path)) return fulfillJson(route, { code: 0, data: MENUS });
    if (/^\/Cube\/Site$/i.test(path)) return fulfillJson(route, { code: 0, data: { name: 'Cube', language: 'zh-CN' } });
    return fulfillJson(route, { code: 0, data: null });
  });
}

test.describe('菜单搜索 searchable 排除', () => {
  test.beforeEach(async ({ context, page, baseURL }) => {
    foreignRequests.length = 0;
    const host = new URL(baseURL!).hostname;
    await context.addCookies([{ name: 'token', value: 'e2e-token', domain: host, path: '/' }]);
    await page.addInitScript(() => localStorage.setItem('cube-language', 'zh-CN'));
  });

  test.afterEach(() => {
    expect(foreignRequests, `越界请求: ${foreignRequests.join(' | ')}`).toEqual([]);
  });

  test('显式 searchable=false 不出现，未标记隐藏菜单仍可搜索', async ({ page }) => {
    const pageErrors: string[] = [];
    await installMocks(page, pageErrors);

    await page.goto('/home');
    await page.keyboard.press('Control+k');

    const dialog = page.getByRole('dialog');
    const input = dialog.getByPlaceholder('输入菜单名称或拼音');
    await expect(input).toBeVisible();
    const result = (text: string) => dialog.getByText(text, { exact: true });

    await input.fill('租户成员');
    await expect(dialog.getByText('无匹配菜单', { exact: true })).toBeVisible();
    await expect(result('租户成员')).toHaveCount(0);

    await input.fill('显式禁搜');
    await expect(dialog.getByText('无匹配菜单', { exact: true })).toBeVisible();
    await expect(result('显式禁搜')).toHaveCount(0);

    // 路径关键字同样不能把禁搜菜单带出来
    await input.fill('TenantUser');
    await expect(dialog.getByText('无匹配菜单', { exact: true })).toBeVisible();

    await input.fill('隐藏可搜');
    await expect(result('隐藏可搜')).toHaveCount(1);

    await input.fill('未标记隐藏');
    await expect(result('未标记隐藏')).toHaveCount(1);

    await input.fill('用户管理');
    await expect(result('用户管理')).toHaveCount(1);

    // 父节点显式禁搜，不株连未标记的子菜单；父节点自身不出现
    await input.fill('分组');
    await expect(result('可搜子页')).toHaveCount(1);
    await expect(result('分组禁搜')).toHaveCount(0);

    expect(pageErrors, `页面异常: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('禁搜菜单仍用于路由与面包屑匹配，搜索结果可跳转', async ({ page }) => {
    const pageErrors: string[] = [];
    await installMocks(page, pageErrors);

    // 直接访问禁搜的隐藏菜单：面包屑仍按菜单树解析出完整层级
    await page.goto('/Admin/TenantUser');
    const crumbs = page.locator('.MuiBreadcrumbs-root');
    await expect(crumbs.getByText('租户成员', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(crumbs.getByText('系统管理', { exact: true })).toBeVisible();

    // 可搜菜单照常搜索并回车跳转
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('输入菜单名称或拼音').fill('隐藏可搜');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/Admin\/HiddenSearchable$/);
    await expect(page.locator('.MuiBreadcrumbs-root').getByText('隐藏可搜', { exact: true })).toBeVisible({ timeout: 15_000 });
  });
});
