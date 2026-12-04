import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers';

/**
 * 搜索区控件（C-02 / 清单 §6.3）：布尔、枚举单选、数据源单选/多选、
 * 关键字、日期区间、地区级联、数值区间与 LOV。
 *
 * 薄宿主没有“数值区间”“单数据源”“LOV”字段，后三者通过拦截 /meta 追加字段验证，
 * 选项与查询仍走真实后端（LOV 选项来自 /Cube/Lookup）。
 */
const LIST_PATH = '/Admin/User';
const API_LIST = '/api/Admin/User';

function trackListRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    // 初始加载不带查询串，重置后同样是无参请求
    if (request.method() === 'GET' && /\/api\/Admin\/User(\?.*)?$/.test(url)) urls.push(url);
  });
  return urls;
}

async function openUserList(page: Page): Promise<void> {
  await page.goto(LIST_PATH);
  await expect(page.getByRole('columnheader', { name: '名称' })).toBeVisible({ timeout: 30_000 });
}

async function gotoWithExtraSearchFields(page: Page, extra: Record<string, unknown>[]): Promise<void> {
  await page.route('**/api/Admin/User/meta', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.search = [...(body.data.search ?? []), ...extra];
    await route.fulfill({ response, json: body });
  });
  await openUserList(page);
}

/** 选择 MUI Select 的选项 */
async function pickOption(page: Page, label: string, option: string): Promise<void> {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test.describe('搜索区控件', () => {
  test('布尔单选（在线）与关键字模糊搜索把条件传给列表接口', async ({ page }) => {
    await login(page);
    const urls = trackListRequests(page);
    await openUserList(page);

    await pickOption(page, '在线', '是');
    await page.getByLabel('关键字').fill('admin');
    await page.getByRole('button', { name: '搜索', exact: true }).click();

    await expect.poll(() => urls.find((url) => url.includes('Online=true') && url.includes('q=admin'))).toBeTruthy();
    const rows = page.locator('tbody tr.MuiTableRow-root');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('管理员');

    // 重置后条件清空
    const before = urls.length;
    await page.getByRole('button', { name: '重置' }).click();
    await expect.poll(() => urls.length).toBeGreaterThan(before);
    const reset = urls[urls.length - 1];
    expect(reset).not.toContain('Online=');
    expect(reset).not.toContain('q=admin');
  });

  test('枚举单选（性别）走字典值查询，结果为空的组合展示空状态', async ({ page }) => {
    await login(page);
    const urls = trackListRequests(page);
    await openUserList(page);

    await pickOption(page, '性别', '男');
    await page.getByLabel('关键字').fill(`no-such-${Date.now()}`);
    await page.getByRole('button', { name: '搜索', exact: true }).click();

    await expect.poll(() => urls.find((url) => url.includes('Sex=1'))).toBeTruthy();
    await expect(page.getByText('没有匹配的数据')).toBeVisible();
  });

  test('数据源多选（角色/部门）序列化到查询串', async ({ page }) => {
    await login(page);
    const urls = trackListRequests(page);
    await openUserList(page);

    await page.getByLabel('角色', { exact: true }).click();
    await page.getByRole('option', { name: '管理员', exact: true }).click();
    await page.keyboard.press('Escape');
    await page.getByLabel('部门', { exact: true }).click();
    await page.getByRole('option', { name: '技术部', exact: true }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '搜索', exact: true }).click();

    await expect.poll(() => urls.find((url) => url.includes('RoleId') && url.includes('DepartmentId'))).toBeTruthy();
    const hit = urls.find((url) => url.includes('RoleId') && url.includes('DepartmentId'))!;
    expect(hit).toContain('RoleId=1');
    expect(hit).toContain('DepartmentId=3');
    // 管理员没有部门，组合过滤后为空
    await expect(page.getByText('没有匹配的数据')).toBeVisible();
  });

  test('日期区间（更新时间）选择起止后透传 dtStart/dtEnd', async ({ page }) => {
    await login(page);
    const urls = trackListRequests(page);
    await openUserList(page);

    await page.getByRole('button', { name: /更多条件/ }).click();
    await page.getByLabel('更新时间（起）').fill('2020-01-01T00:00');
    await page.getByLabel('更新时间（止）').fill('2030-01-01T23:59');
    await page.getByRole('button', { name: '搜索', exact: true }).click();

    await expect.poll(() => urls.find((url) => url.includes('dtStart') && url.includes('dtEnd'))).toBeTruthy();
    const hit = urls.find((url) => url.includes('dtStart') && url.includes('dtEnd'))!;
    const params = new URL(hit).searchParams;
    expect(new Date(params.get('dtStart')!).getFullYear()).toBe(2020);
    expect(new Date(params.get('dtEnd')!).getFullYear()).toBe(2030);
  });

  test('地区级联（省/市/区）逐级加载并把 AreaId 传给接口', async ({ page }) => {
    await login(page);
    const urls = trackListRequests(page);
    const areaRequest = page.waitForRequest((request) => request.url().includes('/Cube/AreaChilds?id=110000'));
    await openUserList(page);

    await page.getByRole('button', { name: /更多条件/ }).click();
    await page.getByLabel('地区（省）').click();
    await page.getByRole('option', { name: '北京', exact: true }).click();
    await areaRequest;

    await page.getByLabel('下级地区').first().click();
    await page.getByRole('option', { name: '市辖区', exact: true }).click();
    await page.getByLabel('下级地区').nth(1).click();
    await page.getByRole('option', { name: '东城', exact: true }).click();
    await page.getByRole('button', { name: '搜索', exact: true }).click();

    await expect.poll(() => urls.find((url) => url.includes('AreaId=110101'))).toBeTruthy();
  });

  test('数值区间、单数据源与 LOV：控件渲染并透传条件（meta 追加字段）', async ({ page }) => {
    await login(page);
    const urls = trackListRequests(page);
    await gotoWithExtraSearchFields(page, [
      { kind: 'range', name: 'AgeStart', end: 'AgeEnd', field: 'Age', displayName: '年龄', typeName: 'Int32' },
      {
        name: 'DepartmentIdSingle',
        displayName: '部门单选',
        typeName: 'Int32',
        itemType: 'singleSelect',
        dataSource: { '1': '总公司', '3': '技术部' },
      },
      {
        name: 'RoleType',
        displayName: '角色类型',
        typeName: 'Int32',
        itemType: 'singleSelect',
        lovCode: 'Enum.XCode.Membership.RoleTypes',
      },
    ]);

    await page.getByRole('button', { name: /更多条件/ }).click();
    await page.getByLabel('年龄（起）').fill('18');
    await page.getByLabel('年龄（止）').fill('60');
    await pickOption(page, '部门单选', '技术部');

    // LOV 选项来自真实后端 /Cube/Lookup
    await page.getByLabel('角色类型', { exact: true }).click();
    await expect(page.getByRole('option', { name: '系统', exact: true })).toBeVisible();
    await page.getByRole('option', { name: '普通', exact: true }).click();

    await page.getByRole('button', { name: '搜索', exact: true }).click();

    await expect.poll(() => urls.find((url) => url.includes('AgeStart=18') && url.includes('AgeEnd=60'))).toBeTruthy();
    const hit = urls.find((url) => url.includes('AgeStart=18') && url.includes('AgeEnd=60'))!;
    expect(hit).toContain('DepartmentIdSingle=3');
    expect(hit).toContain('RoleType=2');
  });
});
