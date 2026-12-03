/**
 * 树形列表工具
 *
 * 魔方树形实体（菜单/部门/地区）后端返回**扁平**行集，父字段是自引用外键。
 * 前端按父字段重建树，渲染缩进与展开/收起。
 */
import type { FieldMapping } from '@newlifex/cube';
import { getFieldValue } from '@newlifex/cube';

/** 树形行：携带 children 的行 */
export type TreeRow = Record<string, unknown> & { children?: TreeRow[] };

function normalizeKey(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

/**
 * 扁平行集 → 树形行集（不修改入参，返回浅拷贝节点）
 *
 * 父键为空、`0`、`-1` 或找不到对应父行的节点视为根节点；
 * 出现环导致无根时回退原始扁平数据，避免整表消失。
 *
 * @param rows 后端返回的扁平行集
 * @param keyField 主键字段名
 * @param parentField 父字段名
 * @returns 树形行集
 */
export function buildTreeRows(rows: Record<string, unknown>[], keyField: string, parentField: string): TreeRow[] {
  if (!rows.length) return [];

  const nodes = new Map<string, TreeRow>();
  for (const row of rows) {
    const key = normalizeKey(getFieldValue(row, keyField));
    // 同键重复（分页拼接等）保留首个，避免互相覆盖
    if (!nodes.has(key)) nodes.set(key, { ...row });
  }

  const roots: TreeRow[] = [];
  for (const node of nodes.values()) {
    const parentKey = normalizeKey(getFieldValue(node, parentField));
    const isRootKey = !parentKey || parentKey === '0' || parentKey === '-1';
    const parent = isRootKey ? undefined : nodes.get(parentKey);
    if (parent && parent !== node) {
      (parent.children ??= []).push(node);
    } else {
      roots.push(node);
    }
  }

  return roots.length ? roots : (rows as TreeRow[]);
}

/** 视为树形父字段的候选名（大小写不敏感） */
const TREE_PARENT_NAMES = ['parentid', 'parent', 'parentkey', 'pid'];

/**
 * 自动识别树形父字段
 *
 * 命中条件：列表字段中存在与主键不同名的父字段候选，且类型为数值/字符串，
 * 且该字段不是显式级联下拉（`parentField` 声明）。
 *
 * @param fields 列表字段
 * @param keyField 主键字段名
 * @returns 父字段名；非树形实体返回 undefined
 */
export function detectTreeField(fields: FieldMapping[], keyField: string): string | undefined {
  const key = keyField.toLowerCase();
  for (const name of TREE_PARENT_NAMES) {
    const hit = fields.find((f) => f.field.name.toLowerCase() === name);
    if (!hit) continue;
    const meta = hit.field;
    if (meta.parentField) continue;
    if (meta.name.toLowerCase() === key) continue;
    const typeName = meta.typeName ?? '';
    if (/^(Int32|Int64|String|Guid)$/i.test(typeName) || typeName === '') return meta.name;
  }
  return undefined;
}

/**
 * 展开树中的全部节点编号（仅首层，避免全表巨大时一次渲染过多）
 *
 * @param rows 树形行
 * @param keyField 主键字段名
 * @returns 编号集合
 */
export function collectRootKeys(rows: TreeRow[], keyField: string): string[] {
  return rows.map((row) => normalizeKey(getFieldValue(row, keyField))).filter(Boolean);
}
