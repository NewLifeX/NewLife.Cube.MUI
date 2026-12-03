import { describe, expect, it } from 'vitest';
import type { FieldMapping } from '@newlifex/cube';
import { applyColumnPrefs, filterVisibleFields } from '@/utils/columnPrefs';

function field(name: string, visible?: boolean): FieldMapping {
  return { widget: 'text', field: { name, displayName: name, visible } };
}

const fields = [field('Id'), field('Name'), field('Secret', false), field('Remark')];

describe('applyColumnPrefs', () => {
  it('空偏好原样返回', () => {
    expect(applyColumnPrefs(fields, null)).toBe(fields);
  });

  it('按用户列序重排，未列出的新字段保持在末尾', () => {
    const result = applyColumnPrefs(fields, { order: ['Remark', 'Name'], hidden: [] });
    expect(result.map((item) => item.field.name)).toEqual(['Remark', 'Name', 'Id', 'Secret']);
  });

  it('隐藏列覆盖默认，用户保留的列覆盖 visible=false', () => {
    const result = applyColumnPrefs(fields, { order: ['Id', 'Name', 'Secret'], hidden: ['Name'] });
    const byName = Object.fromEntries(result.map((item) => [item.field.name, item.field.visible]));
    expect(byName.Name).toBe(false);
    expect(byName.Secret).toBe(true);
    // 未参与配置的字段沿用元数据默认可见性
    expect(byName.Remark).toBeUndefined();
  });

  it('大小写不敏感匹配字段名', () => {
    const result = applyColumnPrefs(fields, { order: ['remark', 'NAME'], hidden: ['id'] });
    expect(result.map((item) => item.field.name)).toEqual(['Remark', 'Name', 'Id', 'Secret']);
    expect(result[2].field.visible).toBe(false);
  });

  it('过滤可见列', () => {
    const applied = applyColumnPrefs(fields, { order: [], hidden: ['Name'] });
    expect(filterVisibleFields(applied).map((item) => item.field.name)).toEqual(['Id', 'Remark']);
  });
});
