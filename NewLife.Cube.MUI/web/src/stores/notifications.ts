/**
 * 通知铃铛状态：未读数、最近消息与实时连接状态
 *
 * 消息中心（/notify）与管理页面共用；SSE 由 Layout 统一订阅，页面只消费状态。
 */
import { create } from 'zustand';
import notifyApi, { type NotifyItem } from '@/api/notify';

interface NotifyState {
  count: number;
  recent: NotifyItem[];
  loading: boolean;
  streamState: 'connecting' | 'open' | 'polling' | 'closed';
  setCount: (count: number) => void;
  setStreamState: (state: NotifyState['streamState']) => void;
  receive: (item: NotifyItem) => void;
  refresh: () => Promise<void>;
  refreshRecent: (size?: number) => Promise<void>;
  markRead: (item: NotifyItem) => Promise<void>;
  markAllRead: () => Promise<number>;
  reset: () => void;
}

export const useNotifyStore = create<NotifyState>((set) => ({
  count: 0,
  recent: [],
  loading: false,
  streamState: 'closed',
  setCount: (count) => set({ count: Math.max(0, Number(count) || 0) }),
  setStreamState: (streamState) => set({ streamState }),
  receive: (item) =>
    set((state) => {
      const exists = state.recent.some((x) => x.id === item.id);
      const recent = exists ? state.recent : [item, ...state.recent].slice(0, 10);
      return { recent, count: item.read ? state.count : state.count + 1 };
    }),
  refresh: async () => {
    set({ loading: true });
    try {
      const count = await notifyApi.count();
      set({ count });
    } catch {
      /* 未登录/接口不可用时保持原值 */
    } finally {
      set({ loading: false });
    }
  },
  refreshRecent: async (size = 10) => {
    set({ loading: true });
    try {
      const [count, recent] = await Promise.all([notifyApi.count(), notifyApi.recent(size)]);
      set({ count, recent });
    } catch {
      /* 静默 */
    } finally {
      set({ loading: false });
    }
  },
  markRead: async (item) => {
    await notifyApi.read(item.id, item.bizId);
    set((state) => ({
      count: Math.max(0, state.count - (item.read ? 0 : 1)),
      recent: state.recent.map((x) => (x.id === item.id ? { ...x, read: true } : x)),
    }));
  },
  markAllRead: async () => {
    const affected = await notifyApi.readAll();
    set((state) => ({
      count: 0,
      recent: state.recent.map((item) => ({ ...item, read: true })),
    }));
    return affected;
  },
  reset: () => set({ count: 0, recent: [], loading: false, streamState: 'closed' }),
}));
