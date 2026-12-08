/**
 * 成员管理入口与租户关系预填（SPA-63r）
 *
 * - 租户列表行给出「成员管理」入口地址；
 * - 成员页按用户模糊搜索后加入（搜索复用 `/Cube/UserSearch`）；
 * - 租户关系新增表单用 `tenantId` 查询参数预填关联键。
 */
import { readAnyCase, toMapKeyValue } from '@/utils/mapProvider';

/** MUI 成员管理页路由 */
export const TENANT_MEMBERS_PATH = '/admin/tenants/members';

/**
 * 租户可用角色过滤（对齐后端 TenantMemberRules.RoleScopeReason）
 *
 * 租户 `roleIds` 为空表示不限制，可授予任意角色；否则只允许授予租户已授权的角色。
 * 同时按租户上下文过滤（角色行自带 tenantId 时只保留本租户与平台级角色）。
 *
 * @param roles 角色列表
 * @param tenantRoleIds 租户 RoleIds（逗号分隔，可空）
 * @param tenantId 当前租户编号
 * @returns 可授予的角色
 */
export function filterTenantRoles<T extends { id: number; tenantId?: number }>(
  roles: T[],
  tenantRoleIds: unknown,
  tenantId = 0,
): T[] {
  const allow = parseRoleIds(tenantRoleIds);
  return roles.filter((role) => {
    // 租户显式限定角色时只保留白名单内的角色
    if (allow && allow.size && !allow.has(role.id)) return false;
    // 角色带租户归属时，只保留本租户或平台级（tenantId=0）角色
    if (tenantId > 0 && role.tenantId !== undefined && role.tenantId > 0 && role.tenantId !== tenantId) return false;
    return true;
  });
}

/** 解析逗号分隔的角色编号 */
export function parseRoleIds(raw: unknown): Set<number> | null {
  if (raw === null || raw === undefined) return null;
  if (Array.isArray(raw)) {
    const ids = raw.map((item) => Number(item)).filter((id) => Number.isInteger(id) && id > 0);
    return new Set(ids);
  }
  const text = String(raw).trim();
  if (!text) return new Set();
  const ids = text
    .split(/[,，;；]/)
    .map((item) => Number(item.trim()))
    .filter((id) => Number.isInteger(id) && id > 0);
  return new Set(ids);
}

/**
 * 成员行保护判定（与后端一致）
 *
 * - `admin`：租户管理员，不可停用、不可移除；
 * - `self`：当前登录用户本人，可停用自己但不可移除自己；
 * - `null`：可操作。
 *
 * @param memberUserId 成员用户编号
 * @param managerId 租户管理员用户编号（0 表示未设置）
 * @param currentUserId 当前登录用户编号
 * @returns 保护类型
 */
export function memberGuard(memberUserId: number, managerId: number, currentUserId: number): 'admin' | 'self' | null {
  if (managerId > 0 && managerId === memberUserId) return 'admin';
  if (currentUserId > 0 && currentUserId === memberUserId) return 'self';
  return null;
}

/**
 * 是否允许停用/启用该成员
 *
 * @param memberUserId 成员用户编号
 * @param managerId 租户管理员用户编号
 * @param currentUserId 当前登录用户编号
 * @returns 允许时返回 true（租户管理员不可停用，本人可以）
 */
export function canToggleMember(memberUserId: number, managerId: number, currentUserId: number): boolean {
  return memberGuard(memberUserId, managerId, currentUserId) !== 'admin';
}

/**
 * 是否允许移除该成员
 *
 * @param memberUserId 成员用户编号
 * @param managerId 租户管理员用户编号
 * @param currentUserId 当前登录用户编号
 * @returns 允许时返回 true（租户管理员与本人均不可移除）
 */
export function canRemoveMember(memberUserId: number, managerId: number, currentUserId: number): boolean {
  return memberGuard(memberUserId, managerId, currentUserId) === null;
}

/**
 * 生成成员管理页地址
 *
 * @param tenantId 租户编号
 * @returns `/admin/tenants/members?tenantId=N`；编号无效返回空串
 */
export function tenantMembersPath(tenantId: unknown): string {
  const id = Number(tenantId);
  if (!Number.isFinite(id) || id <= 0) return '';
  return `${TENANT_MEMBERS_PATH}?tenantId=${id}`;
}

/**
 * 从地址查询串读取租户编号
 *
 * @param search `?tenantId=N` 形式的查询串（可省略前导 `?`）
 * @returns 正整数编号；缺失或非法返回 0（表示管理后台，不是有效租户）
 */
export function readTenantIdFromQuery(search: string | null | undefined): number {
  const text = String(search ?? '').replace(/^\?/, '');
  const id = Number(new URLSearchParams(text).get('tenantId') ?? 0);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

/**
 * 读取租户关系的租户键字段名
 *
 * 租户关系实体（TenantUser）通过 Map 指向 Tenant，元数据里通常形如
 * `{ name: 'TenantName', mapField: 'TenantId', mapProvider: {...} }`。
 *
 * @param field 字段元数据
 * @returns 提交用的关联键名；无映射时回退字段名
 */
export function tenantRelationKey(field: object | null | undefined): string {
  const mapped = String(readAnyCase(field, 'mapField') ?? '').trim();
  return mapped || String(readAnyCase(field, 'name') ?? '');
}

/**
 * 判断字段是否为租户关系表单里的「租户」字段
 *
 * @param field 字段元数据
 * @param tenantFieldName `/meta` 页面设置里显式指定的租户字段（可选）
 * @returns 命中租户字段返回 true
 */
export function isTenantRelationField(
  field: object | null | undefined,
  tenantFieldName?: string | null,
): boolean {
  if (!field) return false;
  const key = tenantRelationKey(field);
  const explicit = String(tenantFieldName ?? '').trim();
  if (explicit && key.toLowerCase() === explicit.toLowerCase()) return true;
  return key.toLowerCase() === 'tenantid';
}

/**
 * 按查询参数为新增表单预填租户关联键
 *
 * 只预填租户字段本身，不覆盖其它已填值；没有 `tenantId` 参数时保持原样。
 *
 * @param model 表单初始值
 * @param fields 新增表单字段
 * @param search 当前地址查询串
 * @param tenantFieldName 显式租户字段名（可选）
 * @returns 预填后的新对象（不修改入参）
 */
export function applyTenantQueryDefaults(
  model: Record<string, unknown>,
  fields: Array<{ field: object }>,
  search: string | null | undefined,
  tenantFieldName?: string | null,
): Record<string, unknown> {
  const tenantId = readTenantIdFromQuery(search);
  if (!tenantId) return model;
  const target = fields.find((item) => isTenantRelationField(item.field, tenantFieldName));
  if (!target) return model;
  const key = tenantRelationKey(target.field);
  if (!key) return model;
  // 已有值（编辑回显或用户填写）时尊重原值
  const existing = model[key];
  if (existing !== undefined && existing !== null && existing !== '') return model;
  return { ...model, [key]: toMapKeyValue(tenantId) };
}

