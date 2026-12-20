/**
 * 多标签页状态（sessionStorage 持久化）
 *
 * 标签由路由自动打开；关闭单个/关闭其他/关闭全部沿用共享包的纯函数口径。
 * 首页标签固定不可关闭；最多保留 20 个标签，超出淘汰最早的非首页标签。
 * 使用 sessionStorage：同一标签页刷新后恢复，新开窗口保持干净会话。
 */
import { create } from 'zustand';
import { closeAllTabs, closeOtherTabs, closeTab, createTab, openTab, type TabItem } from '@newlifex/cube';
import { t } from '@/i18n';

const STORAGE_KEY = 'cube-tabs';
const MAX_TABS = 20;

/** 首页标签 */
export function homeTab(): TabItem {
  return { ...createTab('/home', '/home', t('工作台')), closable: false };
}

function readTabs(): TabItem[] | null {
  try {
    // 兼容旧版本写入 localStorage 的标签，读取后迁移到 sessionStorage
    const raw = sessionStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const list = JSON.parse(raw) as TabItem[];
    if (!Array.isArray(list)) return null;
    return list
      .filter((item) => item && typeof item.id === 'string' && typeof item.path === 'string' && item.path !== '/')
      .map((item) => ({ ...item, closable: item.id !== homeTab().id }))
      .slice(0, MAX_TABS);
  } catch {
    return null;
  }
}

function writeTabs(tabs: TabItem[]): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tabs));
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* 忽略 */
  }
}

interface TabsState {
  tabs: TabItem[];
  activeId: string;
  add: (tab: TabItem) => void;
  setActive: (id: string) => void;
  close: (id: string) => { nextActiveId: string | null };
  closeOthers: (id: string) => void;
  closeAll: () => { nextActiveId: string | null };
  syncTitles: (resolve: (tab: TabItem) => string) => void;
}

const initialTabs = (() => {
  const saved = readTabs();
  const home = homeTab();
  if (!saved?.length) return [home];
  const withoutHome = saved.filter((item) => item.id !== home.id);
  return [home, ...withoutHome];
})();

export const useTabsStore = create<TabsState>((set, get) => ({
  tabs: initialTabs,
  activeId: initialTabs[initialTabs.length - 1]?.id ?? '',

  add: (tab) => {
    const tabs = openTab(get().tabs, tab);
    const unique = tabs.filter((item, index) => tabs.findIndex((x) => x.id === item.id) === index);
    let trimmed = unique;
    if (unique.length > MAX_TABS) {
      const last = unique[unique.length - 1];
      const middle = unique.slice(1).filter((item) => item.id !== last.id);
      trimmed = [unique[0], ...middle.slice(-(MAX_TABS - 2)), last];
    }
    writeTabs(trimmed);
    set({ tabs: trimmed, activeId: tab.id });
  },

  setActive: (id) => set({ activeId: id }),

  close: (id) => {
    const state = get();
    const result = closeTab(state.tabs, id, state.activeId);
    writeTabs(result.tabs);
    set({ tabs: result.tabs, activeId: result.nextActiveId ?? state.activeId });
    return { nextActiveId: result.nextActiveId };
  },

  closeOthers: (id) => {
    const tabs = closeOtherTabs(get().tabs, id);
    writeTabs(tabs);
    set({ tabs, activeId: id });
  },

  closeAll: () => {
    const state = get();
    const tabs = closeAllTabs(state.tabs);
    writeTabs(tabs);
    const next = tabs[tabs.length - 1]?.id ?? null;
    set({ tabs, activeId: next ?? state.activeId });
    return { nextActiveId: next };
  },

  syncTitles: (resolve) => {
    const state = get();
    let changed = false;
    const tabs = state.tabs.map((tab) => {
      const title = resolve(tab);
      if (!title || title === tab.title) return tab;
      changed = true;
      return { ...tab, title };
    });
    if (!changed) return;
    writeTabs(tabs);
    set({ tabs });
  },
}));
