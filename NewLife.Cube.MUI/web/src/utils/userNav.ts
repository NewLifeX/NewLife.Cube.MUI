/**
 * 用户导航（UserNav）领域逻辑
 *
 * 两种互斥上下文：
 * 1. 本人账户：个人资料 / 账号安全 / 我的租户（多租户开启才出现）。
 * 2. 系统管理员查看指定用户：资料详情 / 关联账号 / 令牌 / OAuth 日志 / 操作日志 / 通知记录。
 *
 * 这里只做纯计算（不读 DOM、不发请求），组件按返回值渲染。
 */

/** 用户导航上下文 */
export type UserNavKind = 'self' | 'admin';

/** 用户导航项标识 */
export type UserNavKey = 'profile' | 'security' | 'tenants' | 'detail' | 'connects' | 'tokens' | 'oauth' | 'logs' | 'notifications';

/** 导航项 */
export interface UserNavItem {
  /** 项标识，用于测试与图标映射 */
  key: UserNavKey;
  /** 中文词条键（视图层用 t() 翻译） */
  label: string;
  /** 站内路由地址（已带上下文参数） */
  href: string;
  /** 是否为当前页面 */
  active: boolean;
}

/** 解析所需的最小用户信息 */
export interface UserNavUser {
  id?: number | null;
  displayName?: string | null;
  name?: string | null;
  isSystemAdmin?: boolean | null;
  enableTenant?: boolean | null;
}

/** 解析入参 */
export interface ResolveUserNavOptions {
  pathname: string;
  search?: string;
  userInfo?: UserNavUser | null;
}

/** 解析结果 */
export interface UserNavModel {
  kind: UserNavKind;
  items: UserNavItem[];
  /** 当前激活项 */
  activeKey: UserNavKey;
  /** 管理员上下文的目标用户编号 */
  targetId?: number;
  /** 已知目标姓名（仅本人或拿得到时提供，匿名目标由视图层回退「用户 #id」） */
  targetName?: string;
}

const SELF_KEYS: Record<string, UserNavKey> = {
  '/profile': 'profile',
  '/profile/security': 'security',
  '/profile/tenants': 'tenants',
};

/**
 * 归一化路径：忽略大小写差异并去掉尾斜杠
 *
 * @param pathname 当前路径
 * @returns 归一化后的路径
 */
function normalizePath(pathname: string): string {
  const path = (pathname || '/').split('?')[0].split('#')[0].trim();
  const lower = path.toLowerCase();
  return lower.length > 1 ? lower.replace(/\/+$/, '') : lower || '/';
}

/**
 * 解析正整数目标 ID；0、负数、小数、非数字与超出安全整数的值均无效
 *
 * @param value 原始值（字符串或数字）
 * @returns 正整数 ID；无效时返回 null
 */
export function parsePositiveUserId(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!/^\d+$/.test(text)) return null;
  const id = Number(text);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** 管理员用户相关路由的解析结果 */
interface AdminRouteInfo {
  key: UserNavKey;
  routeId: number | null;
  /** 仅 Detail / Edit 允许以 Id / id 作为回退参数 */
  allowPlainId: boolean;
}

/**
 * 识别管理员用户相关路径
 *
 * @param pathname 当前路径
 * @returns 路由信息；不是用户相关路径时返回 null
 */
function parseAdminRoute(pathname: string): AdminRouteInfo | null {
  const path = normalizePath(pathname);
  const controllers: Record<string, UserNavKey> = {
    '/admin/userconnect': 'connects',
    '/admin/usertoken': 'tokens',
    '/admin/oauthlog': 'oauth',
    '/admin/log': 'logs',
    '/admin/notificationrecord': 'notifications',
  };
  if (controllers[path]) return { key: controllers[path], routeId: null, allowPlainId: false };

  const detail = /^\/admin\/user\/(detail|edit)(?:\/(\d+))?$/.exec(path);
  if (detail) {
    const routeId = detail[2] != null ? parsePositiveUserId(detail[2]) : null;
    return { key: 'detail', routeId, allowPlainId: true };
  }

  return null;
}

/**
 * 解析管理员上下文的目标用户编号
 *
 * 优先级：路由参数 → 查询 userId → 仅 Detail / Edit 回退查询 Id / id。
 *
 * @param pathname 当前路径
 * @param search 当前查询串
 * @returns 正整数目标 ID；不满足条件返回 null
 */
export function resolveUserTargetId(pathname: string, search = ''): number | null {
  const route = parseAdminRoute(pathname);
  if (!route) return null;
  if (route.routeId != null) return route.routeId;

  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search || '');
  const userId = parsePositiveUserId(params.get('userId'));
  if (userId != null) return userId;
  if (route.allowPlainId) {
    return parsePositiveUserId(params.get('Id')) ?? parsePositiveUserId(params.get('id'));
  }
  return null;
}

/**
 * 生成带上下文参数的站内链接
 *
 * 只保留与目标无关但必要的 `lang` 参数；当前页筛选、分页、channel 等不会被带到其它维度，
 * 避免把上一页面的查询条件误用在另一个实体列表上。
 *
 * @param path 目标路径
 * @param extra 必须携带的上下文参数
 * @param search 当前查询串
 * @returns 目标地址
 */
function buildHref(path: string, extra: Record<string, string>, search: string): string {
  const current = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search || '');
  const next = new URLSearchParams();
  const lang = current.get('lang');
  if (lang) next.set('lang', lang);
  for (const [key, value] of Object.entries(extra)) next.set(key, value);
  const query = next.toString();
  return query ? `${path}?${query}` : path;
}

/**
 * 生成管理员上下文导航
 *
 * @param pathname 当前路径
 * @param search 当前查询串
 * @param userInfo 当前登录用户
 * @returns 导航模型；无权限、无目标或不在用户相关页面时返回 null
 */
function resolveAdminNav(pathname: string, search: string, userInfo?: UserNavUser | null): UserNavModel | null {
  if (userInfo?.isSystemAdmin !== true) return null;

  const route = parseAdminRoute(pathname);
  if (!route) return null;

  const targetId = resolveUserTargetId(pathname, search);
  if (targetId == null) return null;

  const ownId = parsePositiveUserId(userInfo.id);
  const isSelf = ownId === targetId;
  const targetName = isSelf ? userInfo.displayName || userInfo.name || undefined : undefined;

  const definitions: Array<{ key: UserNavKey; label: string; path: string; extra: Record<string, string> }> = [
    { key: 'detail', label: '资料详情', path: '/Admin/User/Detail', extra: { Id: String(targetId) } },
    { key: 'connects', label: '关联账号', path: '/Admin/UserConnect', extra: { userId: String(targetId) } },
    { key: 'tokens', label: '令牌', path: '/Admin/UserToken', extra: { userId: String(targetId) } },
    { key: 'oauth', label: 'OAuth 日志', path: '/Admin/OAuthLog', extra: { userId: String(targetId) } },
    { key: 'logs', label: '操作日志', path: '/Admin/Log', extra: { userId: String(targetId) } },
    {
      key: 'notifications',
      label: '通知记录',
      path: '/Admin/NotificationRecord',
      extra: { userId: String(targetId), channel: 'InApp' },
    },
  ];

  return {
    kind: 'admin',
    activeKey: route.key,
    targetId,
    ...(targetName ? { targetName } : {}),
    items: definitions.map((item) => ({
      key: item.key,
      label: item.label,
      href: buildHref(item.path, item.extra, search),
      active: item.key === route.key,
    })),
  };
}

/**
 * 解析用户导航模型
 *
 * @param options 当前路径、查询串与登录用户
 * @returns 导航模型；无需展示时返回 null
 */
export function resolveUserNav({ pathname, search = '', userInfo }: ResolveUserNavOptions): UserNavModel | null {
  const path = normalizePath(pathname);

  const selfKey = SELF_KEYS[path];
  if (selfKey) {
    const items: UserNavItem[] = [
      { key: 'profile', label: '资料', href: '/profile', active: selfKey === 'profile' },
      { key: 'security', label: '账号安全', href: '/profile/security', active: selfKey === 'security' },
    ];
    // 多租户关闭时不显示租户入口；但已经位于租户页时必须保留，避免开关读取瞬间闪隐
    if (userInfo?.enableTenant === true || selfKey === 'tenants') {
      items.push({ key: 'tenants', label: '我的租户', href: '/profile/tenants', active: selfKey === 'tenants' });
    }
    return { kind: 'self', activeKey: selfKey, items };
  }

  return resolveAdminNav(pathname, search, userInfo);
}
