/**
 * 通知实时流（F-03）
 *
 * 先用一次性票据连 SSE（访问令牌不进入 URL），断线指数退避重连；重连失败超过阈值后
 * 降级为 30 秒轮询 `/Notify/Count` + `/Notify/Incremental`。低版本浏览器无 EventSource 时直接轮询。
 */
import { useEffect, useRef } from 'react';
import notifyApi, { type NotifyItem } from '@/api/notify';
import { nextReconnectDelay } from '@/utils/notify';

/** 流状态 */
export type NotifyStreamState = 'connecting' | 'open' | 'polling' | 'closed';

/** 服务端地址：跨域部署时拼 origin 并剥离 /api */
function serviceUrl(path: string): string {
  const base = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
  if (/^https?:\/\//i.test(base)) return `${base.replace(/\/+$/, '').replace(/\/api$/i, '')}${path}`;
  return path;
}

export interface NotifyStreamOptions {
  enabled: boolean;
  onItem: (item: NotifyItem) => void;
  onCount: (count: number) => void;
  onState?: (state: NotifyStreamState) => void;
}

/** 订阅通知实时流 */
export default function useNotifyStream({ enabled, onItem, onCount, onState }: NotifyStreamOptions) {
  const lastIdRef = useRef(0);
  const callbacks = useRef({ onItem, onCount, onState });
  callbacks.current = { onItem, onCount, onState };

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let attempts = 0;

    const setState = (state: NotifyStreamState) => callbacks.current.onState?.(state);

    const poll = async () => {
      try {
        const count = await notifyApi.count();
        if (disposed) return;
        callbacks.current.onCount(count);
        const list = await notifyApi.incremental(lastIdRef.current, 20);
        if (disposed) return;
        for (const item of list) {
          if (item.id > lastIdRef.current) {
            lastIdRef.current = item.id;
            callbacks.current.onItem(item);
          }
        }
      } catch {
        /* 轮询失败保持静默，等待下一轮 */
      }
    };

    const startPolling = () => {
      if (pollTimer) return;
      setState('polling');
      void poll();
      pollTimer = setInterval(() => void poll(), 30_000);
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      if (attempts >= 5 || typeof EventSource === 'undefined') {
        startPolling();
        return;
      }
      const delay = nextReconnectDelay(attempts);
      attempts += 1;
      reconnectTimer = setTimeout(() => void connect(), delay);
    };

    const connect = async () => {
      if (disposed) return;
      setState('connecting');
      try {
        const { ticket } = await notifyApi.streamTicket();
        if (disposed) return;
        if (!ticket) throw new Error('no ticket');
        const query = new URLSearchParams({ ticket, lastId: String(lastIdRef.current) });
        source = new EventSource(serviceUrl(`/Notify/Stream?${query.toString()}`));
        source.addEventListener('open', () => {
          attempts = 0;
          if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
          }
          setState('open');
        });
        source.addEventListener('notification', (event) => {
          try {
            const raw = JSON.parse((event as MessageEvent).data) as Record<string, unknown>;
            const id = Number(raw.id ?? 0);
            if (id > lastIdRef.current) {
              lastIdRef.current = id;
              callbacks.current.onItem({
                id,
                bizId: String(raw.bizId ?? ''),
                title: String(raw.title ?? ''),
                content: String(raw.content ?? ''),
                category: String(raw.category ?? ''),
                level: String(raw.level ?? ''),
                link: String(raw.link ?? ''),
                read: raw.read === true,
                createTime: String(raw.createTime ?? ''),
              });
            }
          } catch {
            /* 忽略无法解析的单条消息 */
          }
        });
        source.addEventListener('count', (event) => {
          try {
            const raw = JSON.parse((event as MessageEvent).data) as { count?: number };
            callbacks.current.onCount(Number(raw.count ?? 0) || 0);
          } catch {
            /* 忽略 */
          }
        });
        source.onerror = () => {
          source?.close();
          source = null;
          if (!disposed) scheduleReconnect();
        };
      } catch {
        scheduleReconnect();
      }
    };

    void connect();
    void poll();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
      source?.close();
      setState('closed');
    };
  }, [enabled]);
}
