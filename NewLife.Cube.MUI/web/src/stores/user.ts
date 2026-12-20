/**
 * 用户认证状态（Zustand 适配器）
 *
 * 登录（含 RSA Challenge 加密）、验证码登录、菜单、权限与用户信息全部由共享包 AuthLogic 承载，
 * 皮肤只负责 UI。令牌变更后清理页面元数据缓存，避免串用上一账号的配置。
 */
import { createZustandAuthStore } from '@newlifex/cube/zustand';
import { clearPageMetaCache } from '@newlifex/cube';
import api from '@/api';
import { CUBE_TOKEN_EVENT } from '@/api/tokenEvents';
import { useNotifyStore } from '@/stores/notifications';
import { clearRefreshSession } from '@/utils/tokenRefresh';

// 切换用户/租户时清空元数据缓存（登录/登出都会触发）
if (typeof window !== 'undefined') {
  window.addEventListener(CUBE_TOKEN_EVENT, () => clearPageMetaCache());
}

export const useUserStore = createZustandAuthStore(api);

/**
 * 退出登录并回到登录页（清空令牌、用户与菜单）
 */
export async function logoutAndRedirect(): Promise<void> {
  try {
    await useUserStore.getState().logout();
  } finally {
    api.tokenManager.clearToken();
    clearRefreshSession();
    useNotifyStore.getState().reset();
    if (typeof window !== 'undefined') window.location.href = '/login';
  }
}
