/**
 * 我的租户（/Auth/Tenants）数据归一、判定与切换请求构造。
 *
 * 后端 `SwitchTenant(Int32 tenantId)` 是简单参数，按查询字符串绑定；`tenantId=0`
 * 是合法的“管理后台”值，必须原样下发。后端按 X-Tenant > X-Tenant-Id > 查询参数 > Cookie
 * 解析租户，切换请求显式清空这两个头，避免旧租户头覆盖新的租户 Cookie。
 */
import { formatDate } from '@/utils/format';

/** 租户成员关系（对齐 /Auth/Tenants 的 items） */
export interface TenantMembership {
  /** 租户编号 */
  tenantId: number;
  /** 租户编码 */
  code?: string;
  /** 租户名称 */
  name?: string;
  /** 成员关系是否启用 */
  enable?: boolean;
  /** 租户是否启用 */
  tenantEnable?: boolean;
  /** 租户内角色名称 */
  roleNames?: string;
  /** 加入时间 */
  joinTime?: string;
  /** 是否当前租户（后端已按当前上下文计算） */
  isCurrent?: boolean;
  /** 是否允许切换（后端已综合成员与租户状态计算，以后端为准） */
  canSwitch?: boolean;
}

/** /Auth/Tenants 响应 */
export interface TenantMembershipResult {
  /** 是否启用多租户 */
  enableTenant: boolean;
  /** 当前租户编号。0=管理后台 */
  currentTenantId: number;
  /** 租户模式。0=未设置，1=管理后台，2=租户 */
  tenantMode: number;
  /** 是否系统管理员 */
  isSystemAdmin: boolean;
  /** 全部成员关系（含停用关系与停用租户） */
  items: TenantMembership[];
}

/** 停用原因：成员关系停用 / 租户停用 */
export type TenantDisabledReason = 'membership' | 'tenant';

/** 页面展示行：在成员关系上补齐状态与格式化文本 */
export interface TenantRow extends TenantMembership {
  /** 成员关系与租户同时启用 */
  enabled: boolean;
  /** 停用原因，启用时为空 */
  disabledReasons: TenantDisabledReason[];
  /** 是否当前租户 */
  isCurrent: boolean;
  /** 当前行是否可切换（已排除当前租户，且以后端 canSwitch 为准） */
  canSwitch: boolean;
  /** 加入时间文本 */
  joinTimeText: string;
}

/** 切换请求：查询参数携带 tenantId，并清空可能残留的旧租户头 */
export interface TenantSwitchRequest {
  params: { tenantId: number };
  headers: Record<string, string>;
}

/** /Auth/Info 中与本功能相关的用户字段 */
export interface TenantUserLike {
  tenantId?: number;
  tenantName?: string;
  tenantCode?: string;
  isSystemAdmin?: boolean;
}

/** 当前租户展示信息 */
export interface TenantCurrentView {
  name: string;
  code: string;
  /** 当前处于管理后台（tenantId=0） */
  isAdminConsole: boolean;
}

/** 判定当前租户。显式 isCurrent 优先，其次比较编号 */
export function isCurrentTenant(item: TenantMembership, currentTenantId?: number): boolean {
  if (item.isCurrent === true) return true;
  const current = Number(currentTenantId ?? 0);
  return current > 0 && item.tenantId === current;
}

/** 成员关系与租户是否同时启用（缺省字段按启用处理，兼容旧响应） */
export function isMembershipEnabled(item: TenantMembership): boolean {
  return item.enable !== false && item.tenantEnable !== false;
}

/** 停用原因列表：成员关系停用、租户停用可同时存在 */
export function getDisabledReasons(item: TenantMembership): TenantDisabledReason[] {
  const reasons: TenantDisabledReason[] = [];
  if (item.enable === false) reasons.push('membership');
  if (item.tenantEnable === false) reasons.push('tenant');
  return reasons;
}

/** 是否可切换：当前租户不可切换，且后端 canSwitch 必须为 true（不自行推导） */
export function canSwitchTenant(item: TenantMembership, currentTenantId?: number): boolean {
  return !isCurrentTenant(item, currentTenantId) && item.canSwitch === true;
}

/** 租户显示名称：名称 → 编码 → #编号 */
export function tenantNameOf(item: TenantMembership): string {
  return item.name || item.code || `#${item.tenantId}`;
}

/** 归一化 /Auth/Tenants 响应，容忍空数据、缺失集合与非法条目 */
export function normalizeTenantResult(value?: Partial<TenantMembershipResult> | null): TenantMembershipResult {
  const current = Number(value?.currentTenantId ?? 0);
  const items = Array.isArray(value?.items)
    ? value.items.filter((item): item is TenantMembership => !!item && typeof item === 'object' && Number.isFinite(Number(item.tenantId)))
    : [];
  return {
    enableTenant: value?.enableTenant === true,
    currentTenantId: Number.isFinite(current) && current > 0 ? current : 0,
    tenantMode: Number(value?.tenantMode ?? 0) || 0,
    isSystemAdmin: value?.isSystemAdmin === true,
    items: items.map((item) => ({ ...item, tenantId: Number(item.tenantId) })),
  };
}

/** 转为页面展示行（保持后端顺序，不分页不截断） */
export function toTenantRows(value?: Partial<TenantMembershipResult> | null): TenantRow[] {
  const data = normalizeTenantResult(value);
  return data.items.map((item) => ({
    ...item,
    enabled: isMembershipEnabled(item),
    disabledReasons: getDisabledReasons(item),
    isCurrent: isCurrentTenant(item, data.currentTenantId),
    canSwitch: canSwitchTenant(item, data.currentTenantId),
    joinTimeText: formatDate(item.joinTime) || '-',
  }));
}

/** 系统管理员在租户内时显示“返回管理后台”入口 */
export function showSystemTenantConsole(value?: Partial<TenantMembershipResult> | null): boolean {
  if (value?.enableTenant !== true || value.isSystemAdmin !== true) return false;
  return Number(value.currentTenantId ?? 0) !== 0;
}

/** 当前租户的成员关系；管理后台或未匹配时返回 null */
export function findCurrentTenant(value?: Partial<TenantMembershipResult> | null): TenantMembership | null {
  if (!value) return null;
  const data = normalizeTenantResult(value);
  return data.items.find((item) => isCurrentTenant(item, data.currentTenantId)) ?? null;
}

/**
 * 解析当前租户名称。
 *
 * 系统管理员可进入本人不是成员的租户，此时 items 中没有对应关系，
 * 必须回退 /Auth/Info 的 tenantName（其次 tenantCode），不能显示空白或 '-'。
 */
export function resolveCurrentTenant(
  value?: Partial<TenantMembershipResult> | null,
  user?: TenantUserLike | null,
): TenantCurrentView {
  const item = findCurrentTenant(value);
  if (item) return { name: tenantNameOf(item), code: item.code || '', isAdminConsole: false };

  const current = value?.currentTenantId != null ? Number(value.currentTenantId) : Number(user?.tenantId ?? 0);
  if (!(current > 0)) return { name: '', code: '', isAdminConsole: true };

  return {
    name: user?.tenantName || user?.tenantCode || `#${current}`,
    code: user?.tenantCode || '',
    isAdminConsole: false,
  };
}

/**
 * 构造切换请求。
 *
 * tenantId=0 必须原样保留（不能按真值过滤）；清空 X-Tenant / X-Tenant-Id，避免旧租户头
 * 在服务端优先于查询参数与新写入的 Cookie。
 */
export function buildSwitchTenantRequest(tenantId: number): TenantSwitchRequest {
  if (!Number.isInteger(tenantId) || tenantId < 0) throw new RangeError(`Invalid tenantId: ${tenantId}`);
  return {
    params: { tenantId },
    headers: { 'X-Tenant': '', 'X-Tenant-Id': '' },
  };
}

/** 读取非空字符串 */
function nonEmptyText(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

/** 切换响应是否成功：必须是 `{ code: 0, data: true }`；204、空体、HTML 错页与 code!=0 都按失败 */
export function isSwitchTenantSuccess(res: unknown): boolean {
  if (!res || typeof res !== 'object') return false;
  const body = res as { code?: unknown; data?: unknown };
  return body.code === 0 && body.data === true;
}

/**
 * /Auth/Tenants 响应是否有效：必须是 `code=0` 且 data 含全部必需字段
 * （`enableTenant`/`isSystemAdmin` 为布尔，`currentTenantId` 为非负整数，`items` 为数组且每项有数字 tenantId）。
 * HTML 错页、空体、缺字段都按加载失败，不能默认成“未开启多租户”或“非管理员”。
 */
export function isTenantsResponseOk(res: unknown): boolean {
  if (!res || typeof res !== 'object') return false;
  const body = res as { code?: unknown; data?: unknown };
  if (body.code !== 0 || !body.data || typeof body.data !== 'object' || Array.isArray(body.data)) return false;

  const data = body.data as Record<string, unknown>;
  const current = data.currentTenantId;
  return (
    typeof data.enableTenant === 'boolean' &&
    typeof data.isSystemAdmin === 'boolean' &&
    typeof current === 'number' &&
    Number.isInteger(current) &&
    current >= 0 &&
    Array.isArray(data.items) &&
    data.items.every((item) => !!item && typeof item === 'object' && Number.isFinite(Number((item as { tenantId?: unknown }).tenantId)))
  );
}

/** 顶栏租户切换器所需的用户字段（/Auth/Info） */
export interface TenantSwitcherUser {
  enableTenant?: boolean;
  tenantId?: number;
  isSystemAdmin?: boolean;
  /** 后端 GetSwitchable 结果，只含可切换租户 */
  tenants?: Array<{ id: number; code?: string; name?: string }>;
}

/** 顶栏租户切换器视图 */
export interface TenantSwitcherView {
  /** 是否显示切换器 */
  visible: boolean;
  /** 可切换租户（含当前租户，便于标记选中） */
  options: Array<{ id: number; code?: string; name?: string }>;
  /** 是否提供“返回管理后台”（系统管理员处于租户内） */
  showConsole: boolean;
}

/**
 * 解析顶栏切换器。
 *
 * 只要存在不同于当前租户的可切换目标，或系统管理员处于租户内可返回管理后台，就显示；
 * 管理员在管理后台/非成员租户中只有一个可切换目标时也必须显示。
 */
export function resolveTenantSwitcher(user?: TenantSwitcherUser | null): TenantSwitcherView {
  if (user?.enableTenant !== true) return { visible: false, options: [], showConsole: false };

  const current = Number(user.tenantId ?? 0);
  const seen = new Set<number>();
  const options = (user.tenants ?? []).filter((item) => {
    const id = Number(item?.id);
    if (!Number.isFinite(id) || id <= 0 || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const showConsole = user.isSystemAdmin === true && current > 0;
  const hasTarget = options.some((item) => item.id !== current);
  return { visible: hasTarget || showConsole, options, showConsole };
}

/**
 * 从业务错误、HTTP 错误或通用异常中提取用户可读消息。
 *
 * 优先后端真实 message（HTTP 4xx/5xx 的响应体或 HTTP 200 的业务码）；
 * 网络错误、超时与没有消息体的 HTTP 错误使用调用方传入的本地化兜底文案。
 */
export function tenantErrorMessage(error: unknown, fallback: string): string {
  const err = error as {
    name?: unknown;
    message?: unknown;
    isAxiosError?: unknown;
    response?: { data?: unknown; message?: unknown } | null;
  } | null;

  // 共享包 ApiError：response 就是后端业务信封，message 缺失时其 message 是“API error: code”
  if (err?.name === 'ApiError') return nonEmptyText(err.response?.message) || fallback;

  const body = err?.response?.data;
  const bodyMessage = nonEmptyText((body as { message?: unknown } | null | undefined)?.message);
  if (bodyMessage) return bodyMessage;

  // Axios 的网络/超时/状态码异常消息是英文技术文案，不直接展示
  if (err?.isAxiosError === true) return fallback;
  if (error instanceof Error) return nonEmptyText(error.message) || fallback;
  return fallback;
}
