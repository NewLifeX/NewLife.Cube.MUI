import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { classifyFieldPurpose, isAuditList, isDetailColumn, orderAuditFields } from '@/utils/logView';

function mapping(name: string): { field: DataField } {
  return { field: { name, displayName: name } as DataField };
}

describe('日志审计版式', () => {
  it('识别结论、详情与追踪列', () => {
    expect(classifyFieldPurpose({ name: 'Success' })).toBe('verdict');
    expect(classifyFieldPurpose({ name: 'Result' })).toBe('verdict');
    expect(classifyFieldPurpose({ name: 'Remark' })).toBe('detail');
    expect(classifyFieldPurpose({ name: 'TraceId' })).toBe('trace');
    expect(classifyFieldPurpose({ name: 'CreateTime' })).toBe('normal');
  });

  it('只有同时具备结论与详情列才按审计场景重排', () => {
    expect(isAuditList([mapping('CreateTime'), mapping('Success'), mapping('Remark')])).toBe(true);
    expect(isAuditList([mapping('CreateTime'), mapping('Remark')])).toBe(false);
    expect(isAuditList([mapping('Success')])).toBe(false);
    expect(isAuditList(null)).toBe(false);
  });

  it('结论列前置，其余保持原顺序', () => {
    const fields = [mapping('CreateTime'), mapping('Category'), mapping('Success'), mapping('Remark')];
    expect(orderAuditFields(fields).map((item) => item.field.name)).toEqual([
      'Success',
      'CreateTime',
      'Category',
      'Remark',
    ]);
  });

  it('只有审计型列表的详情列加宽', () => {
    expect(isDetailColumn({ name: 'Remark' }, true)).toBe(true);
    expect(isDetailColumn({ name: 'Remark' }, false)).toBe(false);
    expect(isDetailColumn({ name: 'Category' }, true)).toBe(false);
  });
});
