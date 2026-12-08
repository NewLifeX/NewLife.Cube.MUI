/**
 * 租户切换锁
 *
 * 顶栏切换器与“我的租户”页共用：切换进行中禁用所有切换入口，并在 API 层拒绝重复调用。
 * 成功后保持锁定直到整页刷新，避免刷新前再次触发切换。
 */
import { create } from 'zustand';

interface TenantSwitchState {
  /** 正在切换的目标租户编号；null 表示空闲（0 是合法目标：管理后台） */
  target: number | null;
  /** 尝试加锁，已被占用返回 false */
  begin: (tenantId: number) => boolean;
  /** 释放锁（仅失败时调用） */
  end: () => void;
}

export const useTenantSwitchStore = create<TenantSwitchState>((set, get) => ({
  target: null,
  begin: (tenantId) => {
    if (get().target !== null) return false;
    set({ target: tenantId });
    return true;
  },
  end: () => set({ target: null }),
}));
