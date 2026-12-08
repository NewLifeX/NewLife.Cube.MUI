import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import {
  applyTenantQueryDefaults,
  canRemoveMember,
  canToggleMember,
  filterTenantRoles,
  isTenantRelationField,
  memberGuard,
  parseRoleIds,
  readTenantIdFromQuery,
  tenantMembersPath,
  tenantRelationKey,
} from '@/utils/tenantMembers';

function mapping(extra: Record<string, unknown>): { field: DataField } {
  return { field: { name: 'TenantId', ...extra } as DataField };
}

describe('角色过滤与保护规则（对齐 TenantMemberRules）', () => {
  const roles = [
    { id: 10, name: '普通用户-默认租户', tenantId: 1 },
    { id: 11, name: '管理员-默认租户', tenantId: 1 },
    { id: 33, name: '系统管理员', tenantId: 0 },
    { id: 88, name: '其他租户角色', tenantId: 2 },
  ];

  it('租户 roleIds 为空表示不限制，但按租户归属过滤', () => {
    expect(filterTenantRoles(roles, null, 1).map((r) => r.id)).toEqual([10, 11, 33]);
    expect(filterTenantRoles(roles, '', 1).map((r) => r.id)).toEqual([10, 11, 33]);
  });

  it('租户限定 roleIds 时只保留白名单内角色', () => {
    expect(filterTenantRoles(roles, '10,33', 1).map((r) => r.id)).toEqual([10, 33]);
    expect(filterTenantRoles(roles, [11], 1).map((r) => r.id)).toEqual([11]);
  });

  it('解析逗号分隔 / 数组角色编号', () => {
    expect([...parseRoleIds('10, 11，12')!]).toEqual([10, 11, 12]);
    expect([...parseRoleIds([10, 0, -1, 12])!]).toEqual([10, 12]);
    expect(parseRoleIds(null)).toBeNull();
    expect(parseRoleIds('  ')!.size).toBe(0);
  });

  it('管理员不可停用/移除，本人可停用但不可自移除', () => {
    // managerId=1，当前用户 id=1
    expect(memberGuard(1, 1, 1)).toBe('admin');
    expect(canToggleMember(1, 1, 1)).toBe(false);
    expect(canRemoveMember(1, 1, 1)).toBe(false);
    // 本人（非管理员）：可停用、不可移除
    expect(memberGuard(9, 1, 9)).toBe('self');
    expect(canToggleMember(9, 1, 9)).toBe(true);
    expect(canRemoveMember(9, 1, 9)).toBe(false);
    // 普通成员：都可操作
    expect(memberGuard(9, 1, 2)).toBeNull();
    expect(canToggleMember(9, 1, 2)).toBe(true);
    expect(canRemoveMember(9, 1, 2)).toBe(true);
    // 未设置管理员（managerId=0）时不误判
    expect(memberGuard(0, 0, 5)).toBeNull();
  });
});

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
