/**
 * 通知域 API（F-01 ~ F-04）
 *
 * 后端 `NotifyController` 路由均为 `[controller]/[action]`，不带 /api 前缀：
 * `/Notify/Count`、`Recent`、`List`、`Read`、`ReadAll`、`Handle`、`Delete`、`Incremental`、
 * `StreamTicket`、`Stream`、`Preferences`、`SavePreferences`、`RegisterDevice`、`UnregisterDevice`。
 */
import type { ApiResponse } from '@newlifex/cube';
import { t } from '@/i18n';
import api from '@/api';

/** 站内信条目（后端 ToItem 形状） */
export interface NotifyItem {
  id: number;
  bizId?: string;
  shared?: boolean;
  title?: string;
  content?: string;
  category?: string;
  level?: string;
  link?: string;
  read?: boolean;
  readTime?: string;
  readChannel?: string;
  handled?: boolean;
  handledBy?: string;
  handledTime?: string;
  createTime?: string;
}

/** 通知列表查询 */
export interface NotifyQuery {
  category?: string;
  read?: boolean;
  start?: string;
  end?: string;
  key?: string;
  pageIndex?: number;
  pageSize?: number;
}

/** 通知偏好 */
export interface NotifyPreference {
  category: string;
  channels: string[];
}

/** 分页结果 */
export interface NotifyPage {
  pageIndex: number;
  pageSize: number;
  totalCount: number;
  items: NotifyItem[];
}

/** 大小写不敏感读取对象属性 */
export function readAny(source: Record<string, unknown> | null | undefined, ...names: string[]): unknown {
  if (!source) return undefined;
  const map = new Map(Object.keys(source).map((key) => [key.toLowerCase(), key]));
  for (const name of names) {
    const key = map.get(name.toLowerCase());
    if (key !== undefined) return source[key];
  }
  return undefined;
}

/** 归一化站内信条目 */
export function normalizeNotifyItem(raw: Record<string, unknown>): NotifyItem {
  const read = readAny(raw, 'read');
  const handled = readAny(raw, 'handled');
  return {
    id: Number(readAny(raw, 'id') ?? 0),
    bizId: String(readAny(raw, 'bizId') ?? ''),
    shared: readAny(raw, 'shared') === true,
    title: String(readAny(raw, 'title') ?? ''),
    content: String(readAny(raw, 'content') ?? ''),
    category: String(readAny(raw, 'category') ?? ''),
    level: String(readAny(raw, 'level') ?? ''),
    link: String(readAny(raw, 'link') ?? ''),
    read: read === true || read === 'true' || read === 1,
    readTime: String(readAny(raw, 'readTime') ?? ''),
    readChannel: String(readAny(raw, 'readChannel') ?? ''),
    handled: handled === true || handled === 'true' || handled === 1,
    handledBy: String(readAny(raw, 'handledBy') ?? ''),
    handledTime: String(readAny(raw, 'handledTime') ?? ''),
    createTime: String(readAny(raw, 'createTime') ?? ''),
  };
}

/** 解包统一响应；业务错误抛出可读异常 */
function unwrap<T>(response: { data?: ApiResponse<T> }): T {
  const envelope = response?.data;
  if (!envelope) throw new Error(t('响应为空'));
  if (envelope.code && envelope.code !== 0) throw new Error(envelope.message || t('请求失败'));
  return envelope.data as T;
}

/** 通知 API */
export const notifyApi = {
  /** 未读数 */
  count: async (): Promise<number> => {
    const data = unwrap<{ count?: number }>(await api.client.get('/Notify/Count'));
    return Number(readAny(data as unknown as Record<string, unknown>, 'count') ?? 0) || 0;
  },

  /** 最近未读（铃铛） */
  recent: async (size = 10): Promise<NotifyItem[]> => {
    const data = unwrap<Record<string, unknown>[]>(await api.client.get('/Notify/Recent', { params: { size } }));
    return (data ?? []).map(normalizeNotifyItem);
  },

  /** 分页列表 */
  list: async (query: NotifyQuery = {}): Promise<NotifyPage> => {
    const data = unwrap<Record<string, unknown>>(await api.client.get('/Notify/List', { params: query }));
    const raw = (data ?? {}) as Record<string, unknown>;
    const items = (readAny(raw, 'items') as Record<string, unknown>[]) ?? [];
    return {
      pageIndex: Number(readAny(raw, 'pageIndex') ?? query.pageIndex ?? 1) || 1,
      pageSize: Number(readAny(raw, 'pageSize') ?? query.pageSize ?? 20) || 20,
      totalCount: Number(readAny(raw, 'totalCount') ?? items.length) || 0,
      items: items.map(normalizeNotifyItem),
    };
  },

  /** 标记已读 */
  read: async (id: number, bizId?: string) => {
    unwrap(await api.client.post('/Notify/Read', { id, bizId: bizId || undefined, channel: 'InApp' }));
  },

  /** 全部已读 */
  readAll: async (): Promise<number> => {
    const data = unwrap<{ count?: number }>(await api.client.post('/Notify/ReadAll'));
    return Number(readAny(data as unknown as Record<string, unknown>, 'count') ?? 0) || 0;
  },

  /** 处理（团队共享消息） */
  handle: async (bizId: string, result = 'Handled') => {
    if (!bizId) throw new Error(t('缺少业务消息编号'));
    unwrap(await api.client.post('/Notify/Handle', { bizId, result }));
  },

  /** 删除 */
  remove: async (id: number) => {
    unwrap(await api.client.post('/Notify/Delete', { id }));
  },

  /** 增量拉取（SSE 断线兜底） */
  incremental: async (lastId = 0, size = 20): Promise<NotifyItem[]> => {
    const data = unwrap<Record<string, unknown>[]>(
      await api.client.get('/Notify/Incremental', { params: { lastId, size } }),
    );
    return (data ?? []).map(normalizeNotifyItem);
  },

  /** 一次性 SSE 票据 */
  streamTicket: async (): Promise<{ ticket: string; expiresIn: number }> => {
    const data = unwrap<{ ticket?: string; expiresIn?: number }>(await api.client.post('/Notify/StreamTicket'));
    const raw = (data ?? {}) as Record<string, unknown>;
    return {
      ticket: String(readAny(raw, 'ticket') ?? ''),
      expiresIn: Number(readAny(raw, 'expiresIn') ?? 60) || 60,
    };
  },

  /** 分类偏好 */
  preferences: async (): Promise<NotifyPreference[]> => {
    const data = unwrap<Record<string, unknown>[]>(await api.client.get('/Notify/Preferences'));
    return (data ?? []).map((item) => ({
      category: String(readAny(item, 'category') ?? ''),
      channels: String(readAny(item, 'channels') ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    }));
  },

  /** 保存分类偏好 */
  savePreferences: async (category: string, channels: string[]) => {
    unwrap(await api.client.post('/Notify/SavePreferences', { category, channels: channels.join(',') }));
  },

  /** 注册移动端推送设备 */
  registerDevice: async (token: string, platform: string) => {
    unwrap(await api.client.post('/Notify/RegisterDevice', { token, platform }));
  },

  /** 注销移动端推送设备 */
  unregisterDevice: async (token: string) => {
    unwrap(await api.client.post('/Notify/UnregisterDevice', { token }));
  },
};

export default notifyApi;
