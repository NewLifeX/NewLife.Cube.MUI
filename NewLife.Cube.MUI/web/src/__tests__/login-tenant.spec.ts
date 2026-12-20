import { describe, expect, it } from 'vitest';
import { loginTenantKey, normalizeLoginTenants, resolveLoginTenant, type LoginTenantConfig } from '@/utils/loginTenant';

function config(patch: Partial<LoginTenantConfig> = {}): LoginTenantConfig {
  return {
    enableTenant: true,
    login: { password: true },
    register: { enabled: false },
    loginShowTenant: true,
    loginTenantSwitch: true,
    tenantName: '甲租户',
    code: 'alpha',
    tenants: [
      { id: 2, code: 'alpha', name: '甲租户' },
      { id: 3, code: 'beta', name: '乙租户' },
    ],
    ...patch,
  };
}

describe('登录页租户上下文', () => {
  it('按服务端开关展示提示与切换器，并用 code 识别当前租户', () => {
    const view = resolveLoginTenant(config());
    expect(view.showBanner).toBe(true);
    expect(view.showSwitch).toBe(true);
    expect(view.currentId).toBe(2);
    expect(view.currentName).toBe('甲租户');
    expect(view.options).toHaveLength(2);
  });

  it('关闭开关时整块隐藏，无租户名时不显示空白提示', () => {
    expect(resolveLoginTenant(config({ loginShowTenant: false })).showBanner).toBe(false);
    expect(resolveLoginTenant(config({ loginTenantSwitch: false })).showSwitch).toBe(false);
    expect(resolveLoginTenant(config({ tenantName: '  ' })).showBanner).toBe(false);
  });

  it('本地选择的租户优先于服务端 code，名称缺失时回退编码', () => {
    const view = resolveLoginTenant(config({ tenantName: null, code: 'alpha' }), 3);
    expect(view.currentId).toBe(3);
    expect(view.currentName).toBe('乙租户');
    expect(loginTenantKey(view.options[0])).toBe('alpha');
    expect(loginTenantKey({ id: 9 })).toBe('9');
  });

  it('过滤非法编号与重复租户', () => {
    expect(normalizeLoginTenants([
      { id: 0, name: '零' },
      { id: -1, name: '负' },
      { id: 2, name: '二' },
      { id: 2, name: '重复' },
      { id: 1.5, name: '小数' },
    ])).toEqual([{ id: 2, name: '二' }]);
  });
});
