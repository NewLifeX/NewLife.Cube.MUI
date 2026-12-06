import { describe, expect, it } from 'vitest';
import type { FieldMapping } from '@newlifex/cube';
import { coerceConfigFormValues, coerceFormValues, groupFieldsByCategory, isFieldDisabled, normalizeFormModel, validateFormFields } from '@/utils/form';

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

describe('groupFieldsByCategory', () => {
  it('无分类字段归入默认组并置首，其余按首次出现顺序', () => {
    const groups = groupFieldsByCategory(
      [field('Name', { category: '基本' }), field('Enable'), field('Secret', { category: ' 扩展 ' }), field('Remark', { category: '基本' })],
      '常规',
    );
    expect(groups.map(([category]) => category)).toEqual(['常规', '基本', '扩展']);
    expect(groups[0][1].map((x) => x.field.name)).toEqual(['Enable']);
    expect(groups[1][1].map((x) => x.field.name)).toEqual(['Name', 'Remark']);
  });

  it('全部无分类时只有一个默认组', () => {
    const groups = groupFieldsByCategory([field('A'), field('B', { category: '  ' })], '常规');
    expect(groups).toHaveLength(1);
    expect(groups[0][0]).toBe('常规');
  });
});

describe('用户关联表单值', () => {
  it('必填用户字段为空时报错', () => {
    const errors = validateFormFields([field('OwnerId', { required: true, itemType: 'user', typeName: 'Int32' })], {});
    expect(errors).toHaveLength(1);
    expect(errors[0].field).toBe('OwnerId');
  });

  it('选择用户后提交数字编号', () => {
    const payload = coerceFormValues(
      [field('OwnerId', { itemType: 'user', typeName: 'Int32' }, 'number')],
      { OwnerId: '12' },
    );
    expect(payload.OwnerId).toBe(12);
  });

  it('用户字段初始 0 未触碰保持 0', () => {
    const payload = coerceFormValues([field('OwnerId', { itemType: 'user', typeName: 'Int32', nullable: true }, 'number')], { OwnerId: 0 });
    expect(payload.OwnerId).toBe(0);
  });

  it('非空用户键清空提交 0，可空用户键清空提交 null', () => {
    expect(
      coerceFormValues([field('OwnerId', { itemType: 'user', typeName: 'Int32' }, 'number')], { OwnerId: '' }).OwnerId,
    ).toBe(0);
    expect(
      coerceFormValues(
        [field('OwnerId', { itemType: 'user', typeName: 'Int32', nullable: true }, 'number')],
        { OwnerId: '' },
      ).OwnerId,
    ).toBeNull();
  });
});

describe('映射字段表单值', () => {
  const mapped = (extra: Record<string, unknown> = {}) =>
    field('OwnerName', { itemType: 'user', typeName: 'String', mapField: 'OwnerId', mapTypeName: 'Int32', ...extra });

  it('回填关联键并保留显示名供回显，提交时移除显示名', () => {
    const fields = [mapped({ readOnly: true }), field('Name')];
    const model = normalizeFormModel({ ownerName: '大石头', ownerId: 3, name: 'demo' }, fields);
    expect(model).toEqual({ OwnerId: 3, OwnerName: '大石头', Name: 'demo' });
    expect(coerceFormValues(fields, model)).toEqual({ OwnerId: 3, Name: 'demo' });
  });

  it('缺少关联键时不把显示名当作可提交值', () => {
    const fields = [mapped()];
    const model = normalizeFormModel({ ownerName: '大石头' }, fields);
    expect(model).toEqual({ OwnerName: '大石头' });
    const payload = coerceFormValues(fields, model);
    expect(Object.prototype.hasOwnProperty.call(payload, 'OwnerId')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(payload, 'OwnerName')).toBe(false);
  });

  it('有效关联键按 mapTypeName 转数字并移除显示名', () => {
    const payload = coerceFormValues([mapped()], { OwnerId: '3', OwnerName: '大石头' });
    expect(payload.OwnerId).toBe(3);
    expect(Object.prototype.hasOwnProperty.call(payload, 'OwnerName')).toBe(false);
  });

  it('有 mapNullable 时：可空映射键清空提交 null，非空映射键清空提交 0', () => {
    const nullable = coerceFormValues([mapped({ mapNullable: true })], { OwnerId: '' });
    const required = coerceFormValues([mapped({ mapNullable: false })], { OwnerId: '' });
    expect(Object.prototype.hasOwnProperty.call(nullable, 'OwnerId')).toBe(true);
    expect(nullable.OwnerId).toBeNull();
    expect(Object.prototype.hasOwnProperty.call(required, 'OwnerId')).toBe(true);
    expect(required.OwnerId).toBe(0);
  });

  it('映射字段初值 0 未触碰保持 0，不转 null', () => {
    expect(coerceFormValues([mapped({ mapNullable: true })], { OwnerId: 0 }).OwnerId).toBe(0);
    expect(coerceFormValues([mapped({ mapNullable: false })], { OwnerId: 0 }).OwnerId).toBe(0);
    expect(coerceFormValues([mapped({ nullable: true })], { OwnerId: 0 }).OwnerId).toBe(0);
  });

  it('无 mapNullable 时忽略显示字段 nullable，拒绝猜测清空值', () => {
    const displayNullable = mapped({ nullable: true });
    const payload = coerceFormValues([displayNullable], { OwnerId: '' });
    expect(Object.prototype.hasOwnProperty.call(payload, 'OwnerId')).toBe(false);
    const errors = validateFormFields([displayNullable], { OwnerId: '' });
    expect(errors[0].field).toBe('OwnerName');
    expect(errors[0].message).toContain('可空性');
  });

  it('映射字段初始 null 未触碰不拦截，也不猜测', () => {
    const fieldMeta = mapped({ nullable: true });
    expect(validateFormFields([fieldMeta], { OwnerId: null })).toEqual([]);
    expect(coerceFormValues([fieldMeta], { OwnerId: null }).OwnerId).toBeNull();
  });

  it('普通可空数字初值 0 未触碰保持 0，不转 null', () => {
    const payload = coerceFormValues([field('Port', { typeName: 'Int32', nullable: true })], { Port: 0 });
    expect(payload.Port).toBe(0);
  });

  it('表单未包含关联键时不主动补 null/0，避免 PUT 清空未加载字段', () => {
    const payload = coerceFormValues([mapped({ mapNullable: true })], { Name: 'demo' });
    expect(Object.prototype.hasOwnProperty.call(payload, 'OwnerId')).toBe(false);
  });

  it('必填映射字段只有显示名或 0 时仍报错，错误定位到字段名', () => {
    const fields = [mapped({ required: true })];
    const displayOnly = validateFormFields(fields, { OwnerName: '大石头' });
    expect(displayOnly).toHaveLength(1);
    expect(displayOnly[0].field).toBe('OwnerName');
    expect(displayOnly[0].message).toContain('不能为空');
    expect(validateFormFields(fields, { OwnerId: 0 })[0].field).toBe('OwnerName');
    expect(validateFormFields(fields, { OwnerId: 3 })).toEqual([]);
  });
});

describe('isFieldDisabled', () => {
  it('映射字段显示属性只读但关联键可编辑', () => {
    expect(isFieldDisabled(field('OwnerName', { mapField: 'OwnerId', readOnly: true }).field)).toBe(false);
    expect(isFieldDisabled(field('OwnerName', { readOnly: true }).field)).toBe(true);
    expect(isFieldDisabled(field('OwnerName').field)).toBe(false);
  });
});

describe('coerceConfigFormValues', () => {
  it('Int32 用户字段显式清空阻止提交，不替换成 0 或 null', () => {
    const result = coerceConfigFormValues(
      [field('OwnerUserId', { itemType: 'user', typeName: 'Int32', nullable: true })],
      { OwnerUserId: '' },
    );
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].field).toBe('OwnerUserId');
    expect(result.values.OwnerUserId).toBe('');
  });

  it('Nullable 用户字段显式清空阻止提交，初始 0 未触碰保持 0', () => {
    const fields = [field('OwnerUserId', { itemType: 'user', typeName: 'Nullable`1', nullable: true })];
    expect(coerceConfigFormValues(fields, { OwnerUserId: '' }).errors).toHaveLength(1);
    const untouched = coerceConfigFormValues(fields, { OwnerUserId: 0 });
    expect(untouched.errors).toEqual([]);
    expect(untouched.values.OwnerUserId).toBe(0);
  });

  it('配置 GET 已有 null 的用户字段未修改时保留键和 null', () => {
    const fields = [field('NullableOwnerId', { itemType: 'user', typeName: 'Nullable`1', nullable: true })];
    const result = coerceConfigFormValues(fields, { NullableOwnerId: null });
    expect(result.errors).toEqual([]);
    expect(Object.prototype.hasOwnProperty.call(result.values, 'NullableOwnerId')).toBe(true);
    expect(result.values.NullableOwnerId).toBeNull();
  });

  it('配置映射键已有 null 时保留关联键 null，并移除显示名', () => {
    const fields = [
      field('MappedOwnerName', { itemType: 'user', typeName: 'String', mapField: 'MappedOwnerId', mapTypeName: 'Nullable`1', nullable: true }),
    ];
    const result = coerceConfigFormValues(fields, { MappedOwnerId: null, MappedOwnerName: '某用户' });
    expect(result.errors).toEqual([]);
    expect(Object.prototype.hasOwnProperty.call(result.values, 'MappedOwnerId')).toBe(true);
    expect(result.values.MappedOwnerId).toBeNull();
    expect(Object.prototype.hasOwnProperty.call(result.values, 'MappedOwnerName')).toBe(false);
  });
  it('无法确定类型的用户字段或映射字段清空时阻止提交', () => {
    const stringUser = coerceConfigFormValues(
      [field('OwnerUserId', { itemType: 'user', typeName: 'String', nullable: true })],
      { OwnerUserId: '' },
    );
    expect(stringUser.errors[0].field).toBe('OwnerUserId');
    const mappedUser = coerceConfigFormValues(
      [field('OwnerName', { itemType: 'user', typeName: 'String', mapField: 'OwnerId', mapTypeName: 'Int32', nullable: true })],
      { OwnerId: '' },
    );
    expect(mappedUser.errors[0].field).toBe('OwnerName');
  });
});
