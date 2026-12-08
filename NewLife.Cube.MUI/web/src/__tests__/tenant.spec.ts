import { describe, expect, it } from 'vitest';
import { translate } from '@/i18n';
import {
  buildSwitchTenantRequest,
  canSwitchTenant,
  findCurrentTenant,
  getDisabledReasons,
  isCurrentTenant,
  isMembershipEnabled,
  isSwitchTenantSuccess,
  isTenantsResponseOk,
  normalizeTenantResult,
  resolveCurrentTenant,
  resolveTenantSwitcher,
  showSystemTenantConsole,
  tenantErrorMessage,
  tenantNameOf,
  toTenantRows,
  type TenantMembership,
} from '@/utils/tenant';

function member(tenantId: number, extra: Partial<TenantMembership> = {}): TenantMembership {
  return { tenantId, code: `t${tenantId}`, name: `租户${tenantId}`, enable: true, tenantEnable: true, canSwitch: true, ...extra };
}

describe('tenant 归一与判定', () => {
  it('归一化容忍空数据、缺失集合与非法条目', () => {
    expect(normalizeTenantResult(null)).toEqual({
      enableTenant: false,
      currentTenantId: 0,
      tenantMode: 0,
      isSystemAdmin: false,
      items: [],
    });
    const result = normalizeTenantResult({
      enableTenant: true,
      currentTenantId: -3,
      items: [member(1), null, 'x', { name: '无编号' }, { tenantId: '7' }] as never,
    });
    expect(result.currentTenantId).toBe(0);
    expect(result.items.map((item) => item.tenantId)).toEqual([1, 7]);
  });

  it('全部成员关系不分页不截断（13 条）', () => {
    const items = Array.from({ length: 13 }, (_, index) => member(index + 1));
    const rows = toTenantRows({ enableTenant: true, currentTenantId: 1, items });
    expect(rows).toHaveLength(13);
    expect(rows[0].isCurrent).toBe(true);
    expect(rows[0].canSwitch).toBe(false);
    expect(rows[12].canSwitch).toBe(true);
  });

  it('当前租户：显式 isCurrent 优先，其次比较编号；0 不匹配任何租户', () => {
    expect(isCurrentTenant(member(1, { isCurrent: true }), 0)).toBe(true);
    expect(isCurrentTenant(member(2), 2)).toBe(true);
    expect(isCurrentTenant(member(2), 0)).toBe(false);
    expect(findCurrentTenant({ enableTenant: true, currentTenantId: 0, items: [member(2)] })).toBeNull();
  });

  it('canSwitch 以后端为准，不按停用状态自行推导', () => {
    // 系统管理员：成员关系停用但租户启用，后端 canSwitch=true
    const adminDisabledMember = member(3, { enable: false, canSwitch: true });
    expect(isMembershipEnabled(adminDisabledMember)).toBe(false);
    expect(canSwitchTenant(adminDisabledMember, 1)).toBe(true);
    // 租户停用：后端 canSwitch=false
    expect(canSwitchTenant(member(4, { tenantEnable: false, canSwitch: false }), 1)).toBe(false);
    // 缺失 canSwitch 视为不可切换；当前租户不可再切换
    expect(canSwitchTenant(member(5, { canSwitch: undefined }), 1)).toBe(false);
    expect(canSwitchTenant(member(1), 1)).toBe(false);
  });

  it('停用原因区分成员关系与租户，可同时存在', () => {
    expect(getDisabledReasons(member(1))).toEqual([]);
    expect(getDisabledReasons(member(1, { enable: false }))).toEqual(['membership']);
    expect(getDisabledReasons(member(1, { tenantEnable: false }))).toEqual(['tenant']);
    expect(getDisabledReasons(member(1, { enable: false, tenantEnable: false }))).toEqual(['membership', 'tenant']);
    expect(isMembershipEnabled({ tenantId: 1 })).toBe(true);
  });

  it('展示行补齐加入时间文本，缺失时显示 -', () => {
    const rows = toTenantRows({
      enableTenant: true,
      currentTenantId: 0,
      items: [member(1, { joinTime: '2026-01-02T03:04:05' }), member(2, { joinTime: '0001-01-01T00:00:00' }), member(3)],
    });
    expect(rows[0].joinTimeText).toContain('2026-01-02');
    expect(rows[1].joinTimeText).toBe('-');
    expect(rows[2].joinTimeText).toBe('-');
  });

  it('租户显示名称：名称 → 编码 → #编号', () => {
    expect(tenantNameOf({ tenantId: 1, name: '甲', code: 'a' })).toBe('甲');
    expect(tenantNameOf({ tenantId: 1, code: 'a' })).toBe('a');
    expect(tenantNameOf({ tenantId: 9 })).toBe('#9');
  });

  it('“返回管理后台”仅系统管理员在租户内显示', () => {
    expect(showSystemTenantConsole({ enableTenant: true, isSystemAdmin: true, currentTenantId: 2 })).toBe(true);
    expect(showSystemTenantConsole({ enableTenant: true, isSystemAdmin: true, currentTenantId: 0 })).toBe(false);
    expect(showSystemTenantConsole({ enableTenant: true, isSystemAdmin: false, currentTenantId: 2 })).toBe(false);
    expect(showSystemTenantConsole({ enableTenant: false, isSystemAdmin: true, currentTenantId: 2 })).toBe(false);
    expect(showSystemTenantConsole(null)).toBe(false);
  });

  it('系统管理员进入非成员租户时回退 /Auth/Info 的租户名', () => {
    const data = { enableTenant: true, currentTenantId: 99, isSystemAdmin: true, items: [member(1)] };
    expect(resolveCurrentTenant(data, { tenantId: 99, tenantName: '非成员租户', tenantCode: 'ext' })).toEqual({
      name: '非成员租户',
      code: 'ext',
      isAdminConsole: false,
    });
    expect(resolveCurrentTenant(data, { tenantId: 99, tenantCode: 'ext' }).name).toBe('ext');
    expect(resolveCurrentTenant(data, null).name).toBe('#99');
    expect(resolveCurrentTenant({ ...data, currentTenantId: 0 }, null).isAdminConsole).toBe(true);
    // 成员关系命中时优先使用成员关系
    expect(resolveCurrentTenant({ ...data, currentTenantId: 1 }, { tenantName: '别名' }).name).toBe('租户1');
  });
});

describe('tenant 切换请求', () => {
  it('tenantId 以查询参数下发，0 原样保留，并清空旧租户头', () => {
    const zero = buildSwitchTenantRequest(0);
    expect(zero.params).toEqual({ tenantId: 0 });
    expect(Object.prototype.hasOwnProperty.call(zero.params, 'tenantId')).toBe(true);
    expect(zero.headers).toEqual({ 'X-Tenant': '', 'X-Tenant-Id': '' });
    expect(buildSwitchTenantRequest(13).params).toEqual({ tenantId: 13 });
    expect('data' in buildSwitchTenantRequest(2)).toBe(false);
  });

  it('非法编号被拒绝', () => {
    expect(() => buildSwitchTenantRequest(-1)).toThrow(RangeError);
    expect(() => buildSwitchTenantRequest(1.5)).toThrow(RangeError);
    expect(() => buildSwitchTenantRequest(Number.NaN)).toThrow(RangeError);
  });
});

describe('tenant 响应判定', () => {
  it('切换只有 code=0 且 data=true 才算成功', () => {
    expect(isSwitchTenantSuccess({ code: 0, data: true })).toBe(true);
    expect(isSwitchTenantSuccess({ code: 0, data: false })).toBe(false);
    expect(isSwitchTenantSuccess({ code: 0, data: 'true' })).toBe(false);
    expect(isSwitchTenantSuccess({ code: 0 })).toBe(false);
    expect(isSwitchTenantSuccess({ code: 500, data: true })).toBe(false);
    // 204（undefined）、空体、HTML 错页
    expect(isSwitchTenantSuccess(undefined)).toBe(false);
    expect(isSwitchTenantSuccess('')).toBe(false);
    expect(isSwitchTenantSuccess('<html>502</html>')).toBe(false);
    expect(isSwitchTenantSuccess(null)).toBe(false);
  });

  it('租户列表响应必须含全部必需字段，缺字段/HTML/空体都不能当作未开启多租户或非管理员', () => {
    const ok = { enableTenant: true, currentTenantId: 2, isSystemAdmin: false, items: [{ tenantId: 2 }] };
    expect(isTenantsResponseOk({ code: 0, data: ok })).toBe(true);
    expect(isTenantsResponseOk({ code: 0, data: { ...ok, enableTenant: false, currentTenantId: 0, items: [] } })).toBe(true);
    for (const missing of ['enableTenant', 'currentTenantId', 'isSystemAdmin', 'items']) {
      const data: Record<string, unknown> = { ...ok };
      delete data[missing];
      expect(isTenantsResponseOk({ code: 0, data }), `缺 ${missing}`).toBe(false);
    }
    expect(isTenantsResponseOk({ code: 0, data: { ...ok, enableTenant: 'true' } })).toBe(false);
    expect(isTenantsResponseOk({ code: 0, data: { ...ok, currentTenantId: '2' } })).toBe(false);
    expect(isTenantsResponseOk({ code: 0, data: { ...ok, currentTenantId: -1 } })).toBe(false);
    expect(isTenantsResponseOk({ code: 0, data: { ...ok, items: [{ name: '无编号' }] } })).toBe(false);
    expect(isTenantsResponseOk({ code: 0, data: null })).toBe(false);
    expect(isTenantsResponseOk({ code: 0, data: [] })).toBe(false);
    expect(isTenantsResponseOk({ code: 500, data: ok })).toBe(false);
    expect(isTenantsResponseOk({ code: '0', data: ok })).toBe(false);
    expect(isTenantsResponseOk(undefined)).toBe(false);
    expect(isTenantsResponseOk('<html></html>')).toBe(false);
  });
});

describe('顶栏租户切换器', () => {
  const t = (id: number) => ({ id, code: `t${id}`, name: `租户${id}` });

  it('未开启多租户不显示', () => {
    expect(resolveTenantSwitcher({ enableTenant: false, tenants: [t(1), t(2)] }).visible).toBe(false);
    expect(resolveTenantSwitcher(null).visible).toBe(false);
  });

  it('管理员在管理后台/非成员租户中只有一个可切换目标也显示', () => {
    expect(resolveTenantSwitcher({ enableTenant: true, isSystemAdmin: true, tenantId: 0, tenants: [t(1)] }).visible).toBe(true);
    const outsider = resolveTenantSwitcher({ enableTenant: true, isSystemAdmin: true, tenantId: 99, tenants: [t(1)] });
    expect(outsider.visible).toBe(true);
    expect(outsider.showConsole).toBe(true);
  });

  it('管理员处于租户内提供返回管理后台，管理后台中不提供', () => {
    expect(resolveTenantSwitcher({ enableTenant: true, isSystemAdmin: true, tenantId: 1, tenants: [t(1)] })).toMatchObject({
      visible: true,
      showConsole: true,
    });
    expect(resolveTenantSwitcher({ enableTenant: true, isSystemAdmin: true, tenantId: 0, tenants: [t(1), t(2)] }).showConsole).toBe(false);
  });

  it('普通成员：只有当前租户时隐藏，存在其它目标时显示，不提供返回管理后台', () => {
    expect(resolveTenantSwitcher({ enableTenant: true, tenantId: 1, tenants: [t(1)] }).visible).toBe(false);
    const multi = resolveTenantSwitcher({ enableTenant: true, tenantId: 1, tenants: [t(1), t(2)] });
    expect(multi.visible).toBe(true);
    expect(multi.showConsole).toBe(false);
    expect(resolveTenantSwitcher({ enableTenant: true, tenantId: 0, tenants: [t(1)] }).visible).toBe(true);
  });

  it('过滤非法与重复的租户项', () => {
    const view = resolveTenantSwitcher({
      enableTenant: true,
      tenantId: 0,
      tenants: [t(1), t(1), { id: 0 }, { id: Number.NaN }, t(2)] as never,
    });
    expect(view.options.map((item) => item.id)).toEqual([1, 2]);
  });
});

describe('tenantErrorMessage', () => {
  const fallback = '切换租户失败';

  it('HTTP 4xx/5xx 保留后端响应体中的真实 message', () => {
    for (const status of [400, 403, 500, 503]) {
      const error = Object.assign(new Error(`Request failed with status code ${status}`), {
        isAxiosError: true,
        response: { status, data: { code: status, message: ` 后端消息${status} ` } },
      });
      expect(tenantErrorMessage(error, fallback)).toBe(`后端消息${status}`);
    }
  });

  it('HTTP 200 业务码错误（ApiError）取业务信封 message，缺失时用兜底', () => {
    const withMessage = Object.assign(new Error('x'), { name: 'ApiError', response: { code: 500, message: '无法切换到该租户' } });
    expect(tenantErrorMessage(withMessage, fallback)).toBe('无法切换到该租户');
    const noMessage = Object.assign(new Error('API error: 500'), { name: 'ApiError', response: { code: 500 } });
    expect(tenantErrorMessage(noMessage, fallback)).toBe(fallback);
  });

  it('网络错误、超时与无消息体的 HTTP 错误使用兜底文案，不泄露英文技术消息', () => {
    const network = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
    expect(tenantErrorMessage(network, fallback)).toBe(fallback);
    const timeout = Object.assign(new Error('timeout of 50000ms exceeded'), { isAxiosError: true, code: 'ECONNABORTED' });
    expect(tenantErrorMessage(timeout, fallback)).toBe(fallback);
    const html = Object.assign(new Error('Request failed with status code 502'), {
      isAxiosError: true,
      response: { status: 502, data: '<html>Bad Gateway</html>' },
    });
    expect(tenantErrorMessage(html, fallback)).toBe(fallback);
  });

  it('普通异常取其 message，空值与非异常用兜底', () => {
    expect(tenantErrorMessage(new Error('自定义错误'), fallback)).toBe('自定义错误');
    expect(tenantErrorMessage(new Error('  '), fallback)).toBe(fallback);
    expect(tenantErrorMessage(null, fallback)).toBe(fallback);
    expect(tenantErrorMessage('boom', fallback)).toBe(fallback);
  });
});

describe('我的租户词条', () => {
  const keys = [
    '我的租户',
    '查看你加入的全部租户，并在可切换的租户之间切换。',
    '当前租户',
    '返回管理后台',
    '加载租户失败',
    '切换租户失败',
    '租户',
    '加入时间',
    '停用原因',
    '已启用',
    '已停用',
    '成员关系已停用',
    '租户已停用',
    '不可切换',
    '当前系统未启用多租户',
    '你还没有加入任何租户。',
  ];

  // 繁体与简体同形的词条
  const sameInTraditional = new Set(['停用原因', '已停用']);

  it('英文与繁体词典均已补全，且不回退为简体源文', () => {
    for (const key of keys) {
      expect(translate('en-US', key), `en-US ${key}`).not.toBe(key);
      if (!sameInTraditional.has(key)) expect(translate('zh-TW', key), `zh-TW ${key}`).not.toBe(key);
    }
    expect(translate('zh-TW', '切换租户')).toBe('切換租戶');
    expect(translate('en-US', '角色')).toBe('Role');
  });
});
