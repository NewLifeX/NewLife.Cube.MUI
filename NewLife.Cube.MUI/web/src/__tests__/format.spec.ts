import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { formatFieldValue, formatDate, formatJsonText, compactJsonText, isMinDate, linkTemplateHasValue, resolveCellControl } from '@/utils/format';

function field(name: string, itemType?: string, extra: Partial<DataField> = {}): DataField {
  return { name, displayName: name, itemType, ...extra };
}

describe('resolveCellControl', () => {
  it('识别布尔、数值、日期、金额、百分比与容量', () => {
    expect(resolveCellControl(field('Enable', undefined, { typeName: 'Boolean' }))).toBe('boolean');
    expect(resolveCellControl(field('Count', undefined, { typeName: 'Int32' }))).toBe('number');
    expect(resolveCellControl(field('Created', 'date'))).toBe('date');
    expect(resolveCellControl(field('Amount', 'money'))).toBe('money');
    expect(resolveCellControl(field('Rate', 'percent'))).toBe('percent');
    expect(resolveCellControl(field('Size', 'GMK'))).toBe('gmk');
    expect(resolveCellControl(field('Cost', 'TimeSpan'))).toBe('timespan');
    expect(resolveCellControl(field('Stamp', 'Time'))).toBe('timestamp');
  });
});

describe('formatFieldValue', () => {
  it('格式化带千分位的金额与整数', () => {
    expect(formatFieldValue(1234.5, field('Amount', 'money'))).toBe('1,234.50');
    expect(formatFieldValue(1234567, field('Count', undefined, { typeName: 'Int32' }))).toBe('1,234,567');
  });

  it('按描述缩放百分比并保留小数位', () => {
    expect(formatFieldValue(1234, field('Rate', 'percent', { scale: 4, description: '万分之一' }))).toBe('12.34%');
    expect(formatFieldValue(1234, field('Rate', 'percent', { scale: 4, description: '1/10000' }))).toBe('12.34%');
    expect(formatFieldValue(1234, field('Rate', 'percent', { scale: 2, description: '百分之一' }))).toBe('1,234%');
  });

  it('格式化容量与时长', () => {
    expect(formatFieldValue(1536, field('Size', 'GMK'))).toBe('1.50K');
    expect(formatFieldValue(3661, field('Cost', 'TimeSpan'))).toBe('01:01:01');
    expect(formatFieldValue(90, field('Cost', 'TimeSpan', { description: '单位分钟' }))).toBe('01:30:00');
  });

  it('日期时间与未填写日期', () => {
    expect(formatDate('2026-12-03T08:09:10')).toBe('2026-12-03 08:09:10');
    expect(formatDate('0001-01-01T00:00:00')).toBe('');
    expect(isMinDate('0001-01-01 00:00:00')).toBe(true);
    expect(formatFieldValue('', field('Created', 'date'))).toBe('');
  });

  it('枚举字典回显显示名', () => {
    expect(formatFieldValue(1, field('Sex', undefined, { dataSource: { '1': '男', '2': '女' } }))).toBe('男');
  });

  it('对象值转 JSON 文本', () => {
    expect(formatFieldValue({ a: 1 }, field('Extra'))).toBe('{"a":1}');
  });

  it('JSON 字段的格式化、压缩与非法保留', () => {
    expect(resolveCellControl(field('Config', 'json'))).toBe('json');
    expect(formatJsonText('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(compactJsonText('{\n  "a": 1\n}')).toBe('{"a":1}');
    expect(formatFieldValue('{"a":1}', field('Config', 'json'))).toBe('{"a":1}');
  });
});

describe('linkTemplateHasValue', () => {
  it('占位字段缺失/为空时拦截坏链接，静态链接与有效值放行', () => {
    const template = 'http://trace/{TraceId}';
    expect(linkTemplateHasValue(template, { traceId: '' })).toBe(false);
    expect(linkTemplateHasValue(template, {})).toBe(false);
    expect(linkTemplateHasValue(template, { TraceId: 'abc' })).toBe(true);
    expect(linkTemplateHasValue('/Admin/TenantUser/Manage?tenantId=1', {})).toBe(true);
  });
});
