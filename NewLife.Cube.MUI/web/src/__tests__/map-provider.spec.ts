import { describe, expect, it } from 'vitest';
import {
  isUserProvider,
  mapProviderApiPath,
  mapProviderQuery,
  mergeMapOptions,
  readAnyCase,
  readMapProvider,
  toMapKeyValue,
  toMapOptions,
} from '@/utils/mapProvider';

describe('readMapProvider', () => {
  it('识别 camelCase 的 mapProvider 并补齐缺省键', () => {
    expect(
      readMapProvider({
        name: 'UserId',
        mapField: 'UserId',
        mapProvider: { entity: 'User', key: '', display: 'Nickname', table: 'User' },
      } as never),
    ).toEqual({ entity: 'User', key: 'Id', display: 'Nickname', table: 'User' });
  });

  it('兼容 PascalCase（C# 原样序列化）', () => {
    expect(
      readMapProvider({
        Name: 'TenantId',
        MapField: 'TenantId',
        MapProvider: { Entity: 'Tenant', Key: 'Id', Display: 'Name', Table: 'Tenant' },
      } as never),
    ).toEqual({ entity: 'Tenant', key: 'Id', display: 'Name', table: 'Tenant' });
  });

  it('无映射或缺少实体名时返回 null', () => {
    expect(readMapProvider({ name: 'Amount' })).toBeNull();
    expect(readMapProvider({ name: 'TenantId', mapProvider: { entity: '  ' } } as never)).toBeNull();
    expect(readMapProvider(undefined)).toBeNull();
  });
});

describe('关联表接口与查询参数', () => {
  it('用户走 /Cube/UserSearch 且用 key 检索', () => {
    const provider = { entity: 'User', key: 'Id' };
    expect(isUserProvider(provider)).toBe(true);
    expect(mapProviderApiPath(provider)).toBe('/Cube/UserSearch');
    expect(mapProviderQuery(provider, ' 石头 ')).toEqual({ key: '石头' });
  });

  it('其它实体走 /api/{entity} 且用 q 检索、限制 20 条', () => {
    const provider = { entity: 'Tenant', key: 'Id' };
    expect(isUserProvider(provider)).toBe(false);
    expect(mapProviderApiPath(provider)).toBe('/api/Tenant');
    expect(mapProviderQuery(provider, 'acme')).toEqual({ q: 'acme', pageSize: 20 });
  });

  it('空关键字不发送检索词（只取首页建议）', () => {
    expect(mapProviderQuery({ entity: 'User', key: 'Id' }, '   ')).toEqual({ key: undefined });
    expect(mapProviderQuery({ entity: 'Role', key: 'Id' }, '')).toEqual({ q: undefined, pageSize: 20 });
  });
});

describe('toMapOptions', () => {
  it('按 mapProvider.display 取显示名，值为关联键', () => {
    const provider = { entity: 'Tenant', key: 'Id', display: 'Name' };
    expect(toMapOptions([{ Id: 7, Name: '租户甲' }, { id: '8', name: '租户乙' }], provider)).toEqual([
      { value: 7, label: '租户甲' },
      { value: 8, label: '租户乙' },
    ]);
  });

  it('兼容 { data: [...] } 信封，显示名缺失时回退名称与关联键', () => {
    const provider = { entity: 'User', key: 'Id', display: 'Nickname' };
    expect(toMapOptions({ data: [{ id: 3, name: '大石头' }, { id: 4 }] }, provider)).toEqual([
      { value: 3, label: '大石头' },
      { value: 4, label: '4' },
    ]);
  });

  it('忽略无效行与空值关联键', () => {
    expect(toMapOptions([null, 3, { id: '   ' }, { name: '无主键' }], { entity: 'User', key: 'Id' })).toEqual([]);
    expect(toMapOptions(undefined, { entity: 'User', key: 'Id' })).toEqual([]);
  });
});

describe('关联键归一与合并', () => {
  it('纯数字转 number，保留前导零字符串', () => {
    expect(toMapKeyValue('12')).toBe(12);
    expect(toMapKeyValue(12)).toBe(12);
    expect(toMapKeyValue('0001')).toBe(1);
    expect(toMapKeyValue('  ')).toBeUndefined();
    expect(toMapKeyValue('abc')).toBe('abc');
  });

  it('远程结果不含当前选中值时保留已有选项用于回显', () => {
    const previous = [{ value: 9, label: '租户九' }];
    expect(mergeMapOptions([{ value: 1, label: '租户一' }], previous, '9')).toEqual([
      { value: 9, label: '租户九' },
      { value: 1, label: '租户一' },
    ]);
    expect(mergeMapOptions([{ value: 1, label: '租户一' }], previous, undefined)).toEqual([{ value: 1, label: '租户一' }]);
  });
});

describe('readAnyCase', () => {
  it('大小写不敏感命中第一个非空值', () => {
    expect(readAnyCase({ MinWidth: 120 }, 'minWidth')).toBe(120);
    // 同一对象里 'minWidth' 与 'MinWidth' 是同一个小写键，后写入者覆盖；构造器保证不会同时下发
    expect(readAnyCase({ minWidth: 0 }, 'minWidth')).toBe(0);
    expect(readAnyCase({ minWidth: null, MinWidth: 120 }, 'minWidth', 'MinWidth')).toBe(120);
    expect(readAnyCase({}, 'minWidth')).toBeUndefined();
    expect(readAnyCase(null, 'minWidth')).toBeUndefined();
  });
});
