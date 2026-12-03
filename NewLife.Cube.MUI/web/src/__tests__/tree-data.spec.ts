import { describe, expect, it } from 'vitest';
import type { FieldMapping } from '@newlifex/cube';
import { buildTreeRows, detectTreeField } from '@/utils/treeData';

function field(name: string, typeName = 'Int32', extra: Record<string, unknown> = {}): FieldMapping {
  return { widget: 'number', field: { name, displayName: name, typeName, ...extra } };
}

describe('treeData', () => {
  const rows = [
    { id: 1, parentId: 0, name: '根' },
    { id: 2, parentId: 1, name: '子' },
    { id: 3, parentId: 2, name: '孙' },
    { id: 4, parentId: 0, name: '根2' },
  ];

  it('按父字段重建树并保持顺序', () => {
    const tree = buildTreeRows(rows, 'Id', 'ParentId');
    expect(tree.map((row) => row.id)).toEqual([1, 4]);
    expect(tree[0].children?.[0].id).toBe(2);
    expect(tree[0].children?.[0].children?.[0].id).toBe(3);
  });

  it('父键为 -1 视为根，找不到父行视为根', () => {
    const tree = buildTreeRows([{ id: 1, parentId: -1 }, { id: 2, parentId: 99 }], 'Id', 'ParentId');
    expect(tree.map((row) => row.id)).toEqual([1, 2]);
  });

  it('成环无根时回退扁平数据，避免整表消失', () => {
    const cyclic = [
      { id: 1, parentId: 2 },
      { id: 2, parentId: 1 },
    ];
    expect(buildTreeRows(cyclic, 'Id', 'ParentId')).toHaveLength(2);
  });

  it('自动识别 ParentId 父字段', () => {
    const fields = [field('Id'), field('Name', 'String'), field('ParentId')];
    expect(detectTreeField(fields, 'Id')).toBe('ParentId');
  });

  it('主键同名与显式级联字段不参与树识别', () => {
    expect(detectTreeField([field('ParentId')], 'ParentId')).toBeUndefined();
    expect(detectTreeField([field('ParentId', 'Int32', { parentField: 'AreaId' })], 'Id')).toBeUndefined();
  });
});
