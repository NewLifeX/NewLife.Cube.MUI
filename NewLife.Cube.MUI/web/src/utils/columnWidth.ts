/**
 * 列表列宽最小/最大自适应（SPA-21s）
 *
 * 后端 `ListField.MinWidth` / `ColumnMaxWidth` 以 `minWidth` / `columnMaxWidth` 下发：
 * - 声明区间的列按内容在 [最小, 最大] 之间自动撑开，超过上限省略并可悬浮看全文；
 * - 未声明的列保持原有定宽（`resolveColumnWidth`），不受影响；
 * - 两值相等等价固定宽度；只声明最小/最大其一也按单侧生效。
 *
 * 字段元数据可能为 PascalCase 或 camelCase，统一大小写不敏感读取。
 */
import type { DataField } from '@newlifex/cube';
import { readAnyCase } from '@/utils/mapProvider';

/** 列宽策略 */
export interface ColumnWidthPlan {
  /** 是否为区间列（声明了 min/max） */
  ranged: boolean;
  /** 未声明区间时沿用共享包的定宽；区间列留空交给 CSS 自动撑开 */
  width?: number;
  /** 声明区间列的最小宽度 */
  minWidth?: number;
  /** 声明区间列的最大宽度 */
  maxWidth?: number;
  /** 超过上限时是否截断并悬浮查看全文 */
  ellipsis: boolean;
}

/** 单元格宽度抖动：仅当最小/最大都是正整数才纳入计算 */
function positive(value: unknown): number | undefined {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : undefined;
}

/** 文本列默认最小宽度（与共享层同口径）：只声明最大宽度时用于兜住下限 */
const TEXT_MIN_WIDTH = 120;
/** 文本列默认最大宽度（与共享层同口径）：只声明最小宽度时用于兜住上限 */
const TEXT_MAX_WIDTH = 420;

/**
 * 读取字段声明的列宽区间
 *
 * 显式元数据优先（`minWidth` / `columnMaxWidth`）；只声明其一时补上共享层的默认边界，
 * 与 Vue 皮肤 `resolveColumnRange` 同口径，避免两套皮肤列宽行为不一致。
 *
 * @param field 字段元数据
 * @returns 最小值与最大值（至少声明其一才返回）
 */
export function readColumnWidthRange(field: DataField | null | undefined): { minWidth?: number; maxWidth?: number } | null {
  if (!field) return null;
  const source = field as unknown as Record<string, unknown>;
  const minWidth = positive(readAnyCase(source, 'minWidth'));
  const maxWidth = positive(readAnyCase(source, 'columnMaxWidth'));
  if (minWidth === undefined && maxWidth === undefined) return null;
  if (minWidth !== undefined && maxWidth !== undefined) return { minWidth, maxWidth };
  if (minWidth !== undefined) return { minWidth, maxWidth: Math.max(minWidth, TEXT_MAX_WIDTH) };
  return { minWidth: Math.min(maxWidth as number, TEXT_MIN_WIDTH), maxWidth };
}

/**
 * 计算列宽策略
 *
 * 声明区间的列交给表格内容决定宽度：内容短时按最小值，长时撑到上限后省略；
 * 未声明的列沿用共享包定宽（`resolveColumnWidth`），保持原宽度不变。
 *
 * @param field 字段元数据
 * @param fallbackWidth 未声明区间时使用的定宽
 * @returns 列宽策略
 */
export function planColumnWidth(field: DataField | null | undefined, fallbackWidth?: number | string): ColumnWidthPlan {
  const range = readColumnWidthRange(field);
  if (!range) {
    return { ranged: false, width: typeof fallbackWidth === 'number' ? fallbackWidth : undefined, ellipsis: false };
  }
  return {
    ranged: true,
    // 区间列不写死宽度，交给内容撑开；宽度收起后回到自动布局
    width: undefined,
    minWidth: range.minWidth,
    maxWidth: range.maxWidth,
    ellipsis: range.maxWidth !== undefined,
  };
}

/**
 * 生成 MUI TableCell 的列宽样式
 *
 * 区间列不写死 `width`（交给内容撑开），只给 `minWidth`/`maxWidth` 上下界；
 * 超上限时 `overflow:hidden` + `text-overflow:ellipsis` 省略。表头与表体单元格必须
 * 使用同一份样式：只给表体 `onCell` 加宽度时表头不会跟着收窄，列宽也就落不到实处。
 *
 * @param plan 列宽策略
 * @returns 可直接展开到 sx / style 的样式对象
 */
export function columnCellSx(plan: ColumnWidthPlan): Record<string, unknown> {
  if (!plan.ranged) {
    return { width: plan.width, minWidth: plan.width };
  }
  const sx: Record<string, unknown> = {};
  if (plan.minWidth !== undefined) sx.minWidth = plan.minWidth;
  if (plan.maxWidth !== undefined) sx.maxWidth = plan.maxWidth;
  if (plan.ellipsis) {
    sx.whiteSpace = 'nowrap';
    sx.overflow = 'hidden';
    sx.textOverflow = 'ellipsis';
  }
  return sx;
}

/**
 * 生成 MUI TableCell 的内联 style（表头/表体通用，可被 getComputedStyle 读取）
 *
 * 与 {@link columnCellSx} 同口径，保留为纯数字像素的可读形式，便于断言与调试。
 *
 * @param plan 列宽策略
 * @returns 内联样式
 */
export function columnCellStyle(plan: ColumnWidthPlan): Record<string, string | number> {
  if (!plan.ranged) {
    if (plan.width === undefined) return {};
    return { width: plan.width, minWidth: plan.width };
  }
  const style: Record<string, string | number> = {};
  if (plan.minWidth !== undefined) style.minWidth = plan.minWidth;
  if (plan.maxWidth !== undefined) style.maxWidth = plan.maxWidth;
  if (plan.ellipsis) {
    style.whiteSpace = 'nowrap';
    style.overflow = 'hidden';
    style.textOverflow = 'ellipsis';
  }
  return style;
}

/**
 * 单元格内容是否需要悬浮展示全文
 *
 * 区间列超长内容被 CSS 截断，悬浮时提供完整文本；短内容不挂 Tooltip，避免每格一次浮层。
 *
 * @param plan 列宽策略
 * @param text 单元格纯文本
 * @returns 需要 Tooltip 时返回 true
 */
export function shouldShowFullText(plan: ColumnWidthPlan, text: string): boolean {
  if (!plan.ellipsis) return false;
  // 粗略估算：30 个字符以上的内容在常见最大宽度下极可能被截断
  return (text ?? '').length > 30;
}
