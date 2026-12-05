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
