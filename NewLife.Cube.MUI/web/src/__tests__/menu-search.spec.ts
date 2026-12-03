import { describe, expect, it } from 'vitest';
import type { MenuItem } from '@newlifex/cube';
import { findMenuTitle, flattenMenus, getMenuPath, searchMenus } from '@/utils/menuSearch';

const menus: MenuItem[] = [
  {
    id: 1,
    name: 'System',
    displayName: '系统管理',
    parentId: 0,
    url: '~',
    visible: true,
    pinYin: 'xitongguanli',
    initials: 'xtgl',
    children: [
      {
        id: 2,
        name: 'User',
        displayName: '用户',
        parentId: 1,
        url: '/Admin/User',
        visible: true,
        pinYin: 'yonghu',
        initials: 'yh',
        children: [],
      },
      {
        id: 3,
        name: 'Hidden',
        displayName: '隐藏页',
        parentId: 1,
        url: '/Admin/Hidden',
        visible: false,
        pinYin: 'yincangye',
        initials: 'ycy',
        children: [],
      },
    ],
  },
];

describe('menuSearch', () => {
  it('平铺菜单并保留父级编号', () => {
    const flat = flattenMenus(menus);
    expect(flat.map((item) => item.id)).toEqual([1, 2, 3]);
    expect(flat[1].parentId).toBe(1);
  });

  it('按拼音首字母搜索', () => {
    const flat = flattenMenus(menus);
    const result = searchMenus(flat, 'yh');
    expect(result[0].menu.title).toBe('用户');
    expect(result[0].path).toBe('系统管理 › 用户');
  });

  it('多关键字要求全部命中，隐藏菜单也参与', () => {
    const flat = flattenMenus(menus);
    expect(searchMenus(flat, '系统 用户')[0].menu.title).toBe('用户');
    expect(searchMenus(flat, 'ycy')[0].menu.title).toBe('隐藏页');
  });

  it('无命中返回空数组，空关键字不搜索', () => {
    const flat = flattenMenus(menus);
    expect(searchMenus(flat, '不存在')).toEqual([]);
    expect(searchMenus(flat, '  ')).toEqual([]);
  });

  it('获取层级路径与标签标题', () => {
    const flat = flattenMenus(menus);
    expect(getMenuPath(flat, flat[1])).toBe('系统管理 › 用户');
    expect(findMenuTitle(flat, '/Admin/User')).toBe('用户');
    expect(findMenuTitle(flat, '/missing')).toBe('');
  });
});
