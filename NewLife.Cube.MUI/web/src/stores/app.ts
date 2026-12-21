/**
 * 应用级状态：主题、侧边栏、站点品牌
 */
import { create } from 'zustand';
import type { SiteConfig } from '@newlifex/cube';
import { silentServiceClient } from '@/api';
import { setSiteDefaultLanguage, t } from '@/i18n';

const DARK_KEY = 'cube-dark-mode';
const COLLAPSED_KEY = 'cube-sidebar-collapsed';
const LAYOUT_KEY = 'cube-layout-mode';

export type LayoutMode = 'side' | 'top' | 'mix';

/** 后端 MUI 皮肤设置的默认明暗主题 */
export type DefaultTheme = 'system' | 'light' | 'dark';

function readThemePreference(): boolean | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const value = localStorage.getItem(DARK_KEY);
    if (value === '1') return true;
    if (value === '0') return false;
    return null;
  } catch {
    return null;
  }
}

/** 是否已有用户主动保存过的明暗主题偏好 */
export function hasThemePreference(): boolean {
  return readThemePreference() !== null;
}

function systemPrefersDark(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    );
  } catch {
    return false;
  }
}

/**
 * 将皮肤设置的 DefaultTheme 归一为 system/light/dark；兼容 auto 作为 system 的别名
 *
 * @param value 后端返回的 defaultTheme
 * @returns 合法主题值；无法识别时返回 null
 */
export function normalizeDefaultTheme(value: unknown): DefaultTheme | null {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (text === 'system' || text === 'auto') return 'system';
  if (text === 'light' || text === 'dark') return text;
  return null;
}

/**
 * 解析站点默认明暗主题；system 按当前浏览器偏好换算为布尔值
 *
 * @param value 后端返回的 defaultTheme
 * @param prefersDark 系统是否偏好深色
 * @returns 深色返回 true，浅色返回 false，非法值返回 null
 */
export function resolveDefaultDarkMode(value: unknown, prefersDark = systemPrefersDark()): boolean | null {
  const theme = normalizeDefaultTheme(value);
  if (!theme) return null;
  if (theme === 'system') return prefersDark;
  return theme === 'dark';
}

function unwrapSetting(data: unknown): Record<string, unknown> | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const body = data as Record<string, unknown>;
  const inner = body.data;
  return inner && typeof inner === 'object' ? (inner as Record<string, unknown>) : body;
}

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
  /** 是否已尝试读取 MUI 皮肤设置，避免重复请求 */
  skinSettingLoaded: boolean;
  /** 本次会话中用户是否手动切换过主题，避免异步读取覆盖手动选择 */
  themePreferenceTouched: boolean;
  toggleDark: () => void;
  toggleCollapse: () => void;
  setLayout: (layout: LayoutMode) => void;
  setSiteInfo: (info: SiteConfig) => void;
  /** 读取 MUI 皮肤设置；仅在用户尚未选择主题时应用站点默认明暗主题 */
  fetchSkinSetting: () => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  darkMode: readThemePreference() ?? false,
  collapsed: readFlag(COLLAPSED_KEY, false),
  layout: readLayout(),
  siteName: t('魔方管理平台'),
  logo: '',
  copyright: '',
  site: null,
  skinSettingLoaded: false,
  themePreferenceTouched: false,
  toggleDark: () =>
    set((state) => {
      const darkMode = !state.darkMode;
      writeFlag(DARK_KEY, darkMode);
      return { darkMode, themePreferenceTouched: true };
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
  fetchSkinSetting: async () => {
    if (get().skinSettingLoaded) return;
    set({ skinSettingLoaded: true });
    try {
      // 后台读取皮肤设置使用静默客户端：共享令牌、语言头与 401 处理，失败时不弹全局错误提示
      const res = await silentServiceClient.get('/Admin/MUI');
      const payload = unwrapSetting(res?.data);
      const darkMode = resolveDefaultDarkMode(payload?.defaultTheme ?? payload?.DefaultTheme);
      if (darkMode !== null && !get().themePreferenceTouched && !hasThemePreference()) set({ darkMode });
    } catch {
      /* 皮肤设置读取失败沿用当前主题，不阻塞页面 */
    }
  },
}));
