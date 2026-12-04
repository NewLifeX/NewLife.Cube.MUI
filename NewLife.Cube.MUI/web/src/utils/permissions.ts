/**
 * 角色权限串工具（H-02）
 *
 * 后端保存格式：`资源Id#权限位`，逗号分隔，如 `1#3,2#8`。
 */

/** 序列化权限映射为后端格式 */
export function buildPermissionString(granted: Record<number, number>): string {
  return Object.entries(granted)
    .filter(([, flags]) => Number(flags) > 0)
    .map(([id, flags]) => `${id}#${flags}`)
    .join(',');
}

/** 解析权限串为映射 */
export function parsePermissionString(permission?: string | null): Record<number, number> {
  const map: Record<number, number> = {};
  if (!permission) return map;
  for (const item of permission.split(',')) {
    const [id, flags] = item.split('#');
    const key = Number(id);
    if (Number.isFinite(key) && key > 0) map[key] = Number(flags) || 0;
  }
  return map;
}
