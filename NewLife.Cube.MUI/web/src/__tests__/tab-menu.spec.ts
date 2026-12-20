import { describe, expect, it } from 'vitest';
import type { TabItem } from '@newlifex/cube';
import { clampTabMenuPosition, getTabMenuState } from '@/utils/tabMenu';

const home: TabItem = { id: '/home', path: '/home', fullPath: '/home', title: '工作台', closable: false };
const user: TabItem = { id: '/Admin/User', path: '/Admin/User', fullPath: '/Admin/User', title: '用户', closable: true };
const role: TabItem = { id: '/Admin/Role', path: '/Admin/Role', fullPath: '/Admin/Role', title: '角色', closable: true };
const tabs = [home, user, role];

describe('页签右键菜单状态', () => {
  it('可关闭标签的动作均可用，固定首页不可单独关闭', () => {
    expect(getTabMenuState(tabs, '/Admin/User')).toEqual({
      refresh: true,
      close: true,
      closeOthers: true,
      closeAll: true,
    });
    expect(getTabMenuState(tabs, '/home')).toEqual({
      refresh: true,
      close: false,
      closeOthers: true,
      closeAll: true,
    });
  });

  it('只剩固定首页时关闭动作全部禁用；目标不存在时全部不可用', () => {
    expect(getTabMenuState([home], '/home')).toEqual({
      refresh: true,
      close: false,
      closeOthers: false,
      closeAll: false,
    });
    expect(getTabMenuState(tabs, 'missing')).toEqual({
      refresh: false,
      close: false,
      closeOthers: false,
      closeAll: false,
    });
  });
});

describe('页签右键菜单位置', () => {
  it('优先保留鼠标坐标，越界时收拢到视口内', () => {
    expect(clampTabMenuPosition(120, 80, 168, 168, 1440, 900)).toEqual({ left: 120, top: 80 });
    expect(clampTabMenuPosition(1400, 880, 168, 168, 1440, 900)).toEqual({ left: 1264, top: 724 });
    expect(clampTabMenuPosition(-10, -20, 168, 168, 1440, 900)).toEqual({ left: 8, top: 8 });
    expect(clampTabMenuPosition(10, 10, 400, 400, 300, 300)).toEqual({ left: 8, top: 8 });
  });
});
