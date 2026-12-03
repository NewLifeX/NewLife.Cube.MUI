/**
 * 页面 Store Hook（@newlifex/cube/zustand）
 *
 * 按实体路径缓存 store，每个实体路径复用同一实例；菜单权限按 getter 动态读取，
 * 菜单异步加载完成后动作权限自动生效。
 */
import { createPageStore, type ZustandPageState } from '@newlifex/cube/zustand';
import type { StoreApi, UseBoundStore } from 'zustand';
import api from '@/api';
import { useUserStore } from '@/stores/user';

type PageStore = UseBoundStore<StoreApi<ZustandPageState>>;

const storeCache = new Map<string, PageStore>();

/**
 * 获取（或创建）指定实体路径的页面 Store
 *
 * @param type 实体路径前缀，如 `/Admin/User`
 * @returns zustand store hook
 */
export function usePageStore(type: string): PageStore {
  const key = type || '/';
  if (!storeCache.has(key)) {
    storeCache.set(
      key,
      createPageStore(
        api,
        key,
        20,
        () => useUserStore.getState().getMenuPermission(key),
        () => useUserStore.getState().userInfo?.permission,
        () => useUserStore.getState().userInfo?.isSystemAdmin === true,
      ),
    );
  }
  return storeCache.get(key)!;
}

export default usePageStore;
