import { describe, expect, it } from 'vitest';
import {
  findMenuItem,
  findMenuRemark,
  findMenuTitle,
  flattenMenus,
  getMenuPath,
  isSearchableMenu,
  searchMenus,
  type MenuItemWithRemark,
} from '@/utils/menuSearch';

const menus: MenuItemWithRemark[] = [
  {
    id: 1,
    name: 'System',
    displayName: '系统管理',
    parentId: 0,
    url: '~',
    visible: true,
    pinYin: 'xitongguanli',
    initials: 'xtgl',
    remark: '系统管理描述',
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
        remark: '用户管理描述',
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
        remark: '  隐藏页描述  ',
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

  it('平铺菜单保留描述，支持大小写与末尾斜杠', () => {
    const flat = flattenMenus(menus);
    expect(flat[1].remark).toBe('用户管理描述');
    expect(findMenuItem(flat, '/admin/user')?.title).toBe('用户');
    expect(findMenuItem(flat, '/Admin/User/')?.remark).toBe('用户管理描述');
    expect(findMenuItem(flat, '/missing')).toBeUndefined();
  });

  it('菜单描述去空白，隐藏菜单也能取到', () => {
    const flat = flattenMenus(menus);
    expect(findMenuRemark(flat, '/Admin/User')).toBe('用户管理描述');
    expect(findMenuRemark(flat, '/Admin/Hidden')).toBe('隐藏页描述');
    expect(findMenuRemark(flat, '/missing')).toBe('');
  });

  it('路径未命中时按菜单编号兜底', () => {
    const flat = flattenMenus(menus);
    expect(findMenuItem(flat, '/missing', 2)?.title).toBe('用户');
    expect(findMenuTitle(flat, '/missing', 2)).toBe('用户');
    expect(findMenuRemark(flat, '/missing', 2)).toBe('用户管理描述');
    expect(findMenuItem(flat, '/missing', 999)).toBeUndefined();
  });

  it('兼容 ~ 前缀的菜单地址', () => {
    const tildeMenus: MenuItemWithRemark[] = [
      {
        id: 9,
        name: 'Report',
        displayName: '报表',
        parentId: 0,
        url: '~Admin/Report',
        visible: true,
        remark: '报表描述',
        children: [],
      },
    ];
    const flat = flattenMenus(tildeMenus);
    expect(findMenuTitle(flat, '/Admin/Report')).toBe('报表');
    expect(findMenuRemark(flat, '/Admin/Report/')).toBe('报表描述');
  });

  it('~ 别名排在裸路径之前时，仍优先命中裸路径', () => {
    const conflictMenus: MenuItemWithRemark[] = [
      {
        id: 21,
        name: 'AliasUser',
        displayName: '别名用户',
        parentId: 0,
        url: '~/Admin/User',
        visible: true,
        remark: '别名描述',
        children: [],
      },
      {
        id: 22,
        name: 'User',
        displayName: '用户',
        parentId: 0,
        url: '/Admin/User',
        visible: true,
        remark: '裸路径描述',
        children: [],
      },
    ];
    const flat = flattenMenus(conflictMenus);
    expect(findMenuItem(flat, '/Admin/User')?.id).toBe(22);
    expect(findMenuTitle(flat, '/Admin/User')).toBe('用户');
    expect(findMenuRemark(flat, '/Admin/User')).toBe('裸路径描述');
  });

  it('尾斜杠菜单排在裸路径之前时，仍优先精确裸路径', () => {
    const conflictMenus: MenuItemWithRemark[] = [
      {
        id: 31,
        name: 'SlashUser',
        displayName: '尾斜杠用户',
        parentId: 0,
        url: '/Admin/User/',
        visible: true,
        remark: '尾斜杠描述',
        children: [],
      },
      {
        id: 32,
        name: 'User',
        displayName: '用户',
        parentId: 0,
        url: '/Admin/User',
        visible: true,
        remark: '裸路径描述',
        children: [],
      },
    ];
    const flat = flattenMenus(conflictMenus);
    expect(findMenuItem(flat, '/Admin/User')?.id).toBe(32);
    expect(findMenuTitle(flat, '/Admin/User')).toBe('用户');
    expect(findMenuRemark(flat, '/Admin/User')).toBe('裸路径描述');
  });

  it('searchable=false 不进入搜索结果，未标记的隐藏菜单与显式可搜菜单保持原行为', () => {
    const node = (id: number, title: string, url: string, extra: Partial<MenuItemWithRemark> = {}): MenuItemWithRemark => ({
      id,
      name: `m${id}`,
      displayName: title,
      parentId: 0,
      url,
      visible: true,
      children: [],
      ...extra,
    });
    const flat = flattenMenus([
      node(1, '租户成员', '/Admin/TenantUser', { visible: false, searchable: false }),
      node(2, '隐藏可搜', '/Admin/HiddenSearchable', { visible: false, searchable: true }),
      node(3, '未标记隐藏', '/Admin/LegacyHidden', { visible: false }),
      node(4, '显式禁搜', '/Admin/VisibleDisabled', { searchable: false }),
      node(5, '用户管理', '/Admin/User'),
    ]);

    expect(flat.map((item) => item.searchable)).toEqual([false, true, true, false, true]);
    expect(
      searchMenus(flat, '/Admin', 20)
        .map((row) => row.menu.id)
        .sort((a, b) => a - b),
    ).toEqual([2, 3, 5]);
    expect(searchMenus(flat, '租户成员')).toEqual([]);
    expect(searchMenus(flat, '显式禁搜')).toEqual([]);
  });

  it('searchable=false 仍参与页头菜单匹配与标题解析，父节点禁搜不株连子菜单', () => {
    const flat = flattenMenus([
      {
        id: 1,
        name: 'Group',
        displayName: '分组禁搜',
        parentId: 0,
        url: '/Admin/Group',
        visible: false,
        searchable: false,
        remark: '禁搜描述',
        children: [
          { id: 2, name: 'Child', displayName: '可搜子页', parentId: 1, url: '/Admin/Group/Child', visible: true, children: [] },
        ],
      } as MenuItemWithRemark,
    ]);

    expect(findMenuTitle(flat, '/Admin/Group')).toBe('分组禁搜');
    expect(findMenuRemark(flat, '/Admin/Group')).toBe('禁搜描述');
    expect(findMenuItem(flat, '/Admin/Group', 1)?.id).toBe(1);
    const ids = searchMenus(flat, '分组').map((row) => row.menu.id);
    expect(ids).not.toContain(1);
    expect(ids).toContain(2);
  });

  it('isSearchableMenu：显式 false、无地址与 ~ 区域根不参与', () => {
    expect(isSearchableMenu({ path: '/Admin/User' })).toBe(true);
    expect(isSearchableMenu({ path: '/Admin/User', searchable: true })).toBe(true);
    expect(isSearchableMenu({ path: '/Admin/User', searchable: false })).toBe(false);
    expect(isSearchableMenu({ path: '' })).toBe(false);
    expect(isSearchableMenu({ path: '~' })).toBe(false);
    expect(isSearchableMenu({ path: '~/Admin' })).toBe(false);
  });

  it('根路径 / 仍按原样精确匹配', () => {
    const rootMenus: MenuItemWithRemark[] = [
      {
        id: 41,
        name: 'Home',
        displayName: '首页',
        parentId: 0,
        url: '/',
        visible: true,
        remark: '首页描述',
        children: [],
      },
      {
        id: 42,
        name: 'AliasHome',
        displayName: '别名首页',
        parentId: 0,
        url: '~/',
        visible: true,
        remark: '别名首页描述',
        children: [],
      },
    ];
    const flat = flattenMenus(rootMenus);
    expect(findMenuItem(flat, '/')?.id).toBe(41);
    expect(findMenuTitle(flat, '/')).toBe('首页');
    expect(findMenuRemark(flat, '/')).toBe('首页描述');
  });
});
