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

