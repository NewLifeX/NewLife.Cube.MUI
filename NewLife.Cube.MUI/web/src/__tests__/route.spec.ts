import { describe, expect, it } from 'vitest';
import {
  encodeAiQuery,
  entityBasePath,
  normalizeAppPath,
  resolveAiTarget,
  resolvePageKind,
  resolveRecordId,
  stringifyAiQuery,
  trimTrailingSlash,
} from '@/utils/route';

describe('normalizeAppPath', () => {
  it('兼容历史根路径前缀并保证站内地址以 / 开头', () => {
    expect(normalizeAppPath('/~/Admin/Log')).toBe('/Admin/Log');
    expect(normalizeAppPath('~/Admin/Log?userId=2')).toBe('/Admin/Log?userId=2');
    expect(normalizeAppPath('Admin/Log')).toBe('/Admin/Log');
    expect(normalizeAppPath('  /Admin/User  ')).toBe('/Admin/User');
    expect(normalizeAppPath('')).toBe('');
  });

  it('外链与 mailto/tel 保持原样', () => {
    expect(normalizeAppPath('https://newlifex.com/cube')).toBe('https://newlifex.com/cube');
    expect(normalizeAppPath('//cdn.example.com/a')).toBe('//cdn.example.com/a');
    expect(normalizeAppPath('mailto:test@example.com')).toBe('mailto:test@example.com');
  });
});

describe('trimTrailingSlash', () => {
  it('去掉末尾斜杠，根路径与空值保持 /', () => {
    expect(trimTrailingSlash('/profile/tenants/')).toBe('/profile/tenants');
    expect(trimTrailingSlash('/profile/tenants//')).toBe('/profile/tenants');
    expect(trimTrailingSlash('/profile')).toBe('/profile');
    expect(trimTrailingSlash('/')).toBe('/');
    expect(trimTrailingSlash('')).toBe('/');
  });
});

describe('route', () => {
  it('去掉编辑/新增/详情动作段', () => {
    expect(entityBasePath('/Admin/User/Edit')).toBe('/Admin/User');
    expect(entityBasePath('/Admin/User/Edit/12')).toBe('/Admin/User');
    expect(entityBasePath('/Admin/User/Detail/12')).toBe('/Admin/User');
    expect(entityBasePath('/Admin/User/')).toBe('/Admin/User');
    expect(entityBasePath('/')).toBe('/');
  });

  it('解析 AI 目标页面', () => {
    expect(resolveAiTarget('/Admin/User/Edit?id=1')).toEqual({
      area: 'Admin',
      controller: 'User',
      basePath: '/Admin/User',
    });
    expect(resolveAiTarget('/User')).toEqual({ area: '', controller: 'User', basePath: '/User' });
  });

  it('识别页面类型与记录编号', () => {
    expect(resolvePageKind('/Admin/User/Detail/12', '')).toBe('detail');
    expect(resolvePageKind('/Admin/User', '?id=3')).toBe('form');
    expect(resolvePageKind('/Admin/User', '')).toBe('list');
    expect(resolveRecordId('/Admin/User', '?id=3')).toBe(3);
    expect(resolveRecordId('/Admin/User/Detail/12', '')).toBe(12);
    expect(resolveRecordId('/Admin/User', '')).toBe(0);
  });

  it('序列化数组条件并编码 Base64', () => {
    expect(stringifyAiQuery({ Q: '张三', ids: [1, 2], empty: '' })).toBe('Q=%E5%BC%A0%E4%B8%89&ids%5B0%5D=1&ids%5B1%5D=2');
    const encoded = encodeAiQuery({ Q: '张三' });
    const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    expect(new TextDecoder().decode(bytes)).toBe('Q=%E5%BC%A0%E4%B8%89');
    expect(encodeAiQuery({})).toBe('');
  });
});
