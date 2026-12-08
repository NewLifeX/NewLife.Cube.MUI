/**
 * 权限树批量操作（SPA-49r）
 *
 * 角色权限弹窗提供「全部权限」「只读权限」「清空权限」三个批量操作。
 * 受限模式（租户管理员，`PermissionTree.restricted=true`）下只能改动自己拥有的权限位：
 * 后端权限树已按当前用户过滤可用位，因此批量操作只需在本地下发的位集合内生效，
 * 未下发的位保持原值不变，避免把系统管理员授予的其它权限一并覆盖。
 */

/** 权限位含义：查看属于内建只读位 */
export const PERMISSION_READ_FLAGS: readonly number[] = [0x01];

/** 批量操作类型 */
export type PermissionBulkKind = 'all' | 'read' | 'none';

/**
 * 是否为只读权限位
 *
 * @param flag 权限位
 * @returns 查看位返回 true
 */
export function isReadFlag(flag: number): boolean {
  return PERMISSION_READ_FLAGS.includes(flag);
}

/**
 * 计算单个菜单在批量操作后的权限位
 *
 * @param available 该菜单在后端下发的可用权限位
 * @param kind 批量操作类型
 * @param current 当前权限位（受限模式下未下发的位会原样保留）
 * @param restricted 是否受限模式
 * @returns 操作后的权限位
 */
export function bulkPermissionValue(
  available: readonly number[],
  kind: PermissionBulkKind,
  current = 0,
  restricted = false,
): number {
  if (!available.length) return current;
  // 主键位（0x01 查看）内置存在，即使当前菜单未下发也能纳入「全部权限」与「只读权限」
  const flags = available.includes(0x01) ? available : [0x01, ...available];
  let value = 0;
  if (kind === 'all') {
    value = flags.reduce((sum, flag) => sum | flag, 0);
  } else if (kind === 'read') {
    value = flags.filter(isReadFlag).reduce((sum, flag) => sum | flag, 0);
  }
  // 清空权限同样只能清掉自己拥有的位
  if (!restricted) return value;
  const ownable = flags.reduce((sum, flag) => sum | flag, 0);
  // 未下发的位（不在 available 内）保留原值
  return (current & ~ownable) | (value & ownable);
}

/**
 * 批量操作是否会改动到受限模式不可见的权限位
 *
 * 用于给出「受限」说明：当当前权限位包含未下发的位时，清空/只读不会抹掉它们。
 *
 * @param node 菜单节点（含全部位的掩码与可用位）
 * @param restricted 是否受限模式
 * @returns 存在不可改动的权限位时返回 true
 */
export function hasHiddenPermissions(node: { granted: number; available: readonly number[] }, restricted: boolean): boolean {
  if (!restricted) return false;
  const visible = node.available.reduce((sum, flag) => sum | flag, 0);
  return (node.granted & ~visible) !== 0;
}
