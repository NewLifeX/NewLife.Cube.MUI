import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('@/api', () => ({ silentServiceClient: { get } }));

import {
  hasThemePreference,
  normalizeDefaultTheme,
  resolveDefaultDarkMode,
  useAppStore,
} from '@/stores/app';
import { translate } from '@/i18n';

const DARK_KEY = 'cube-dark-mode';

function installBrowser(entries: Record<string, string> = {}, prefersDark = false) {
  const store = new Map(Object.entries(entries));
  const setItem = vi.fn((key: string, value: string) => {
    store.set(key, value);
  });
  const localStorage = {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem,
    removeItem: vi.fn((key: string) => {
      store.delete(key);
    }),
    clear: vi.fn(() => store.clear()),
  };
  const matchMedia = vi.fn((query: string) => ({
    matches: query === '(prefers-color-scheme: dark)' && prefersDark,
    media: query,
  }));
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('window', { localStorage, matchMedia });
  return { localStorage, setItem, matchMedia };
}

function resetStore(patch: { darkMode?: boolean; themePreferenceTouched?: boolean } = {}) {
  useAppStore.setState({
    darkMode: false,
    skinSettingLoaded: false,
    themePreferenceTouched: false,
    ...patch,
  });
}

describe('MUI 皮肤默认主题设置', () => {
  beforeEach(() => {
    resetStore();
    get.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('归一化后端主题值，system 用浏览器偏好解析为布尔明暗', () => {
    expect(normalizeDefaultTheme('system')).toBe('system');
    expect(normalizeDefaultTheme('DARK')).toBe('dark');
    expect(normalizeDefaultTheme(' light ')).toBe('light');
    expect(normalizeDefaultTheme('auto')).toBe('system');
    expect(normalizeDefaultTheme('unknown')).toBeNull();
    expect(normalizeDefaultTheme(undefined)).toBeNull();
    expect(resolveDefaultDarkMode('system', true)).toBe(true);
    expect(resolveDefaultDarkMode('system', false)).toBe(false);
    expect(resolveDefaultDarkMode('light', true)).toBe(false);
    expect(resolveDefaultDarkMode('dark', false)).toBe(true);
    expect(resolveDefaultDarkMode('sepia', true)).toBeNull();
  });

  it('用户未选择主题时应用站点默认主题且不写入本地偏好', async () => {
    const { localStorage, setItem } = installBrowser();
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'dark' } } });

    await useAppStore.getState().fetchSkinSetting();

    expect(get).toHaveBeenCalledWith('/Admin/MUI');
    expect(useAppStore.getState().darkMode).toBe(true);
    expect(localStorage.getItem(DARK_KEY)).toBeNull();
    expect(setItem).not.toHaveBeenCalled();
  });

  it.each([true, false])('system 按 matchMedia 偏好解析（偏好深色=%s），不固化站点默认值', async (prefersDark) => {
    const { localStorage, setItem, matchMedia } = installBrowser({}, prefersDark);
    resetStore({ darkMode: !prefersDark });
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'system' } } });

    await useAppStore.getState().fetchSkinSetting();

    expect(matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    expect(useAppStore.getState().darkMode).toBe(prefersDark);
    expect(localStorage.getItem(DARK_KEY)).toBeNull();
    expect(setItem).not.toHaveBeenCalled();
  });

  it.each([
    ['1', true, 'light', true],
    ['0', false, 'dark', false],
  ])('用户已手动保存主题偏好 %s 时不被站点默认值覆盖', async (stored, initial, server, expected) => {
    const { localStorage, setItem } = installBrowser({ [DARK_KEY]: stored });
    resetStore({ darkMode: initial });
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: server } } });

    await useAppStore.getState().fetchSkinSetting();

    expect(useAppStore.getState().darkMode).toBe(expected);
    expect(localStorage.getItem(DARK_KEY)).toBe(stored);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('兼容直接返回配置对象与 PascalCase 字段', async () => {
    installBrowser();
    resetStore({ darkMode: true });
    get.mockResolvedValue({ data: { DefaultTheme: ' light ' } });

    await useAppStore.getState().fetchSkinSetting();

    expect(useAppStore.getState().darkMode).toBe(false);
  });

  it('忽略非法主题值并保留当前主题', async () => {
    installBrowser();
    resetStore({ darkMode: true });
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'sepia' } } });

    await useAppStore.getState().fetchSkinSetting();

    expect(useAppStore.getState().darkMode).toBe(true);
  });

  it('手动切换照旧持久化，并优先于尚未返回的默认主题请求', async () => {
    const { localStorage } = installBrowser();
    let release: (value: unknown) => void = () => {};
    get.mockReturnValue(new Promise((resolve) => (release = resolve)));

    const pending = useAppStore.getState().fetchSkinSetting();
    useAppStore.getState().toggleDark();
    expect(useAppStore.getState().darkMode).toBe(true);
    expect(localStorage.getItem(DARK_KEY)).toBe('1');

    release({ data: { code: 0, data: { defaultTheme: 'light' } } });
    await pending;

    expect(useAppStore.getState().darkMode).toBe(true);
    expect(localStorage.getItem(DARK_KEY)).toBe('1');
  });

  it('存储不可写时手动切换仍在本次会话优先', async () => {
    const { localStorage } = installBrowser();
    localStorage.setItem.mockImplementation(() => {
      throw new Error('storage denied');
    });
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'light' } } });

    const pending = useAppStore.getState().fetchSkinSetting();
    useAppStore.getState().toggleDark();
    await pending;

    expect(useAppStore.getState().darkMode).toBe(true);
    expect(localStorage.getItem(DARK_KEY)).toBeNull();
  });

  it('读取设置失败静默回退，保持原主题且不重复请求', async () => {
    const { localStorage } = installBrowser({ [DARK_KEY]: '1' });
    resetStore({ darkMode: true });
    get.mockRejectedValue(new Error('network'));

    await expect(useAppStore.getState().fetchSkinSetting()).resolves.toBeUndefined();
    expect(get).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().darkMode).toBe(true);
    expect(localStorage.getItem(DARK_KEY)).toBe('1');

    await useAppStore.getState().fetchSkinSetting();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('并发读取设置只发一次请求', async () => {
    installBrowser();
    let release: (value: unknown) => void = () => {};
    get.mockReturnValue(new Promise((resolve) => (release = resolve)));

    const first = useAppStore.getState().fetchSkinSetting();
    const second = useAppStore.getState().fetchSkinSetting();
    expect(get).toHaveBeenCalledTimes(1);

    release({ data: { code: 0, data: { defaultTheme: 'dark' } } });
    await Promise.all([first, second]);
    expect(useAppStore.getState().darkMode).toBe(true);
  });

  it('识别本地合法主题偏好，缺失或损坏时视为未选择', () => {
    const { localStorage } = installBrowser();
    expect(hasThemePreference()).toBe(false);
    localStorage.setItem(DARK_KEY, '1');
    expect(hasThemePreference()).toBe(true);
    localStorage.setItem(DARK_KEY, '0');
    expect(hasThemePreference()).toBe(true);
    localStorage.setItem(DARK_KEY, 'invalid');
    expect(hasThemePreference()).toBe(false);
  });
});

describe('MUI 皮肤设置入口文案', () => {
  it('提供简体中文、繁体中文与英文标签', () => {
    expect(translate('zh-CN', 'MUI 皮肤设置')).toBe('MUI 皮肤设置');
    expect(translate('zh-TW', 'MUI 皮肤设置')).toBe('MUI 皮膚設定');
    expect(translate('en-US', 'MUI 皮肤设置')).toBe('MUI skin settings');
  });
});
