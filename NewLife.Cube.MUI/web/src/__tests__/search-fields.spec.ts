import { describe, expect, it } from 'vitest';
import type { FieldMapping } from '@newlifex/cube';
import { isUserSearchField, splitSearchFields, toUserOption } from '@/utils/searchFields';

function field(name: string, extra: Record<string, unknown> = {}): FieldMapping {
  return { widget: 'text', field: { name, displayName: name, ...extra } };
}

describe('splitSearchFields', () => {
  it('将关键字项从普通条件中拆出并保持其余顺序', () => {
    const groups = splitSearchFields([
      field('Category'),
      field('q', { kind: 'keyword' }),
      field('Action'),
      field('dtStart', { kind: 'range', end: 'dtEnd' }),
    ]);
    expect(groups.keyword?.field.name).toBe('q');
    expect(groups.conditions.map((item) => item.field.name)).toEqual(['Category', 'Action', 'dtStart']);
  });

  it('仅按 kind 识别关键字，字段名 q 不作为依据', () => {
    const groups = splitSearchFields([field('q')]);
    expect(groups.keyword).toBeUndefined();
    expect(groups.conditions.map((item) => item.field.name)).toEqual(['q']);
  });

  it('只有关键字项时条件为空', () => {
    const groups = splitSearchFields([field('q', { kind: 'keyword' })]);
    expect(groups.conditions).toEqual([]);
  });
});

describe('isUserSearchField', () => {
  it('识别 itemType=user（忽略大小写与空白）', () => {
    expect(isUserSearchField(field('UserId', { itemType: 'user' }))).toBe(true);
    expect(isUserSearchField(field('UserId', { itemType: ' User ' }))).toBe(true);
    expect(isUserSearchField(field('UserId', { itemType: 'userId' }))).toBe(false);
    expect(isUserSearchField(field('UserId'))).toBe(false);
  });
});

describe('toUserOption', () => {
  it('优先昵称并附带代码', () => {
    expect(toUserOption({ id: 3, name: 'stone', displayName: '大石头', code: 'nnhy' })).toEqual({
      value: 3,
      label: '大石头（nnhy）',
    });
  });

  it('缺少昵称时回退名称或代码，编号无效返回 null', () => {
    expect(toUserOption({ id: 4, name: 'stone' })).toEqual({ value: 4, label: 'stone' });
    expect(toUserOption({ id: 5, code: 'nnhy' })).toEqual({ value: 5, label: 'nnhy' });
    expect(toUserOption({ id: 6 })).toEqual({ value: 6, label: '#6' });
    expect(toUserOption({ id: 0 })).toBeNull();
  });
});
