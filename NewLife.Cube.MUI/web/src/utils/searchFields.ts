/**
 * 列表搜索项分组与用户远程搜索辅助
 *
 * 关键字项（kind=keyword）固定在查询按钮左侧，不参与条件折叠；
 * itemType=user 的字段走 `/Cube/UserSearch` 远程模糊选择，提交用户编号。
 */
import type { FieldMapping } from '@newlifex/cube';

/** 搜索字段分组 */
export interface SearchFieldGroups {
  /** 关键字查询项（kind=keyword），无此声明时为 undefined */
  keyword?: FieldMapping;
  /** 普通条件（含区间），保持元数据顺序 */
  conditions: FieldMapping[];
}

/**
 * 按元数据 `kind` 拆分搜索项
 *
 * @param fields `/meta` 下发的搜索字段
 * @returns 关键字与普通条件两组，组内保持原顺序
 */
export function splitSearchFields(fields: FieldMapping[]): SearchFieldGroups {
  const groups: SearchFieldGroups = { conditions: [] };
  for (const mapping of fields) {
    if (mapping.field.kind === 'keyword') groups.keyword = mapping;
    else groups.conditions.push(mapping);
  }
  return groups;
}

/**
 * 是否大基数关联用户字段（itemType=user）
 *
 * @param mapping 搜索字段映射
 * @returns 需要远程用户选择时返回 true
 */
export function isUserSearchField(mapping: FieldMapping): boolean {
  return String(mapping.field.itemType ?? '').trim().toLowerCase() === 'user';
}

/** 用户下拉选项 */
export interface UserOption {
  /** 用户编号（提交值） */
  value: number;
  /** 展示文本：昵称/姓名（代码） */
  label: string;
}

/**
 * 用户建议行 → 下拉选项
 *
 * @param row `/Cube/UserSearch` 返回的用户行
 * @returns 编号有效时返回选项；否则返回 null
 */
export function toUserOption(row: Record<string, unknown>): UserOption | null {
  const id = Number(row.id ?? row.Id ?? 0);
  if (!Number.isFinite(id) || id <= 0) return null;
  const name = String(row.displayName ?? row.DisplayName ?? row.name ?? row.Name ?? '').trim();
  const code = String(row.code ?? row.Code ?? '').trim();
  const label = name && code && name !== code ? `${name}（${code}）` : name || code || `#${id}`;
  return { value: id, label };
}

/** 外部用户编号归一：仅接受正整数编号 */
export function toUserId(value?: unknown): number | undefined {
  const id = Number(value);
  return Number.isFinite(id) && id > 0 ? id : undefined;
}

/** 用户搜索响应归一：兼容 `{ data: [...] }` 信封与直接数组 */
function readUserRows(payload: unknown): Array<Record<string, unknown>> {
  const body = payload as { data?: unknown } | null | undefined;
  const list = Array.isArray(payload) ? payload : Array.isArray(body?.data) ? body.data : [];
  return list.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object');
}

/**
 * 远程结果合并为下拉选项
 *
 * 当前选中用户可能不在前 20 条建议中，此时保留原选项，避免回显退化为空白。
 */
export function mergeUserOptions(payload: unknown, previous: UserOption[], selectedId?: number): UserOption[] {
  const list = readUserRows(payload)
    .map(toUserOption)
    .filter((item): item is UserOption => item != null);
  if (selectedId && !list.some((item) => item.value === selectedId)) {
    const current = previous.find((item) => item.value === selectedId);
    if (current) list.unshift(current);
  }
  return list;
}

/** 请求失败时只保留已有选中项，不伪造远程结果 */
export function keepSelectedUser(previous: UserOption[], selectedId?: number): UserOption[] {
  const current = selectedId ? previous.find((item) => item.value === selectedId) : undefined;
  return current ? [current] : [];
}
/**
 * 表单是否使用用户远程选择。
 *
 * 显式 itemType=user 优先于 mapField；关联键由调用方按 mapValueKey 提供和回写。
 * 主键与链接字段仍不接管。
 */
export function isUserFormField(mapping: FieldMapping): boolean {
  const field = mapping.field;
  return isUserSearchField(mapping) && !field.primaryKey && !field.url;
}
