/**
 * 应用级状态：主题、侧边栏、站点品牌
 */
import { create } from 'zustand';
import type { SiteConfig } from '@newlifex/cube';
import { setSiteDefaultLanguage, t } from '@/i18n';

const DARK_KEY = 'cube-dark-mode';
const COLLAPSED_KEY = 'cube-sidebar-collapsed';
const LAYOUT_KEY = 'cube-layout-mode';

export type LayoutMode = 'side' | 'top' | 'mix';

function readLayout(): LayoutMode {
  try {
    const value = localStorage.getItem(LAYOUT_KEY);
    return value === 'top' || value === 'mix' ? value : 'side';
  } catch {
    return 'side';
  }
}

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value === '1';
  } catch {
    return fallback;
  }
}

function writeFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    /* 忽略 */
  }
}

interface AppState {
  darkMode: boolean;
  collapsed: boolean;
  layout: LayoutMode;
  siteName: string;
  logo: string;
  copyright: string;
  site: SiteConfig | null;
  toggleDark: () => void;
  toggleCollapse: () => void;
  setLayout: (layout: LayoutMode) => void;
  setSiteInfo: (info: SiteConfig) => void;
}

export const useAppStore = create<AppState>((set) => ({
  darkMode: readFlag(DARK_KEY, false),
  collapsed: readFlag(COLLAPSED_KEY, false),
  layout: readLayout(),
  siteName: t('魔方管理平台'),
  logo: '',
  copyright: '',
  site: null,
  toggleDark: () =>
    set((state) => {
      const darkMode = !state.darkMode;
      writeFlag(DARK_KEY, darkMode);
      return { darkMode };
    }),
  toggleCollapse: () =>
    set((state) => {
      const collapsed = !state.collapsed;
      writeFlag(COLLAPSED_KEY, collapsed);
      return { collapsed };
    }),
  setLayout: (layout) => {
    try {
      localStorage.setItem(LAYOUT_KEY, layout);
    } catch {
      /* 忽略 */
    }
    set({ layout });
  },
  setSiteInfo: (info) => {
    setSiteDefaultLanguage(info.language?.default);
    set((state) => ({
      site: info,
      siteName: info.name || state.siteName,
      logo: info.logo || state.logo,
      copyright: info.copyright || state.copyright,
    }));
  },
}));
