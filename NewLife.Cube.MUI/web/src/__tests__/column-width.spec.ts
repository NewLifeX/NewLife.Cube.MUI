import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { columnCellStyle, columnCellSx, planColumnWidth, readColumnWidthRange, shouldShowFullText } from '@/utils/columnWidth';

function field(extra: Record<string, unknown> = {}): DataField {
  return { name: 'Remark', displayName: '详细信息', ...extra } as DataField;
}

describe('readColumnWidthRange', () => {
  it('读取 minWidth/columnMaxWidth 区间', () => {
    expect(readColumnWidthRange(field({ minWidth: 320, columnMaxWidth: 640 }))).toEqual({ minWidth: 320, maxWidth: 640 });
  });

  it('只声明一侧时用共享层默认边界补齐', () => {
    expect(readColumnWidthRange(field({ minWidth: 200 }))).toEqual({ minWidth: 200, maxWidth: 420 });
    expect(readColumnWidthRange(field({ columnMaxWidth: 160 }))).toEqual({ minWidth: 120, maxWidth: 160 });
  });

  it('未声明（或非正数）时返回 null', () => {
    expect(readColumnWidthRange(field())).toBeNull();
    expect(readColumnWidthRange(field({ minWidth: 0, columnMaxWidth: -1 }))).toBeNull();
  });
});

describe('planColumnWidth', () => {
  it('区间列切到自动宽度并带上限省略', () => {
    const plan = planColumnWidth(field({ minWidth: 320, columnMaxWidth: 640 }), 200);
    expect(plan).toEqual({ ranged: true, width: undefined, minWidth: 320, maxWidth: 640, ellipsis: true });
  });

  it('未声明的列保持原定宽（不受影响）', () => {
    expect(planColumnWidth(field(), 200)).toEqual({ ranged: false, width: 200, ellipsis: false });
  });

  it('区间相等等价固定宽度', () => {
    expect(planColumnWidth(field({ minWidth: 160, columnMaxWidth: 160 }), 200)).toEqual({
      ranged: true,
      width: undefined,
      minWidth: 160,
      maxWidth: 160,
      ellipsis: true,
    });
  });
});

describe('columnCellSx / columnCellStyle（真实字段值）', () => {
  const real = (name: string, minWidth?: number, columnMaxWidth?: number) =>
    field({ name, minWidth, columnMaxWidth });

  it('Remark 320-640：不输出固定 width，表头与表体拿到同一组上下界', () => {
    const plan = planColumnWidth(real('Remark', 320, 640));
    expect(plan).toEqual({ ranged: true, width: undefined, minWidth: 320, maxWidth: 640, ellipsis: true });
    // 区间列绝不能再写死 width（否则内容不会撑开）
    expect(columnCellSx(plan)).not.toHaveProperty('width');
    expect(columnCellStyle(plan)).toEqual({
      minWidth: 320,
      maxWidth: 640,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    });
  });

  it('Action 120-220 / TraceId 80-160 / CreateTime 90-160 逐项命中', () => {
    expect(columnCellStyle(planColumnWidth(real('Action', 120, 220)))).toMatchObject({ minWidth: 120, maxWidth: 220 });
    expect(columnCellStyle(planColumnWidth(real('TraceId', 80, 160)))).toMatchObject({ minWidth: 80, maxWidth: 160 });
    expect(columnCellStyle(planColumnWidth(real('CreateTime', 90, 160)))).toMatchObject({ minWidth: 90, maxWidth: 160 });
  });

  it('未声明区间的列（Category）保持原有定宽且不带省略', () => {
    const plan = planColumnWidth(real('Category'), 160);
    expect(plan.ranged).toBe(false);
    expect(columnCellStyle(plan)).toEqual({ width: 160, minWidth: 160 });
  });

  it('区间列一定带省略样式，短内容不悬浮、长内容悬浮全文', () => {
    const plan = planColumnWidth(real('Remark', 320, 640));
    expect(columnCellStyle(plan).textOverflow).toBe('ellipsis');
    expect(shouldShowFullText(plan, '短')).toBe(false);
    expect(shouldShowFullText(plan, '一'.repeat(31))).toBe(true);
  });
});

describe('shouldShowFullText', () => {
  it('只有区间列且内容较长时才悬浮全文', () => {
    const plan = planColumnWidth(field({ minWidth: 120, columnMaxWidth: 160 }));
    expect(shouldShowFullText(plan, '短文本')).toBe(false);
    expect(shouldShowFullText(plan, '一'.repeat(31))).toBe(true);
    expect(shouldShowFullText(planColumnWidth(field(), 160), '一'.repeat(80))).toBe(false);
  });
});
