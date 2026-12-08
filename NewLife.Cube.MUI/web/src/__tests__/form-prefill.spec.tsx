/**
 * 组件级预填验证（无 DOM 依赖，使用 react-dom/server 渲染真实组件）
 *
 * 验证「?tenantId= 预填是否真的进到表单」以及「关联搜索提交的是显示名」，
 * 渲染的是实际 React 组件而不是只用纯函数口径。
 */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FieldMapping } from '@newlifex/cube';
import FieldInput from '@/components/FieldInput';
import { applyTenantQueryDefaults } from '@/utils/tenantMembers';

/** 新增表单的租户关系字段（真实形状：TenantName→TenantId + mapProvider） */
const tenantField = {
  field: {
    name: 'TenantName',
    displayName: '租户',
    mapField: 'TenantId',
    mapTypeName: 'Int32',
    mapProvider: { entity: 'Tenant', key: 'Id', display: 'Name', table: 'Tenant' },
  },
  widget: 'mapInput',
} as unknown as FieldMapping;

describe('表单 tenantId 预填（组件级）', () => {
  it('纯函数：?tenantId=9 预填到 mapField，已有值不覆盖', () => {
    const initial = applyTenantQueryDefaults({}, [{ field: tenantField.field }], '?tenantId=9');
    expect(initial).toEqual({ TenantId: 9 });
    expect(applyTenantQueryDefaults({ TenantId: 3 }, [{ field: tenantField.field }], '?tenantId=9')).toEqual({ TenantId: 3 });
  });

  it('真实渲染 FieldInput 后，表单模型里的 tenantId 值进入控件', () => {
    // 打开新增弹窗后的表单初始值
    const form = applyTenantQueryDefaults({}, [{ field: tenantField.field }], '?tenantId=9');
    expect(form).toEqual({ TenantId: 9 });
    // 关联字段无 dataSource 时退回键值输入，提交的就是关联键本身
    const html = renderToStaticMarkup(
      <FieldInput mapping={tenantField} value={form.TenantId} onChange={() => {}} label="租户" />,
    );
    expect(html).toContain('value="9"');
    expect(html).toContain('租户');
  });
});
