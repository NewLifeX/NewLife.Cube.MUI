// 角色权限串单测：序列化与解析
import { describe, expect, it } from 'vitest';
import { buildPermissionString, parsePermissionString } from '@/utils/permissions';

describe('角色权限串', () => {
  it('只序列化非零权限位', () => {
    expect(buildPermissionString({ 1: 3, 2: 8, 3: 0 })).toBe('1#3,2#8');
    expect(buildPermissionString({})).toBe('');
  });

  it('解析权限串并忽略非法项', () => {
    expect(parsePermissionString('1#3,2#8')).toEqual({ 1: 3, 2: 8 });
    expect(parsePermissionString('abc#1,3#x,4#1')).toEqual({ 3: 0, 4: 1 });
    expect(parsePermissionString('')).toEqual({});
  });
});
