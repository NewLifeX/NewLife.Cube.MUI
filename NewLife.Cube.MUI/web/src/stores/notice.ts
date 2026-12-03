/**
 * 全局轻提示队列
 *
 * 页面不直接依赖 MUI Snackbar，统一调用 notify；由 Layout 中的 ToastHost 渲染。
 */
import { create } from 'zustand';

export type NoticeSeverity = 'success' | 'info' | 'warning' | 'error';

export interface NoticeItem {
  id: number;
  message: string;
  severity: NoticeSeverity;
}

interface NoticeState {
  items: NoticeItem[];
  push: (message: string, severity: NoticeSeverity) => void;
  remove: (id: number) => void;
}

let seq = 0;

export const useNoticeStore = create<NoticeState>((set) => ({
  items: [],
  push: (message, severity) => {
    const item: NoticeItem = { id: ++seq, message, severity };
    set((state) => ({ items: [...state.items, item].slice(-3) }));
  },
  remove: (id) => set((state) => ({ items: state.items.filter((x) => x.id !== id) })),
}));

/** 轻提示快捷方法 */
export const notify = {
  success: (message: string) => useNoticeStore.getState().push(message, 'success'),
  info: (message: string) => useNoticeStore.getState().push(message, 'info'),
  warning: (message: string) => useNoticeStore.getState().push(message, 'warning'),
  error: (message: string) => useNoticeStore.getState().push(message, 'error'),
};
