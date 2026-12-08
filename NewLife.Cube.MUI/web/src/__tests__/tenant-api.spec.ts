import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  clearPageMetaCache: vi.fn(),
}));

vi.mock('@/api', () => ({ silentServiceClient: { request: mocks.send } }));
vi.mock('@newlifex/cube', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@newlifex/cube')>()),
  clearPageMetaCache: mocks.clearPageMetaCache,
}));

import { fetchTenants, isTenantSwitchBusy, switchTenant } from '@/api/tenants';
import { useTenantSwitchStore } from '@/stores/tenantSwitch';
import { tenantErrorMessage } from '@/utils/tenant';

/** createRequest 取 axios 响应的 data 作为业务信封 */
const respond = (body: unknown) => mocks.send.mockResolvedValueOnce({ data: body });

beforeEach(() => {
  mocks.send.mockReset();
  mocks.clearPageMetaCache.mockReset();
  useTenantSwitchStore.getState().end();
});

describe('switchTenant', () => {
  it('成功：POST 查询参数、清空旧头、清页面缓存，锁保持到刷新', async () => {
    respond({ code: 0, data: true });
    await switchTenant(0);

    expect(mocks.send).toHaveBeenCalledTimes(1);
    const config = mocks.send.mock.calls[0][0];
    expect(config).toMatchObject({ url: '/Auth/SwitchTenant', method: 'post', params: { tenantId: 0 } });
    expect(config.headers).toEqual({ 'X-Tenant': '', 'X-Tenant-Id': '' });
    expect('data' in config).toBe(false);
    expect(mocks.clearPageMetaCache).toHaveBeenCalledTimes(1);
    expect(useTenantSwitchStore.getState().target).toBe(0);
  });

  it.each([
    ['204 无响应体', undefined],
    ['空体', ''],
    ['HTTP 200 HTML 错页', '<html>Bad Gateway</html>'],
    ['code 非 0', { code: 500, message: '失败', data: true }],
    ['code=0 但 data 不是 true', { code: 0, data: false }],
    ['字符串业务码 "401"（非数字码不走全局跳转，必须当失败）', { code: '401', message: '登录已过期' }],
    ['字符串业务码 "0"', { code: '0', data: true }],
    ['非预期形态（数组）', [1, 2]],
    ['code=0 缺少 data', { code: 0 }],
  ])('%s 按失败处理：不清缓存、释放锁、使用本地兜底文案', async (_name, body) => {
    respond(body);
    const error = await switchTenant(2).catch((err) => err);

    expect(error).toBeInstanceOf(Error);
    expect(isTenantSwitchBusy(error)).toBe(false);
    expect(tenantErrorMessage(error, '切换租户失败')).toBe('切换租户失败');
    expect(mocks.clearPageMetaCache).not.toHaveBeenCalled();
    expect(useTenantSwitchStore.getState().target).toBeNull();
  });

  it('请求异常时释放锁并允许再次切换', async () => {
    mocks.send.mockRejectedValueOnce(Object.assign(new Error('Network Error'), { isAxiosError: true }));
    await expect(switchTenant(2)).rejects.toThrow();
    expect(useTenantSwitchStore.getState().target).toBeNull();

    respond({ code: 0, data: true });
    await switchTenant(2);
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it('进行中拒绝重复调用，只发出一次请求', async () => {
    let release: (value: unknown) => void = () => {};
    mocks.send.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));

    const first = switchTenant(2);
    const duplicate = await switchTenant(3).catch((err) => err);
    expect(isTenantSwitchBusy(duplicate)).toBe(true);
    expect(useTenantSwitchStore.getState().target).toBe(2);
    expect(mocks.send).toHaveBeenCalledTimes(1);

    release({ data: { code: 0, data: true } });
    await first;
    expect(mocks.clearPageMetaCache).toHaveBeenCalledTimes(1);
  });

  it('非法编号在加锁前被拒绝', async () => {
    await expect(switchTenant(-1)).rejects.toThrow(RangeError);
    expect(useTenantSwitchStore.getState().target).toBeNull();
    expect(mocks.send).not.toHaveBeenCalled();
  });
});

describe('fetchTenants', () => {
  it('code=0 且 data 为对象时归一化返回', async () => {
    respond({ code: 0, data: { enableTenant: true, currentTenantId: 2, isSystemAdmin: false, items: [{ tenantId: 2 }] } });
    const result = await fetchTenants();
    expect(mocks.send.mock.calls[0][0]).toMatchObject({ url: '/Auth/Tenants', method: 'get' });
    expect(result.currentTenantId).toBe(2);
    expect(result.items).toHaveLength(1);
  });

  it.each([
    ['204 无响应体', undefined],
    ['空体', ''],
    ['HTML 错页', '<html></html>'],
    ['code=0 缺少 data', { code: 0 }],
    ['缺少 currentTenantId/isSystemAdmin', { code: 0, data: { enableTenant: true, items: [] } }],
  ])('%s 抛错而不是当作未开启多租户', async (_name, body) => {
    respond(body);
    const error = await fetchTenants().catch((err) => err);
    expect(error).toBeInstanceOf(Error);
    expect(tenantErrorMessage(error, '加载租户失败')).toBe('加载租户失败');
  });
});
