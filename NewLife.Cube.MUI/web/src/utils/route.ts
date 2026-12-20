/**
 * 页面路由解析（AI 助手目标页面与页面类型）
 *
 * 后端全局端点 `/Ai/AiChat` 依据 area/controller 解析目标控制器能力：
 * - 列表页 `/Admin/User` → area=Admin, controller=User
 * - 详情页 `/Admin/User/Detail/1` 或 `?id=1` → 仍为 User，页面类型 detail
 */

/** AI 请求页面类型（对齐后端 CubeAiChatRequest.Page） */
export type AiPageKind = 'list' | 'form' | 'detail';

/**
 * 去掉路径末尾斜杠，用于内置路由的标题/面包屑匹配（`/profile/tenants/` 与 `/profile/tenants` 等价）
 *
 * @param pathname 路由路径
 * @returns 去尾斜杠后的路径；根路径保持 `/`
 */
export function trimTrailingSlash(pathname: string): string {
  return (pathname || '').replace(/\/+$/, '') || '/';
}

/**
 * 归一化菜单/快捷入口地址，兼容历史 ASP.NET 根路径前缀。
 *
 * 例：`/~/Admin/Log`、`~/Admin/Log` → `/Admin/Log`；外链保持原样。
 *
 * @param url 原始地址
 * @returns 可直接用于站内路由的地址
 */
export function normalizeAppPath(url: string): string {
  const text = (url || '').trim();
  if (!text || /^(?:https?:)?\/\//i.test(text) || /^(?:mailto|tel):/i.test(text)) return text;
  let path = text;
  if (path.startsWith('/~/')) path = path.slice(3);
  else if (path.startsWith('~/')) path = path.slice(2);
  return path.startsWith('/') ? path : `/${path}`;
}

export interface AiTarget {
  /** 区域名，如 Admin；非区域页面为空 */
  area: string;
  /** 控制器名，如 User */
  controller: string;
  /** 去掉表单/详情动作段后的页面基础路径 */
  basePath: string;
}

/** 路径段转 PascalCase（Admin/user → Admin/User） */
function toPascalCase(text: string): string {
  return text
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}

/**
 * 去掉编辑/新增/详情动作段，得到实体页面基础路径
 *
 * @param pathname 当前路径
 * @returns 基础路径
 */
export function entityBasePath(pathname: string): string {
  let path = (pathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '');
  path = path.replace(/\/+(detail|edit)\/\d+$/i, '');
  path = path.replace(/\/+(edit|add|new|detail)$/i, '');
  return path || '/';
}

/**
 * 解析 AI 请求的目标页面
 *
 * @param pathname 当前路径
 * @returns area/controller 与基础路径
 * @example
 * resolveAiTarget('/Admin/User/Edit') // { area: 'Admin', controller: 'User', basePath: '/Admin/User' }
 */
export function resolveAiTarget(pathname: string): AiTarget {
  const basePath = entityBasePath(pathname);
  const segs = basePath
    .split('?')[0]
    .split('/')
    .filter(Boolean)
    .map(toPascalCase)
    .slice(0, 2);

  const controller = segs.length > 1 ? segs[1] : (segs[0] ?? '');
  const area = segs.length > 1 ? segs[0] : '';
  return { area, controller, basePath };
}

/** 是否为表单类路径（含显式编辑/新增动作段或 id 查询参数） */
export function isFormPath(pathname: string, search = ''): boolean {
  if (/\/+(edit|add|new)$/i.test(pathname)) return true;
  const query = search.startsWith('?') ? search.slice(1) : search;
  return new URLSearchParams(query).get('id') !== null;
}

/**
 * 判定当前页面类型
 *
 * @param pathname 当前路径
 * @param search 当前查询串
 * @returns detail / form / list
 */
export function resolvePageKind(pathname: string, search = ''): AiPageKind {
  if (/\/+detail(?:\/\d+)?$/i.test(pathname)) return 'detail';
  return isFormPath(pathname, search) ? 'form' : 'list';
}

/**
 * 读取当前记录编号：优先 `?id=`，其次 `/Detail/{id}`
 *
 * @param pathname 当前路径
 * @param search 当前查询串
 * @returns 记录编号；无记录返回 0
 */
export function resolveRecordId(pathname: string, search = ''): number {
  const query = search.startsWith('?') ? search.slice(1) : search;
  const id = Number(new URLSearchParams(query).get('id') ?? 0) || 0;
  if (id > 0) return id;
  const match = pathname.match(/\/+detail\/(\d+)/i);
  return match ? Number(match[1]) || 0 : 0;
}

/** 列表查询条件桥：列表页写入当前筛选参数，AI 请求时读取（按实体路径隔离） */
let listQuery: { key: string; query: Record<string, unknown> } | null = null;

function targetKey(pathname: string): string {
  const target = resolveAiTarget(pathname);
  return `${target.area}/${target.controller}`.replace(/^\/+/, '').toLowerCase();
}

/**
 * 登记列表页当前筛选条件
 *
 * @param pathname 列表页路径
 * @param query 当前搜索参数
 */
export function setAiListQuery(pathname: string, query: Record<string, unknown>): void {
  listQuery = { key: targetKey(pathname), query: { ...query } };
}

/**
 * 清除列表查询条件（仅当路径匹配时）
 *
 * @param pathname 列表页路径
 */
export function clearAiListQuery(pathname: string): void {
  if (listQuery?.key === targetKey(pathname)) listQuery = null;
}

/**
 * 读取列表页当前筛选条件
 *
 * @param pathname 列表页路径
 * @returns 当前筛选参数；无登记或路径不匹配时返回空对象
 */
export function getAiListQuery(pathname: string): Record<string, unknown> {
  return listQuery?.key === targetKey(pathname) ? listQuery.query : {};
}

/**
 * 序列化查询参数为后端 Pager 可解析的查询串
 *
 * @param params 搜索参数
 * @returns 查询串（未做 URL 编码）
 */
export function stringifyAiQuery(params: Record<string, unknown>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        if (item === null || item === undefined || item === '') return;
        sp.append(`${key}[${index}]`, String(item));
      });
    } else if (typeof value === 'object') {
      sp.append(key, JSON.stringify(value));
    } else {
      sp.append(key, String(value));
    }
  }
  return sp.toString().replace(/\+/g, '%20');
}

/**
 * 把列表查询参数编码为后端要求的 Base64（_query）
 *
 * @param params 搜索参数
 * @returns UTF-8 Base64 字符串；无参数时返回空串
 */
export function encodeAiQuery(params: Record<string, unknown>): string {
  const text = stringifyAiQuery(params);
  if (!text) return '';
  if (typeof btoa === 'undefined') return '';
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}
