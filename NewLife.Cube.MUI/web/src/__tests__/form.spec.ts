import { describe, expect, it } from 'vitest';
import type { FieldMapping } from '@newlifex/cube';
import { validateFormFields } from '@/utils/form';

function field(name: string, extra: Record<string, unknown> = {}, widget: FieldMapping['widget'] = 'text'): FieldMapping {
  return { widget, field: { name, displayName: name, ...extra } };
}

describe('validateFormFields', () => {
  it('必填字段为空时报错', () => {
    const errors = validateFormFields([field('Name', { required: true })], {});
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('不能为空');
  });

  it('邮箱、手机与网址格式校验', () => {
    const fields = [
      field('Mail', { itemType: 'email' }, 'email'),
      field('Mobile', { itemType: 'mobile' }, 'phone'),
      field('Site', undefined, 'url'),
    ];
    const errors = validateFormFields(fields, { Mail: 'bad', Mobile: '123', Site: 'abc' });
    expect(errors.map((item) => item.field)).toEqual(['Mail', 'Mobile', 'Site']);
  });

  it('JSON 字段格式错误', () => {
    const errors = validateFormFields([field('Config', undefined, 'json')], { Config: '{bad' });
    expect(errors[0].message).toContain('JSON');
  });

  it('长度超限校验', () => {
    const errors = validateFormFields([field('Code', { length: 3 })], { Code: 'abcd' });
    expect(errors[0].message).toContain('3');
  });

  it('合法值通过校验', () => {
    const fields = [field('Name', { required: true }), field('Mail', { itemType: 'email' }, 'email')];
    expect(validateFormFields(fields, { Name: '张三', Mail: 'a@b.com' })).toEqual([]);
  });
});
