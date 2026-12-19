import { describe, expect, it } from 'vitest';
import {
  formatMessage,
  getCurrentLanguage,
  isRtlLanguage,
  normalizeLanguage,
  resolveSelectableLanguages,
  translate,
} from '@/i18n';

describe('i18n', () => {
  it('归一化语言代码', () => {
    expect(normalizeLanguage('zh-CN')).toBe('zh-CN');
    expect(normalizeLanguage('zh-Hant')).toBe('zh-TW');
    expect(normalizeLanguage('zh_TW')).toBe('zh-TW');
    expect(normalizeLanguage('en')).toBe('en-US');
    expect(normalizeLanguage('fr-FR')).toBe('en-US');
    expect(normalizeLanguage('')).toBe('en-US');
  });

  it('词条翻译与回退源文', () => {
    expect(translate('zh-CN', '登录')).toBe('登录');
    expect(translate('en-US', '登录')).toBe('Sign in');
    expect(translate('en-US', '未定义词条')).toBe('未定义词条');
  });

  it('参数替换', () => {
    expect(formatMessage('共 {{count}} 条，{{name}}', { count: 3, name: '用户' })).toBe('共 3 条，用户');
    expect(formatMessage('{{missing}}')).toBe('{{missing}}');
  });

  it('站点语言清单与前端词典取交集', () => {
    const options = [
      { name: 'zh-CN', nativeName: '简体中文' },
      { name: 'en-US', nativeName: 'English' },
      { name: 'fr-FR', nativeName: 'Français' },
    ];
    expect(resolveSelectableLanguages(options).map((item) => item.value)).toEqual(['zh-CN', 'en-US']);
    expect(resolveSelectableLanguages(null)).toHaveLength(3);
  });

  it('识别 RTL 语言', () => {
    expect(isRtlLanguage('ar-SA')).toBe(true);
    expect(isRtlLanguage('he')).toBe(true);
    expect(isRtlLanguage('fa-IR')).toBe(true);
    expect(isRtlLanguage('zh-CN')).toBe(false);
    expect(isRtlLanguage('en-US')).toBe(false);
    expect(isRtlLanguage('')).toBe(false);
  });
});

describe('用户搜索错误文案', () => {
  it('简体、繁体与英文均有本地化词条', () => {
    const key = '用户搜索失败，请重试';
    expect(translate('zh-CN', key)).toBe('用户搜索失败，请重试');
    expect(translate('zh-TW', key)).toBe('使用者搜尋失敗，請重試');
    expect(translate('en-US', key)).toBe('Failed to search users. Try again.');
  });
});

describe('无浏览器环境的默认语言', () => {
  it('Node 单元测试不读取 Node 自带的 navigator.language，按产品默认 zh-CN 运行', () => {
    // CI Linux 的 Node 24 navigator.language 为 en-US；这里固定产品默认语言，避免用例依赖宿主语言
    expect(getCurrentLanguage()).toBe('zh-CN');
  });
});
