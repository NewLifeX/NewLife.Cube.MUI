/**
 * 按用途设计页面（SPA-66r）——日志列表的审计版式
 *
 * 日志不是普通 CRUD：审计时先看「成功/失败」结论，再读「详细信息」。
 * 这里只做版式决策，渲染仍由 DynamicPage 统一负责：
 * - 结论列（成功/失败、Result）前置成醒目标签；
 * - 详细信息列（Remark/Message/Details）按剩余宽度摊开，给足区间；
 * - 无权限点击跳转的追踪列弱化。
 */
import type { DataField } from '@newlifex/cube';

/** 字段的首要用途分类（与具体实体解耦，按字段名识别） */
export type FieldPurpose = 'verdict' | 'detail' | 'trace' | 'normal';

/** 结论列字段名（后端把 Success 重命名为 Result，两种命名都识别） */
const VERDICT_NAMES = ['success', 'succeeded', 'result', 'passed'];

/** 详细信息列字段名 */
const DETAIL_NAMES = ['remark', 'message', 'detail', 'details', 'content', 'exception'];

/** 追踪列字段名 */
const TRACE_NAMES = ['traceid', 'trace'];

/**
 * 判断字段用途
 *
 * @param field 字段元数据
 * @returns 结论 / 详情 / 追踪 / 普通
 */
export function classifyFieldPurpose(field: DataField | null | undefined): FieldPurpose {
  const name = String(field?.name ?? '').trim().toLowerCase();
  if (VERDICT_NAMES.includes(name)) return 'verdict';
  if (DETAIL_NAMES.includes(name)) return 'detail';
  if (TRACE_NAMES.includes(name)) return 'trace';
  return 'normal';
}

/**
 * 是否为审计型列表（含结论列与详情列）
 *
 * 只有同时具备「结论」和「详情」的列表才按审计场景重排，
 * 避免把普通实体的同名业务字段（如 Message 通知内容）误判。
 *
 * @param fields 列表字段
 * @returns 审计型列表返回 true
 */
export function isAuditList(fields: Array<{ field: DataField }> | null | undefined): boolean {
  const purposes = (fields ?? []).map((item) => classifyFieldPurpose(item.field));
  return purposes.includes('verdict') && purposes.includes('detail');
}

/**
 * 按审计场景重排字段：结论列前置，其余保持元数据顺序
 *
 * @param fields 列表字段（FieldMapping 或含 field 的结构）
 * @returns 重排后的新数组（不修改入参）
 */
export function orderAuditFields<T extends { field: DataField }>(fields: T[]): T[] {
  const verdict = fields.filter((item) => classifyFieldPurpose(item.field) === 'verdict');
  if (!verdict.length) return fields;
  const rest = fields.filter((item) => classifyFieldPurpose(item.field) !== 'verdict');
  return [...verdict, ...rest];
}

/**
 * 是否给详情列加宽（占满剩余宽度）
 *
 * @param field 字段元数据
 * @param audit 是否审计型列表
 * @returns 需要加宽时返回 true
 */
export function isDetailColumn(field: DataField, audit: boolean): boolean {
  return audit && classifyFieldPurpose(field) === 'detail';
}
