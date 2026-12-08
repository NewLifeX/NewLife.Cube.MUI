import { describe, expect, it } from 'vitest';
import { bulkPermissionValue, hasHiddenPermissions, isReadFlag } from '@/utils/permissionBulk';

describe('权限批量操作', () => {
  it('全部/只读/清空三档结果', () => {
    const available = [1, 2, 4, 8];
    expect(bulkPermissionValue(available, 'all')).toBe(15);
    expect(bulkPermissionValue(available, 'read')).toBe(1);
    expect(bulkPermissionValue(available, 'none')).toBe(0);
  });

  it('受限模式只能改动已下发的权限位，其它位保留', () => {
    // PermissionFlags 实际取值：查看 1 / 新增 2 / 编辑 4 / 删除 8 / 导出 16
    // 受限管理员看不到导出位 16，清空后它必须原样保留
    const visible = [1, 2, 4, 8];
    expect(bulkPermissionValue(visible, 'none', 15 | 16, true)).toBe(16);
    expect(bulkPermissionValue(visible, 'all', 16, true)).toBe(16 | 15);
    expect(bulkPermissionValue(visible, 'read', 16 | 4, true)).toBe(16 | 1);
  });

  it('无可用权限位时保持原值', () => {
    expect(bulkPermissionValue([], 'none', 7)).toBe(7);
  });

  it('菜单未下发查看位时「全部/只读」仍包含查看位', () => {
    expect(bulkPermissionValue([4, 8], 'all')).toBe(1 | 4 | 8);
    expect(bulkPermissionValue([4, 8], 'read')).toBe(1);
  });

  it('识别只读位并检测隐藏权限', () => {
    expect(isReadFlag(1)).toBe(true);
    expect(isReadFlag(4)).toBe(false);
    expect(hasHiddenPermissions({ granted: 16 | 1, available: [1, 2] }, true)).toBe(true);
    expect(hasHiddenPermissions({ granted: 1, available: [1, 2] }, true)).toBe(false);
    expect(hasHiddenPermissions({ granted: 16, available: [1] }, false)).toBe(false);
  });
});
