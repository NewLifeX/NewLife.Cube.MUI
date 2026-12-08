import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { classifyFieldPurpose, isAuditList, isDetailColumn, orderAuditFields, toDetailText } from '@/utils/logView';

function mapping(name: string): { field: DataField } {
  return { field: { name, displayName: name } as DataField };
}

describe('日志审计版式（真实 /api/Admin/Log/meta 形状）', () => {
  /** 真实 data.list 字段（顺序与字段名来自后端实测） */
  const realList = [
    { name: 'Category', displayName: '类别', typeName: 'String' },
    { name: 'Action', displayName: '操作', typeName: 'String', minWidth: 120, columnMaxWidth: 220 },
    { name: 'Remark', displayName: '详细信息', typeName: 'String', itemType: 'html', minWidth: 320, columnMaxWidth: 640 },
    { name: 'LinkId', displayName: '链接', typeName: 'Int64' },
    // 关键：字段名仍是 Success，后端只把 displayName 改成 Result
    { name: 'Success', displayName: 'Result', typeName: 'Boolean' },
    { name: 'UserName', displayName: '用户名', typeName: 'String' },
    { name: 'TraceId', displayName: '追踪', typeName: 'String', minWidth: 80, columnMaxWidth: 160 },
    { name: 'CreateTime', displayName: '时间', typeName: 'DateTime', minWidth: 90, columnMaxWidth: 160 },
  ].map((item) => ({ field: item as DataField }));

  it('识别结论、详情与追踪列', () => {
    expect(classifyFieldPurpose({ name: 'Success', displayName: 'Result' })).toBe('verdict');
    expect(classifyFieldPurpose({ name: 'Result' })).toBe('verdict');
    expect(classifyFieldPurpose({ name: 'Remark' })).toBe('detail');
    expect(classifyFieldPurpose({ name: 'TraceId' })).toBe('trace');
    expect(classifyFieldPurpose({ name: 'CreateTime' })).toBe('normal');
  });

  it('按字段名而非 displayName 判定：displayName=Result 的 Success 是结论列', () => {
    const success = realList.find((item) => item.field.name === 'Success')!;
    expect(classifyFieldPurpose(success.field)).toBe('verdict');
  });

  it('真实日志列表判定为审计型，且结论列前置到首位', () => {
    expect(isAuditList(realList)).toBe(true);
    const ordered = orderAuditFields(realList).map((item) => item.field.name);
    expect(ordered[0]).toBe('Success');
    expect(ordered).toEqual(['Success', 'Category', 'Action', 'Remark', 'LinkId', 'UserName', 'TraceId', 'CreateTime']);
  });

  it('详情列仅审计型列表加宽；只有结论列或只有详情列都不算审计型', () => {
    expect(isDetailColumn({ name: 'Remark' }, true)).toBe(true);
    expect(isDetailColumn({ name: 'Remark' }, false)).toBe(false);
    expect(isDetailColumn({ name: 'Category' }, true)).toBe(false);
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
});

describe('toDetailText（Remark 是 itemType=html）', () => {
  it('富文本详情压成单行纯文本，不再是空白', () => {
    expect(toDetailText('<p>登录失败</p>\n<span>密码错误</span>')).toBe('登录失败 密码错误');
    expect(toDetailText('<div>IP&nbsp;127.0.0.1 &amp; UA</div>')).toBe('IP 127.0.0.1 & UA');
  });

  it('空值与纯文本', () => {
    expect(toDetailText(null)).toBe('');
    expect(toDetailText(undefined)).toBe('');
    expect(toDetailText('纯文本详情')).toBe('纯文本详情');
    expect(toDetailText(123)).toBe('123');
  });
});
