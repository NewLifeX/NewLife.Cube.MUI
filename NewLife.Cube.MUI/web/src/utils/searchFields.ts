/**
 * 列表搜索项分组与用户远程搜索辅助
 *
 * 关键字项（kind=keyword）固定在查询按钮左侧，不参与条件折叠；
 * itemType=user 的字段走 `/Cube/UserSearch` 远程模糊选择，提交用户编号。
 */
import { hasDataSource, mapValueKey, type FieldMapping } from '@newlifex/cube';
import { readMapProvider, type MapProviderMeta } from '@/utils/mapProvider';

/** 搜索字段分组 */
export interface SearchFieldGroups {
  /** 关键字查询项（kind=keyword），无此声明时为 undefined */
  keyword?: FieldMapping;
  /** 普通条件（含区间），保持元数据顺序 */
  conditions: FieldMapping[];
}

/** 搜索项渲染类型 */
export type SearchFieldKind =
  /** 关键字框（kind=keyword） */
  | 'keyword'
  /** itemType=user 的远程用户选择 */
  | 'user'
  /** 有 dataSource 的本地下拉 */
  | 'select'
  /** 有 mapProvider 但无 dataSource：远程模糊搜索，提交关联键 */
  | 'map'
  /** 日期/时间/数值区间，渲染起止两个输入 */
  | 'range'
  /** 普通单值输入 */
  | 'input'
  /** 无数据源、无映射的纯数值列：按约定不渲染该搜索项 */
  | 'hidden';

/** 搜索项归一结果 */
export interface SearchFieldPlan {
  /** 渲染类型 */
  kind: SearchFieldKind;
  /** 关联表信息（kind=map 时有效） */
  provider?: MapProviderMeta;
  /** 提交参数名：关联字段取 `mapField`，区间取起止两段 */
  names: string[];
}

/** 数值类 CLR 类型（无数据源时区间查询无意义） */
const NUMERIC_TYPE_NAMES = new Set(['int32', 'int64', 'int16', 'double', 'single', 'decimal', 'byte']);

/**
 * 解析搜索项的渲染方式（SPA-20r）
 *
 * 外键搜索项绝不能退化成「最小值/最大值」数字区间：
 * 有关联表映射时，有 `dataSource` 用下拉，仅有 `mapProvider` 时用远程模糊搜索，提交关联键；
 * 无数据源、无映射的纯数值列按约定不渲染。
 *
 * @param mapping 搜索字段映射
 * @returns 渲染类型与提交参数名
 */
export function planSearchField(mapping: FieldMapping): SearchFieldPlan {
  const field = mapping.field;
  if (field.kind === 'keyword') return { kind: 'keyword', names: [field.name] };
  if (isUserSearchField(mapping)) return { kind: 'user', names: [field.name] };

  // 外键映射：有数据源渲染下拉，仅有 mapProvider 走远程模糊搜索，都不提交区间
  const provider = readMapProvider(field);
  if (field.mapField && provider) {
    if (hasDataSource(field)) {
      return { kind: 'select', provider, names: [mapValueKey(field)] };
    }
    return { kind: 'map', provider, names: [mapValueKey(field)] };
  }

  const range = field.kind === 'range' && field.end ? [field.name, field.end] : null;
  if (range) return { kind: 'range', names: range };

  // 无数据源、无映射的数值列：区间查询对运维无意义，按约定不显示该搜索项
  if (NUMERIC_TYPE_NAMES.has(String(field.typeName ?? '').trim().toLowerCase()) && !hasDataSource(field)) {
    return { kind: 'hidden', names: [field.name] };
  }

  if (hasDataSource(field)) return { kind: 'select', names: [field.name] };
  return { kind: 'input', names: [field.name] };
}

/**
 * 过滤掉不渲染的搜索项（hidden）
 *
 * @param fields 搜索字段
 * @returns 可渲染的搜索字段
 */
export function visibleSearchMappings(fields: FieldMapping[]): FieldMapping[] {
  return fields.filter((mapping) => planSearchField(mapping).kind !== 'hidden');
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
 * 搜索提交参数名：后端按小驼峰下发 queryName，缺失时回退字段名。
 *
 * @param mapping 搜索字段映射
 * @returns 提交/回显用的参数名
 */
export function searchParamName(mapping: FieldMapping): string {
  return mapping.field.queryName || mapping.field.name;
}

/** 是否多选搜索项（值可能为数组，提交前需合并为逗号字符串） */
export function isMultiSearchField(mapping: FieldMapping): boolean {
  const field = mapping.field;
  const itemType = String(field.itemType ?? '').trim().toLowerCase();
  return (
    field.multiple === true ||
    mapping.widget === 'lovMulti' ||
    itemType === 'multipleselect' ||
    itemType === 'lovtablemulti'
  );
}

/**
 * 归一搜索请求参数：空值剔除、多选数组转逗号字符串（兼容 queryName 与 PascalCase）。
 *
 * @param params 搜索表单当前值
 * @param fields 搜索字段元数据
 * @returns 可直接提交给后端的新对象
 */
export function normalizeSearchParams(
  params: Record<string, unknown>,
  fields: FieldMapping[],
): Record<string, unknown> {
  const multiKeys = new Set(fields.filter(isMultiSearchField).map((item) => searchParamName(item).toLowerCase()));
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(params ?? {})) {
    if (raw === undefined || raw === null || raw === '') continue;
    if (Array.isArray(raw)) {
      const joined = raw.filter((item) => item !== undefined && item !== null && item !== '').map(String).join(',');
      if (!joined) continue;
      out[key] = joined;
      continue;
    }
    if (multiKeys.has(key.toLowerCase())) {
      const joined = String(raw).trim();
      if (!joined) continue;
      out[key] = joined;
      continue;
    }
    out[key] = raw;
  }
  return out;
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
