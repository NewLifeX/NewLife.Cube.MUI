import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import {
  applyTenantQueryDefaults,
  isTenantRelationField,
  readTenantIdFromQuery,
  tenantMembersPath,
  tenantRelationKey,
} from '@/utils/tenantMembers';

function mapping(extra: Record<string, unknown>): { field: DataField } {
  return { field: { name: 'TenantId', ...extra } as DataField };
}

describe('成员管理入口', () => {
  it('租户行生成带 tenantId 的成员管理地址', () => {
    expect(tenantMembersPath(5)).toBe('/admin/tenants/members?tenantId=5');
    expect(tenantMembersPath('12')).toBe('/admin/tenants/members?tenantId=12');
  });

  it('非法租户编号不生成入口', () => {
    expect(tenantMembersPath(0)).toBe('');
    expect(tenantMembersPath('abc')).toBe('');
    expect(tenantMembersPath(undefined)).toBe('');
  });
});

describe('tenantId 查询参数', () => {
  it('解析地址里的 tenantId，缺省或非法时为 0', () => {
    expect(readTenantIdFromQuery('?tenantId=7')).toBe(7);
    expect(readTenantIdFromQuery('tenantId=8&x=1')).toBe(8);
    expect(readTenantIdFromQuery('?tenantId=0')).toBe(0);
    expect(readTenantIdFromQuery('?tenantId=abc')).toBe(0);
    expect(readTenantIdFromQuery('')).toBe(0);
    expect(readTenantIdFromQuery(undefined)).toBe(0);
  });
});

describe('租户关系字段与新增预填', () => {
  it('按 mapField 识别租户键，兼容显式字段名', () => {
    const field = mapping({ mapField: 'TenantId', mapProvider: { entity: 'Tenant' } });
    expect(tenantRelationKey(field.field as unknown as Record<string, unknown>)).toBe('TenantId');
    expect(isTenantRelationField(field.field as unknown as Record<string, unknown>)).toBe(true);
    expect(isTenantRelationField({ name: 'TenantKey' }, 'TenantKey')).toBe(true);
    expect(isTenantRelationField({ name: 'UserId' })).toBe(false);
  });

  it('新增表单用 tenantId 预填关联键，且不覆盖已有值', () => {
    const fields = [mapping({ name: 'RoleIds' }), mapping({ mapField: 'TenantId' })];
    expect(applyTenantQueryDefaults({ TenantId: '' }, fields, '?tenantId=9')).toEqual({ TenantId: 9 });
    expect(applyTenantQueryDefaults({ TenantId: 3 }, fields, '?tenantId=9')).toEqual({ TenantId: 3 });
  });

  it('无 tenantId 参数或表单没有租户字段时保持原样', () => {
    const fields = [mapping({ mapField: 'TenantId' })];
    const base = { TenantId: '' };
    expect(applyTenantQueryDefaults(base, fields, '')).toBe(base);
    const other = { RoleIds: '' };
    expect(applyTenantQueryDefaults(other, [mapping({ name: 'RoleIds' })], '?tenantId=9')).toBe(other);
  });
});
