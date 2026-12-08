import { describe, expect, it } from 'vitest';
import {
  isUserProvider,
  mapProviderApiPath,
  mapProviderQuery,
  mapProviderUserPath,
  mapProviderUserQuery,
  mergeMapOptions,
  readAnyCase,
  readMapProvider,
  resolveMapProviderArea,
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

describe('关联表接口与查询参数（真实路由）', () => {
  it('用户走服务接口 /Cube/UserSearch，不带 /api 前缀', () => {
    const provider = { entity: 'User', key: 'Id' };
    expect(isUserProvider(provider)).toBe(true);
    expect(mapProviderUserPath(provider)).toBe('/Cube/UserSearch');
    expect(mapProviderUserQuery(' 石头 ')).toEqual({ key: '石头' });
    expect(mapProviderUserQuery('   ')).toEqual({ key: undefined });
  });

  it('其它实体默认落 Admin 区域，路由为 /Admin/{entity}', () => {
    const provider = { entity: 'Tenant', key: 'Id' };
    expect(isUserProvider(provider)).toBe(false);
    expect(resolveMapProviderArea(provider)).toEqual({ area: 'Admin', controller: 'Tenant' });
    expect(mapProviderApiPath(provider)).toBe('/Admin/Tenant');
  });

  it('关键字参数用 key（同时带 q 以兼容自定义 Search 的实体）', () => {
    const provider = { entity: 'Tenant', key: 'Id' };
    // 实测：?q=admin → 0 行（静默空），?key=admin → 有数据
    expect(mapProviderQuery(provider, '默认')).toEqual({ q: '默认', key: '默认', pageSize: 20 });
    expect(mapProviderQuery(provider, '  ')).toEqual({ q: undefined, key: undefined, pageSize: 20 });
    // 用户分支仍走 key
    expect(mapProviderQuery({ entity: 'User', key: 'Id' }, 'admin')).toEqual({ key: 'admin' });
  });

  it('跨区域：Area/CronJob 走 /api/Cube/{entity}，避免 Admin 区 404', () => {
    expect(resolveMapProviderArea({ entity: 'Area', key: 'Id' })).toEqual({ area: 'Cube', controller: 'Area' });
    expect(mapProviderApiPath({ entity: 'Area', key: 'Id' })).toBe('/Cube/Area');
    expect(mapProviderApiPath({ entity: 'Department', key: 'Id' })).toBe('/Admin/Department');
  });

  it('mapProvider.table 形如 Area.Controller 时以其为准', () => {
    expect(resolveMapProviderArea({ entity: 'Department', key: 'Id', table: 'Cube.Department' })).toEqual({
      area: 'Cube',
      controller: 'Department',
    });
    expect(resolveMapProviderArea({ entity: 'User', key: 'Id' })).toBeNull();
  });
});

describe('toMapOptions（提交值与显示名）', () => {
  it('按 mapProvider.display 取显示名，值为关联键', () => {
    // 真实 UserOnline 搜索项：display=Name
    const provider = { entity: 'Tenant', key: 'Id', display: 'Name' };
    expect(toMapOptions({ data: [{ Id: 1, Name: '默认租户' }] }, provider)).toEqual([{ value: 1, label: '默认租户' }]);
  });

  it('用户行显示昵称：display 缺失时按 displayName/name 回退，值取用户编号', () => {
    const provider = { entity: 'User', key: 'Id', display: 'DisplayName' };
    expect(toMapOptions([{ id: 1, name: 'admin', displayName: '管理员' }], provider)).toEqual([
      { value: 1, label: '管理员' },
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
