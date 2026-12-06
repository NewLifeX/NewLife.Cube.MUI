import { describe, expect, it } from 'vitest';
import type { FieldMapping } from '@newlifex/cube';
import {
  isUserFormField,
  isUserSearchField,
  keepSelectedUser,
  mergeUserOptions,
  splitSearchFields,
  toUserOption,
  toUserId,
} from '@/utils/searchFields';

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

describe('toUserId', () => {
  it('字符串与数字编号归一，非法/零值返回 undefined', () => {
    expect(toUserId('7')).toBe(7);
    expect(toUserId(8)).toBe(8);
    expect(toUserId()).toBeUndefined();
    expect(toUserId('')).toBeUndefined();
    expect(toUserId('abc')).toBeUndefined();
    expect(toUserId(0)).toBeUndefined();
  });
});

describe('mergeUserOptions', () => {
  it('正常结果转为选项，并保留不在结果中的当前选中用户', () => {
    expect(mergeUserOptions({ data: [{ id: 3, name: 'stone' }] }, [{ value: 9, label: '#9' }], 9)).toEqual([
      { value: 9, label: '#9' },
      { value: 3, label: 'stone' },
    ]);
  });

  it('空结果保留已选编号，支持无名称时回显 #编号', () => {
    expect(mergeUserOptions({ data: [] }, [{ value: 9, label: '#9' }], 9)).toEqual([{ value: 9, label: '#9' }]);
    expect(mergeUserOptions([], [], undefined)).toEqual([]);
  });

  it('兼容直接数组响应并忽略编号无效的行', () => {
    expect(mergeUserOptions([{ id: 5, code: 'nnhy' }, { id: 0, name: 'bad' }], [], undefined)).toEqual([
      { value: 5, label: 'nnhy' },
    ]);
  });
});

describe('keepSelectedUser', () => {
  it('请求失败时只保留已选用户，不伪造远程结果', () => {
    expect(keepSelectedUser([{ value: 9, label: '#9' }], 9)).toEqual([{ value: 9, label: '#9' }]);
    expect(keepSelectedUser([{ value: 9, label: '#9' }], undefined)).toEqual([]);
  });
});

describe('isUserFormField', () => {
  it('表单识别 itemType=user（含 mapField），排除主键与链接字段', () => {
    expect(isUserFormField(field('OwnerId', { itemType: 'user', typeName: 'Int32' }))).toBe(true);
    expect(isUserFormField(field('OwnerId', { itemType: 'user', primaryKey: true }))).toBe(false);
    expect(isUserFormField(field('OwnerId', { itemType: 'user', url: '/Admin/User?id={OwnerId}' }))).toBe(false);
    expect(isUserFormField(field('OwnerName', { itemType: 'user', mapField: 'OwnerId' }))).toBe(true);
  });
});
