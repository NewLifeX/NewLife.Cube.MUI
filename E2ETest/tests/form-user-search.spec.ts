import { expect, test, type Page } from '@playwright/test';

/**
 * SPA-34 用户/大基数关联表单控件（不是 SPA-70 搜索控件）。
 *
 * 不打后端：拦截 `/meta`、列表、详情与 `/Cube/UserSearch`，验证
 * itemType=user 表单字段的远程选择、清空、失败降级、编号回显、只读与必填。
 * 未登记的 API 请求一律 500，避免“未知请求静默走 SPA 页面”造成假通过。
 */

type SearchMode = 'normal' | 'empty' | 'fail';

interface MockState {
  searchMode: SearchMode;
  requireApprover: boolean;
  requireMapped: boolean;
}

interface ApiMock {
  state: MockState;
  posts: Array<Record<string, unknown>>;
  puts: Array<{ path: string; body: Record<string, unknown> }>;
  searchKeys: string[];
  unknown: string[];
  /** 手动放行慢请求，用来精确制造防抖窗口内的乱序响应 */
  releaseSlow: () => void;
  /** 慢请求已完成响应，用于确认乱序响应确实到达 */
  slowFulfilled: boolean;
}

const USER_ROWS = [
  { id: 3, name: 'stone', displayName: '大石头', code: 'nnhy' },
  { id: 7, name: 'alice', displayName: '爱丽丝', code: 'alice' },
];

function field(name: string, displayName: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { name, displayName, typeName: 'String', ...extra };
}

function pageMeta(state: MockState): Record<string, unknown> {
  const userFields = [
    field('OwnerId', '负责人', { typeName: 'Int32', itemType: 'user' }),
    field('ApproverId', '审批人', { typeName: 'Int32', itemType: 'user', required: state.requireApprover }),
    field('ReadonlyOwnerId', '只读负责人', { typeName: 'Int32', itemType: 'user', readOnly: true }),
    field('ZeroUserId', '零值负责人', { typeName: 'Int32', itemType: 'user', nullable: true }),
    field('MappedOwnerName', '映射负责人', {
      itemType: 'user', mapField: 'MappedOwnerId', mapTypeName: 'Int32', mapNullable: true, nullable: true, readOnly: true,
    }),
    field('RequiredMappedName', '必填映射负责人', {
      itemType: 'user', mapField: 'RequiredMappedId', mapTypeName: 'Int32', mapNullable: false, required: state.requireMapped,
    }),
    field('RoleName', '角色', {
      mapField: 'RoleId', mapTypeName: 'Int32', mapNullable: false, readOnly: true,
      dataSource: { '1': '管理员', '3': '普通用户' },
    }),
    field('UnknownMappedName', '未知映射负责人', {
      itemType: 'user', mapField: 'UnknownMappedId', mapTypeName: 'Int32', nullable: true, readOnly: true,
    }),
  ];
  const form = [field('Name', '名称', { required: true }), ...userFields];
  return {
    setting: {},
    entity: { name: 'User', primaryKey: 'Id' },
    list: [
      field('Id', '编号', { typeName: 'Int32', primaryKey: true }),
      field('Name', '名称'),
      field('OwnerId', '负责人', { typeName: 'Int32', itemType: 'user' }),
    ],
    addForm: form,
    editForm: form,
    detail: form,
    search: [],
    toolbar: [],
    ui: {},
  };
}

async function mockApi(page: Page): Promise<ApiMock> {
  let releaseSlow = () => undefined;
  const slowGate = new Promise<void>((resolve) => {
    releaseSlow = resolve;
  });
  const mock: ApiMock = {
    state: { searchMode: 'normal', requireApprover: false, requireMapped: false },
    posts: [],
    puts: [],
    searchKeys: [],
    unknown: [],
    releaseSlow: () => releaseSlow(),
    slowFulfilled: false,
  };

  await page.route(/\/(?:api|Cube|Auth|Notify|Ai)\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();

    if (method === 'GET' && path === '/Auth/Info') {
      return route.fulfill({ json: { code: 0, data: { id: 1, name: 'admin', displayName: '管理员', isSystemAdmin: true, permission: '' } } });
    }
    if (method === 'GET' && path === '/Cube/MenuTree') return route.fulfill({ json: { code: 0, data: [] } });
    if (method === 'GET' && path === '/Cube/Site') return route.fulfill({ json: { code: 0, data: { name: 'MUI E2E', features: {} } } });
    if (method === 'GET' && path === '/Cube/GetPageConfig') return route.fulfill({ json: { code: 0, data: null } });
    if (method === 'GET' && path === '/Cube/GetAiConfig') return route.fulfill({ json: { code: 0, data: { aiSwitch: false } } });
    if (method === 'GET' && path === '/Notify/Count') return route.fulfill({ json: { code: 0, data: { count: 0 } } });
    if (method === 'GET' && path === '/Notify/Recent') return route.fulfill({ json: { code: 0, data: [] } });
    if (method === 'GET' && path === '/Notify/Incremental') return route.fulfill({ json: { code: 0, data: [] } });
    if (method === 'POST' && path === '/Notify/StreamTicket') return route.fulfill({ json: { code: 0, data: { ticket: 'e2e-ticket', expiresIn: 60 } } });
    if (method === 'GET' && path === '/Notify/Stream') {
      return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: ': e2e\n\n' });
    }

    if (method === 'GET' && path === '/Cube/UserSearch') {
      const key = url.searchParams.get('key') ?? '';
      mock.searchKeys.push(key);
      if (mock.state.searchMode === 'fail') {
        return route.fulfill({ status: 500, json: { code: -1, message: 'user search failed' } });
      }
      // 乱序请求：慢关键词在防抖窗口内先返回，快关键词稍后返回
      if (key === 'slow') {
        await slowGate;
        mock.slowFulfilled = true;
        return route.fulfill({ json: { code: 0, data: [{ id: 31, name: 'old-result', displayName: '旧结果' }] } });
      }
      if (key === 'fast') {
        await new Promise((resolve) => setTimeout(resolve, 700));
        return route.fulfill({ json: { code: 0, data: [{ id: 32, name: 'new-result', displayName: '新结果' }] } });
      }
      if (key === 'pending') {
        await slowGate;
        return route.fulfill({ json: { code: 0, data: [{ id: 33, name: 'pending', displayName: '待定结果' }] } });
      }
      if (mock.state.searchMode === 'empty' || (key && !key.toLowerCase().includes('stone'))) {
        return route.fulfill({ json: { code: 0, data: [] } });
      }
      // 空关键字只给非目标用户，确保目标用户必须经远程模糊查询才能出现
      return route.fulfill({ json: { code: 0, data: key ? USER_ROWS : USER_ROWS.filter((row) => row.id === 7) } });
    }

    if (method === 'GET' && path === '/api/Admin/ConfigSample/meta') {
      const configFields = [
        field('Port', '端口', { typeName: 'Int32', nullable: true }),
        field('Retries', '重试次数', { typeName: 'Int32', nullable: true }),
        field('OwnerUserId', '负责人', { typeName: 'Int32', itemType: 'user', nullable: true }),
        field('ZeroUserId', '零值负责人', { typeName: 'Int32', itemType: 'user', nullable: true }),
        field('NullableOwnerId', '可空负责人', { typeName: 'Nullable`1', itemType: 'user', nullable: true }),
        field('NullableMappedName', '可空映射负责人', {
          itemType: 'user', typeName: 'String', mapField: 'NullableMappedId', mapTypeName: 'Nullable`1', nullable: true, readOnly: true,
        }),
        field('Name', '名称', { typeName: 'String', nullable: true }),
      ];
      return route.fulfill({
        json: {
          code: 0,
          data: { setting: {}, entity: { name: 'ConfigSample', primaryKey: 'Id' }, list: [], addForm: configFields, editForm: configFields, detail: configFields, search: [], toolbar: [], ui: {} },
        },
      });
    }
    if (method === 'GET' && path === '/api/Admin/ConfigSample') {
      return route.fulfill({
        json: {
          code: 0,
          data: {
            Port: 0, Retries: 0, OwnerUserId: 7, ZeroUserId: 0,
            NullableOwnerId: null, NullableMappedName: null, NullableMappedId: null,
            Name: 'svc',
          },
        },
      });
    }
    if (method === 'PUT' && path === '/api/Admin/ConfigSample') {
      mock.puts.push({ path, body: JSON.parse(request.postData() || '{}') });
      return route.fulfill({ json: { code: 0, data: true } });
    }

    if (method === 'GET' && path === '/api/Admin/User/meta') return route.fulfill({ json: { code: 0, data: pageMeta(mock.state) } });
    if (method === 'GET' && /\/charts$/.test(path)) return route.fulfill({ json: { code: 0, data: [] } });
    if (method === 'GET' && path === '/api/Admin/User') {
      return route.fulfill({
        json: {
          code: 0,
          data: [
            { Id: 1, Name: 'demo', OwnerId: 999 },
            { Id: 2, Name: 'zero', OwnerId: null },
          ],
          page: { pageIndex: 1, pageSize: 20, totalCount: 2 },
        },
      });
    }
    if (method === 'POST' && path === '/api/Admin/User') {
      mock.posts.push(JSON.parse(request.postData() || '{}'));
      return route.fulfill({ json: { code: 0, data: true } });
    }
    if (method === 'GET' && path === '/api/Admin/User/1') {
      return route.fulfill({
        json: {
          code: 0,
          data: {
            Id: 1, Name: 'demo', OwnerId: 999, ApproverId: null, ReadonlyOwnerId: 999,
            MappedOwnerName: '大石头（nnhy）', MappedOwnerId: 999,
            RequiredMappedName: '爱丽丝（alice）', RequiredMappedId: 7,
            RoleName: '管理员', RoleId: 1,
            UnknownMappedName: '未知用户', UnknownMappedId: 5,
          },
        },
      });
    }
    if (method === 'GET' && path === '/api/Admin/User/2') {
      return route.fulfill({
        json: {
          code: 0,
          data: {
            Id: 2, Name: 'zero', OwnerId: null, ApproverId: null, ReadonlyOwnerId: null, ZeroUserId: 0,
            MappedOwnerName: null, MappedOwnerId: 0,
            RequiredMappedName: null, RequiredMappedId: 0,
            RoleName: null, RoleId: 0,
            UnknownMappedName: null, UnknownMappedId: null,
          },
        },
      });
    }
    if (method === 'PUT' && /^\/api\/Admin\/User\/\d+$/.test(path)) {
      mock.puts.push({ path, body: JSON.parse(request.postData() || '{}') });
      return route.fulfill({ json: { code: 0, data: true } });
    }

    mock.unknown.push(`${method} ${path}`);
    return route.fulfill({ status: 500, json: { code: -1, message: `unexpected ${method} ${path}` } });
  });

  return mock;
}

async function openPage(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('token', 'e2e-token'));
  await page.goto('/Admin/User');
  await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });
}

async function openAdd(page: Page) {
  await page.getByRole('button', { name: '新增', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe('用户关联表单控件', () => {
  test('远程模糊选择提交数字编号，清空后不提交旧编号', async ({ page }) => {
    const mock = await mockApi(page);
    await openPage(page);

    let dialog = await openAdd(page);
    const owner = dialog.getByLabel(/^负责人/);
    await expect(owner).toBeVisible();
    await expect(owner).not.toHaveAttribute('required', '');

    await owner.click();
    await owner.pressSequentially('stone', { delay: 30 });
    await expect(page.getByRole('option', { name: '大石头（nnhy）' })).toBeVisible();
    expect(mock.searchKeys).toContain('stone');
    await page.getByRole('option', { name: '大石头（nnhy）' }).click();
    await expect(owner).toHaveValue('大石头（nnhy）');

    await dialog.getByLabel(/^名称/).fill('normal-user');
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('新增成功')).toBeVisible();
    await expect(dialog).toBeHidden();
    expect(mock.posts).toHaveLength(1);
    expect(mock.posts[0].OwnerId).toBe(3);
    expect(typeof mock.posts[0].OwnerId).toBe('number');

    dialog = await openAdd(page);
    const owner2 = dialog.getByLabel(/^负责人/);
    await owner2.click();
    await owner2.pressSequentially('stone', { delay: 30 });
    await page.getByRole('option', { name: '大石头（nnhy）' }).click();
    await expect(owner2).toHaveValue('大石头（nnhy）');
    await dialog.locator('.MuiAutocomplete-clearIndicator').click();
    await expect(owner2).toHaveValue('');
    await dialog.getByLabel(/^名称/).fill('clear-user');
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(dialog).toBeHidden();
    expect(mock.posts).toHaveLength(2);
    expect(mock.posts[1].OwnerId).toBe(0);

    expect(mock.unknown).toEqual([]);
  });

  test('必填用户字段为空时阻止保存并提示字段名', async ({ page }) => {
    const mock = await mockApi(page);
    mock.state.requireApprover = true;
    await openPage(page);

    const dialog = await openAdd(page);
    const approver = dialog.getByLabel(/^审批人/);
    await expect(approver).toHaveAttribute('required', '');
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText(/审批人\s*不能为空/).first()).toBeVisible();
    await expect(dialog).toBeVisible();
    expect(mock.posts).toHaveLength(0);
    expect(mock.unknown).toEqual([]);
  });

  test('远程搜索为空或失败时不伪造选项，保存不携带未选编号', async ({ page }) => {
    const mock = await mockApi(page);
    await openPage(page);

    let dialog = await openAdd(page);
    mock.state.searchMode = 'empty';
    await dialog.getByLabel(/^负责人/).fill('stone');
    await expect(page.getByRole('option', { name: '大石头（nnhy）' })).toHaveCount(0);
    await dialog.getByLabel(/^名称/).fill('empty-result');
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(dialog).toBeHidden();
    expect(mock.posts).toHaveLength(1);
    expect(mock.posts[0].OwnerId ?? '').toBe('');

    dialog = await openAdd(page);
    mock.state.searchMode = 'fail';
    const failedOwner = dialog.getByLabel(/^负责人/);
    await failedOwner.fill('stone');
    await expect(page.getByRole('option', { name: '大石头（nnhy）' })).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: '用户搜索失败，请重试' })).toBeVisible();
    await dialog.getByLabel(/^名称/).fill('failed-result');
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(dialog).toBeHidden();
    expect(mock.posts).toHaveLength(2);
    expect(mock.posts[1].OwnerId ?? '').toBe('');
    expect(mock.searchKeys.filter((key) => key === 'stone').length).toBeGreaterThanOrEqual(2);
    expect(mock.unknown).toEqual([]);
  });

  test('编辑回显编号（名称缺失显示 #编号）并保持只读字段禁用', async ({ page }) => {
    const mock = await mockApi(page);
    await openPage(page);

    const row = page.getByRole('row').filter({ hasText: 'demo' });
    await row.getByRole('button').nth(1).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const owner = dialog.getByLabel(/^负责人/);
    await expect(owner).toHaveValue('#999');
    await expect(dialog.getByLabel(/^只读负责人/)).toBeDisabled();

    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('更新成功')).toBeVisible();
    await expect(dialog).toBeHidden();
    expect(mock.puts).toHaveLength(1);
    expect(mock.puts[0].body.OwnerId).toBe(999);
    expect(typeof mock.puts[0].body.OwnerId).toBe('number');
    expect(mock.unknown).toEqual([]);
  });

  test('失败时输入区显示本地化错误，重试成功清除并保留已选编号', async ({ page }) => {
    const mock = await mockApi(page);
    await openPage(page);
    const dialog = await openAdd(page);
    const owner = dialog.getByLabel(/^负责人/);

    await owner.click();
    await owner.pressSequentially('stone', { delay: 30 });
    await page.getByRole('option', { name: '大石头（nnhy）' }).click();
    await expect(owner).toHaveValue('大石头（nnhy）');

    mock.state.searchMode = 'fail';
    await owner.fill('alice');
    const errorText = '用户搜索失败，请重试';
    await expect(dialog.getByText(errorText).first()).toBeVisible();
    await owner.blur();
    await expect(owner).toHaveValue('大石头（nnhy）');

    mock.state.searchMode = 'normal';
    await owner.click();
    await owner.fill('stone');
    await expect(page.getByRole('option', { name: '大石头（nnhy）' })).toBeVisible();
    await expect(dialog.getByText(errorText)).toHaveCount(0);

    await dialog.getByLabel(/^名称/).fill('recover-user');
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(dialog).toBeHidden();
    expect(mock.posts).toHaveLength(1);
    expect(mock.posts[0].OwnerId).toBe(3);
    expect(mock.unknown).toEqual([]);
  });

  test('输入变化立即作废旧请求，慢响应不覆盖新关键词结果', async ({ page }) => {
    const mock = await mockApi(page);
    await openPage(page);
    const dialog = await openAdd(page);
    const owner = dialog.getByLabel(/^负责人/);

    await owner.click();
    await owner.pressSequentially('slow', { delay: 30 });
    await expect.poll(() => mock.searchKeys.includes('slow')).toBe(true);

    await owner.fill('fast');
    // 在新请求 300ms 防抖窗口内放行旧请求，旧结果不得覆盖新关键词
    await page.waitForTimeout(50);
    mock.releaseSlow();
    await expect.poll(() => mock.slowFulfilled).toBe(true);
    await page.waitForTimeout(100);
    await expect(page.getByRole('option', { name: '旧结果' })).toHaveCount(0);
    await expect(page.getByRole('option', { name: '新结果' })).toBeVisible({ timeout: 3000 });
    await expect(page.getByRole('option', { name: '旧结果' })).toHaveCount(0);

    expect(mock.searchKeys).toContain('fast');
    expect(mock.unknown).toEqual([]);
  });
  test('映射用户与 RoleName→RoleId 回显、编辑并只提交关联键', async ({ page }) => {
    const mock = await mockApi(page);
    await openPage(page);

    const row = page.getByRole('row').filter({ hasText: 'demo' });
    await row.getByRole('button').nth(1).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const mapped = dialog.getByLabel(/^映射负责人/);
    await expect(mapped).toHaveValue('大石头（nnhy）');
    await expect(mapped).toBeEnabled();

    const role = dialog.getByLabel(/^角色/);
    await expect(role).toBeEnabled();
    await expect(role).toContainText('管理员');
    await role.click();
    await page.getByRole('option', { name: '普通用户', exact: true }).click();

    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('更新成功')).toBeVisible();
    await expect(dialog).toBeHidden();

    const body = mock.puts[0].body;
    expect(body.MappedOwnerId).toBe(999);
    expect(body.RoleId).toBe(3);
    expect(Object.prototype.hasOwnProperty.call(body, 'MappedOwnerName')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(body, 'RoleName')).toBe(false);
    expect(mock.unknown).toEqual([]);
  });

  test('映射用户清空按可空元数据提交 null/0，显示名不提交', async ({ page }) => {
    const mock = await mockApi(page);
    await openPage(page);

    const row = page.getByRole('row').filter({ hasText: 'demo' });
    await row.getByRole('button').nth(1).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const mapped = dialog.getByLabel(/^映射负责人/);
    await expect(mapped).toHaveValue('大石头（nnhy）');
    const mappedRoot = mapped.locator('xpath=ancestor::div[contains(@class,"MuiAutocomplete-root")]');
    await mappedRoot.hover();
    await mappedRoot.locator('.MuiAutocomplete-clearIndicator').click();
    await expect(mapped).toHaveValue('');

    const requiredMapped = dialog.getByLabel(/^必填映射负责人/);
    await expect(requiredMapped).not.toHaveValue('');
    const requiredMappedRoot = requiredMapped.locator('xpath=ancestor::div[contains(@class,"MuiAutocomplete-root")]');
    await requiredMappedRoot.hover();
    await requiredMappedRoot.locator('.MuiAutocomplete-clearIndicator').click();
    await expect(requiredMapped).toHaveValue('');

    const role = dialog.getByLabel(/^角色/);
    await role.click();
    await page.getByRole('option', { name: '请选择', exact: true }).click();

    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(dialog).toBeHidden();

    const body = mock.puts[0].body;
    expect(Object.prototype.hasOwnProperty.call(body, 'MappedOwnerId')).toBe(true);
    expect(body.MappedOwnerId).toBeNull();
    expect(Object.prototype.hasOwnProperty.call(body, 'RequiredMappedId')).toBe(true);
    expect(body.RequiredMappedId).toBe(0);
    expect(Object.prototype.hasOwnProperty.call(body, 'RoleId')).toBe(true);
    expect(body.RoleId).toBe(0);
    expect(Object.prototype.hasOwnProperty.call(body, 'MappedOwnerName')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(body, 'RequiredMappedName')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(body, 'RoleName')).toBe(false);
    expect(mock.unknown).toEqual([]);
  });

  test('映射用户初值 0 显示为空并按元数据归一提交', async ({ page }) => {
    const mock = await mockApi(page);
    await openPage(page);

    const row = page.getByRole('row').filter({ hasText: 'zero' });
    await row.getByRole('button').nth(1).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel(/^映射负责人/)).toHaveValue('');
    await expect(dialog.getByLabel(/^必填映射负责人/)).toHaveValue('');
    await expect(dialog.getByLabel(/^零值负责人/)).toHaveValue('');

    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(dialog).toBeHidden();

    const body = mock.puts[0].body;
    expect(Object.prototype.hasOwnProperty.call(body, 'MappedOwnerId')).toBe(true);
    expect(body.MappedOwnerId).toBe(0);
    expect(body.RequiredMappedId).toBe(0);
    expect(body.RoleId).toBe(0);
    expect(body.UnknownMappedId).toBeNull();
    expect(body.ZeroUserId).toBe(0);
    expect(mock.unknown).toEqual([]);
  });

  test('必填映射用户为空时显示字段错误并阻止提交', async ({ page }) => {
    const mock = await mockApi(page);
    mock.state.requireMapped = true;
    await openPage(page);

    const dialog = await openAdd(page);
    await dialog.getByLabel(/^名称/).fill('required-mapped');
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText(/必填映射负责人\s*不能为空/).first()).toBeVisible();
    await expect(dialog).toBeVisible();
    expect(mock.posts).toHaveLength(0);
    expect(mock.unknown).toEqual([]);
  });
  test('映射键缺少 mapNullable 时拒绝清空并阻止提交', async ({ page }) => {
    const mock = await mockApi(page);
    await openPage(page);

    const row = page.getByRole('row').filter({ hasText: 'demo' });
    await row.getByRole('button').nth(1).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const unknown = dialog.getByLabel(/^未知映射负责人/);
    await expect(unknown).toHaveValue('未知用户');
    const unknownRoot = unknown.locator('xpath=ancestor::div[contains(@class,"MuiAutocomplete-root")]');
    await unknownRoot.hover();
    await unknownRoot.locator('.MuiAutocomplete-clearIndicator').click();
    await expect(unknown).toHaveValue('');

    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('映射字段缺少关联键可空性元数据，无法安全清空').first()).toBeVisible();
    await expect(dialog).toBeVisible();
    expect(mock.puts).toHaveLength(0);
    expect(mock.unknown).toEqual([]);
  });
  test('输入新关键词后旧建议立即移除，新结果返回前不可选', async ({ page }) => {
    const mock = await mockApi(page);
    await openPage(page);

    const dialog = await openAdd(page);
    const owner = dialog.getByLabel(/^负责人/);
    await owner.click();
    await owner.pressSequentially('stone', { delay: 30 });
    await expect(page.getByRole('option', { name: '大石头（nnhy）' })).toBeVisible();

    await owner.fill('pending');
    await expect(page.getByRole('option', { name: '大石头（nnhy）' })).toHaveCount(0);
    await expect.poll(() => mock.searchKeys.includes('pending')).toBe(true);

    mock.releaseSlow();
    await expect(page.getByRole('option', { name: '待定结果' })).toBeVisible();
    expect(mock.unknown).toEqual([]);
  });

  test('配置页 nullable=true 时数值初值 0 未触碰仍提交 0', async ({ page }) => {
    const mock = await mockApi(page);
    await page.addInitScript(() => localStorage.setItem('token', 'e2e-token'));
    await page.goto('/Admin/ConfigSample');
    await expect(page.getByText('保存设置')).toBeVisible({ timeout: 30_000 });

    await expect(page.getByLabel('端口', { exact: true })).toHaveValue('0');
    await expect(page.getByLabel('重试次数', { exact: true })).toHaveValue('0');
    await page.getByRole('button', { name: '保存', exact: true }).first().click();
    await expect(page.getByText('保存成功')).toBeVisible();

    expect(mock.puts).toHaveLength(1);
    expect(mock.puts[0].path).toBe('/api/Admin/ConfigSample');
    expect(mock.puts[0].body.Port).toBe(0);
    expect(mock.puts[0].body.Port).not.toBeNull();
    expect(mock.puts[0].body.Retries).toBe(0);
    expect(mock.puts[0].body.OwnerUserId).toBe(7);
    expect(mock.puts[0].body.ZeroUserId).toBe(0);
    expect(mock.puts[0].body.Name).toBe('svc');
    expect(mock.unknown).toEqual([]);
  });
  test('配置页用户字段从 7 清空时提示并阻止 PUT，不猜测 0/null', async ({ page }) => {
    const mock = await mockApi(page);
    await page.addInitScript(() => localStorage.setItem('token', 'e2e-token'));
    await page.goto('/Admin/ConfigSample');
    await expect(page.getByText('保存设置')).toBeVisible({ timeout: 30_000 });

    const owner = page.getByLabel(/^负责人/);
    await expect(owner).toHaveValue('爱丽丝（alice）');
    const ownerRoot = owner.locator('xpath=ancestor::div[contains(@class,"MuiAutocomplete-root")]');
    await ownerRoot.hover();
    await ownerRoot.locator('.MuiAutocomplete-clearIndicator').click();
    await expect(owner).toHaveValue('');

    await page.getByRole('button', { name: '保存', exact: true }).first().click();
    await expect(page.getByText('配置页不支持清空用户关联字段').first()).toBeVisible();
    expect(mock.puts).toHaveLength(0);
    expect(mock.unknown).toEqual([]);
  });
  test('配置 GET 已有用户关联 null 时，修改其他字段仍原样提交该键', async ({ page }) => {
    const mock = await mockApi(page);
    await page.addInitScript(() => localStorage.setItem('token', 'e2e-token'));
    await page.goto('/Admin/ConfigSample');
    await expect(page.getByText('保存设置')).toBeVisible({ timeout: 30_000 });

    await expect(page.getByLabel(/^可空负责人/)).toHaveValue('');
    await expect(page.getByLabel(/^可空映射负责人/)).toHaveValue('');
    await page.getByLabel('名称', { exact: true }).fill('svc2');
    await page.getByRole('button', { name: '保存', exact: true }).first().click();
    await expect(page.getByText('保存成功')).toBeVisible();

    expect(mock.puts).toHaveLength(1);
    const body = mock.puts[0].body;
    expect(mock.puts[0].path).toBe('/api/Admin/ConfigSample');
    expect(Object.prototype.hasOwnProperty.call(body, 'NullableOwnerId')).toBe(true);
    expect(body.NullableOwnerId).toBeNull();
    expect(Object.prototype.hasOwnProperty.call(body, 'NullableMappedId')).toBe(true);
    expect(body.NullableMappedId).toBeNull();
    expect(Object.prototype.hasOwnProperty.call(body, 'NullableMappedName')).toBe(false);
    expect(body.Name).toBe('svc2');
    expect(mock.unknown).toEqual([]);
  });
});
