import { describe, expect, it } from 'vitest';
import { parsePositiveUserId, resolveUserNav, resolveUserTargetId } from '@/utils/userNav';

const admin = { id: 1, displayName: '管理员', name: 'admin', isSystemAdmin: true, enableTenant: false };

describe('parsePositiveUserId', () => {
  it('解析正整数，拒绝 0、负数、小数与非数字', () => {
    expect(parsePositiveUserId('12')).toBe(12);
    expect(parsePositiveUserId(' 7 ')).toBe(7);
    expect(parsePositiveUserId(3)).toBe(3);
    expect(parsePositiveUserId('0')).toBeNull();
    expect(parsePositiveUserId('-1')).toBeNull();
    expect(parsePositiveUserId('1.5')).toBeNull();
    expect(parsePositiveUserId(2.5)).toBeNull();
    expect(parsePositiveUserId('abc')).toBeNull();
    expect(parsePositiveUserId('')).toBeNull();
    expect(parsePositiveUserId(null)).toBeNull();
    expect(parsePositiveUserId(undefined)).toBeNull();
    expect(parsePositiveUserId(Number.MAX_SAFE_INTEGER + 1)).toBeNull();
    expect(parsePositiveUserId('99999999999999999999')).toBeNull();
  });
});

describe('resolveUserNav 本人账户', () => {
  it('/profile 激活资料，多租户关闭时只有两项', () => {
    const nav = resolveUserNav({ pathname: '/profile', userInfo: { ...admin, enableTenant: false } });
    expect(nav?.kind).toBe('self');
    expect(nav?.activeKey).toBe('profile');
    expect(nav?.items.map((item) => item.key)).toEqual(['profile', 'security']);
    expect(nav?.items.map((item) => item.href)).toEqual(['/profile', '/profile/security']);
    expect(nav?.items.find((item) => item.active)?.key).toBe('profile');
  });

  it('enableTenant 为 true 时显示我的租户', () => {
    const nav = resolveUserNav({
      pathname: '/profile/security',
      userInfo: { ...admin, enableTenant: true },
    });
    expect(nav?.items.map((item) => item.key)).toEqual(['profile', 'security', 'tenants']);
    expect(nav?.activeKey).toBe('security');
    expect(nav?.items.find((item) => item.active)?.key).toBe('security');
  });

  it('已经在租户页时，即使 enableTenant 为 false 也保留当前项', () => {
    const nav = resolveUserNav({ pathname: '/profile/tenants/', userInfo: { ...admin, enableTenant: false } });
    expect(nav?.kind).toBe('self');
    expect(nav?.activeKey).toBe('tenants');
    expect(nav?.items.map((item) => item.key)).toEqual(['profile', 'security', 'tenants']);
    expect(nav?.items.find((item) => item.active)?.key).toBe('tenants');
  });

  it('未加载 userInfo 时仍渲染资料与安全，不带租户项', () => {
    const nav = resolveUserNav({ pathname: '/profile', userInfo: null });
    expect(nav?.kind).toBe('self');
    expect(nav?.items.map((item) => item.key)).toEqual(['profile', 'security']);
  });

  it('管理员在本人的账户页也只显示本人上下文', () => {
    const nav = resolveUserNav({ pathname: '/profile', search: '?userId=99', userInfo: admin });
    expect(nav?.kind).toBe('self');
    expect(nav?.items.every((item) => !item.href.includes('userId'))).toBe(true);
  });
});

describe('resolveUserNav 管理员用户上下文', () => {
  it('非系统管理员或无 isSystemAdmin 字段时一律隐藏', () => {
    expect(resolveUserNav({ pathname: '/Admin/UserConnect', search: '?userId=5', userInfo: { ...admin, isSystemAdmin: false } })).toBeNull();
    expect(
      resolveUserNav({
        pathname: '/Admin/UserConnect',
        search: '?userId=5',
        userInfo: { id: 2, displayName: '普通用户' },
      }),
    ).toBeNull();
    expect(resolveUserNav({ pathname: '/Admin/UserConnect', search: '?userId=5', userInfo: null })).toBeNull();
  });

  it('管理员在关联账号页看到完整六项，目标与链接正确', () => {
    const nav = resolveUserNav({ pathname: '/Admin/UserConnect', search: '?userId=5', userInfo: admin });
    expect(nav?.kind).toBe('admin');
    expect(nav?.targetId).toBe(5);
    expect(nav?.targetName).toBeUndefined();
    expect(nav?.activeKey).toBe('connects');
    expect(nav?.items.map((item) => item.key)).toEqual([
      'detail',
      'connects',
      'tokens',
      'oauth',
      'logs',
      'notifications',
    ]);
    expect(nav?.items.map((item) => item.href)).toEqual([
      '/Admin/User/Detail?Id=5',
      '/Admin/UserConnect?userId=5',
      '/Admin/UserToken?userId=5',
      '/Admin/OAuthLog?userId=5',
      '/Admin/Log?userId=5',
      '/Admin/NotificationRecord?userId=5&channel=InApp',
    ]);
    expect(nav?.items.filter((item) => item.active).map((item) => item.key)).toEqual(['connects']);
  });

  it.each([
    ['/Admin/UserToken', 'tokens'],
    ['/Admin/OAuthLog', 'oauth'],
    ['/Admin/Log', 'logs'],
    ['/Admin/NotificationRecord', 'notifications'],
  ])('%s 激活 %s', (pathname, active) => {
    const nav = resolveUserNav({ pathname, search: '?userId=6', userInfo: admin });
    expect(nav?.activeKey).toBe(active);
    expect(nav?.items.filter((item) => item.active).map((item) => item.key)).toEqual([active]);
  });

  it('Detail 使用 Id；Edit 也激活资料详情', () => {
    const detail = resolveUserNav({ pathname: '/Admin/User/Detail', search: '?Id=7', userInfo: admin });
    expect(detail?.targetId).toBe(7);
    expect(detail?.activeKey).toBe('detail');

    const edit = resolveUserNav({ pathname: '/Admin/User/Edit', search: '?Id=7', userInfo: admin });
    expect(edit?.targetId).toBe(7);
    expect(edit?.activeKey).toBe('detail');
    expect(edit?.items.find((item) => item.active)?.key).toBe('detail');
  });

  it('目标 ID 优先级：路由参数 > userId > Id/id', () => {
    expect(resolveUserTargetId('/Admin/User/Detail/9', '?userId=8&Id=7')).toBe(9);
    expect(resolveUserTargetId('/Admin/User/Detail', '?userId=8&Id=7')).toBe(8);
    expect(resolveUserTargetId('/Admin/User/Detail', '?Id=7')).toBe(7);
    expect(resolveUserTargetId('/Admin/User/Edit', '?id=7')).toBe(7);
    // 非 Detail/Edit 不读取 Id
    expect(resolveUserTargetId('/Admin/UserConnect', '?Id=7')).toBeNull();
    expect(resolveUserTargetId('/Admin/UserConnect', '?userId=7&Id=8')).toBe(7);
  });

  it('无目标或目标非法时不渲染', () => {
    for (const search of ['', '?userId=0', '?userId=-1', '?userId=abc', '?userId=1.5', '?userId=']) {
      expect(resolveUserNav({ pathname: '/Admin/UserConnect', search, userInfo: admin })).toBeNull();
    }
    expect(resolveUserNav({ pathname: '/Admin/User/Detail', search: '', userInfo: admin })).toBeNull();
    expect(resolveUserNav({ pathname: '/Admin/User/Detail/0', search: '', userInfo: admin })).toBeNull();
    expect(resolveUserNav({ pathname: '/Admin/User', search: '?Id=7', userInfo: admin })).toBeNull();
    expect(resolveUserNav({ pathname: '/Admin/Student', search: '?userId=7', userInfo: admin })).toBeNull();
    expect(resolveUserNav({ pathname: '/home', search: '?userId=7', userInfo: admin })).toBeNull();
  });

  it('切换导航时保留 lang，不携带当前页筛选分页与旧 channel', () => {
    const nav = resolveUserNav({
      pathname: '/Admin/UserConnect',
      search: '?userId=5&lang=en-US&page=3&channel=Mail',
      userInfo: admin,
    });
    const detail = nav?.items.find((item) => item.key === 'detail');
    const notifications = nav?.items.find((item) => item.key === 'notifications');
    expect(detail?.href).toBe('/Admin/User/Detail?lang=en-US&Id=5');
    expect(notifications?.href).toBe('/Admin/NotificationRecord?lang=en-US&userId=5&channel=InApp');
    expect(nav?.items.every((item) => item.href.includes('lang=en-US'))).toBe(true);
    expect(nav?.items.every((item) => !item.href.includes('page=3'))).toBe(true);
    expect(notifications?.href.includes('channel=Mail')).toBe(false);
  });

  it('查看自己时带出已知姓名，查看他人时不泄漏姓名', () => {
    const selfNav = resolveUserNav({ pathname: '/Admin/User/Detail', search: '?Id=1', userInfo: admin });
    expect(selfNav?.targetName).toBe('管理员');
    const otherNav = resolveUserNav({ pathname: '/Admin/User/Detail', search: '?Id=2', userInfo: admin });
    expect(otherNav?.targetName).toBeUndefined();
  });

  it('路径大小写与尾斜杠不影响匹配', () => {
    const nav = resolveUserNav({ pathname: '/admin/userconnect/', search: '?userId=5', userInfo: admin });
    expect(nav?.kind).toBe('admin');
    expect(nav?.activeKey).toBe('connects');
  });
});
