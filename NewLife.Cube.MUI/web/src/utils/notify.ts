/**
 * 通知域纯函数：查询参数、分类、未读徽标、重连退避
 */

/** 通知分类（与后端 Preferences 默认分类一致） */
export const NOTIFY_CATEGORIES = ['System', 'Business', 'Security', 'Task', 'Marketing'] as const;

/** 渠道（后端 NotificationChannels） */
export const NOTIFY_CHANNELS = ['InApp', 'Mail', 'Sms', 'AppPush'] as const;

/** 中文分类名（用于界面显示，交给词表） */
export function categoryLabel(category?: string): string {
  switch ((category ?? '').toLowerCase()) {
    case 'system':
      return '系统';
    case 'business':
      return '业务';
    case 'security':
      return '安全';
    case 'task':
      return '任务';
    case 'marketing':
      return '营销';
    default:
      return category || '系统';
  }
}

/** 渠道中文名 */
export function channelLabel(channel: string): string {
  switch (channel) {
    case 'InApp':
      return '站内信';
    case 'Mail':
      return '邮箱';
    case 'Sms':
      return '短信';
    case 'AppPush':
      return '推送';
    default:
      return channel;
  }
}

/** 未读徽标文本（>99 显示 99+） */
export function unreadBadge(count: number, max = 99): string {
  const value = Number(count);
  if (!Number.isFinite(value) || value <= 0) return '';
  return value > max ? `${max}+` : String(Math.floor(value));
}

/**
 * 构造 `/Notify/List` 查询参数
 *
 * 空值不传，已读状态用布尔值（undefined 表示全部），时间只传日期部分。
 */
export function buildNotifyQuery(input: {
  category?: string;
  read?: boolean;
  start?: string;
  end?: string;
  key?: string;
  pageIndex?: number;
  pageSize?: number;
}): Record<string, unknown> {
  const query: Record<string, unknown> = {};
  if (input.category) query.category = input.category;
  if (input.read === true || input.read === false) query.read = input.read;
  if (input.start) query.start = input.start.split('T')[0];
  if (input.end) query.end = input.end.split('T')[0];
  if (input.key?.trim()) query.key = input.key.trim();
  query.pageIndex = input.pageIndex && input.pageIndex > 0 ? input.pageIndex : 1;
  query.pageSize = input.pageSize && input.pageSize > 0 ? input.pageSize : 20;
  return query;
}

/** 重连退避：1s、2s、4s、8s、16s，封顶 30s */
export function nextReconnectDelay(attempt: number): number {
  const value = Math.max(0, Math.floor(attempt));
  return Math.min(1000 * 2 ** value, 30_000);
}

/** 判断两批消息是否同一编号（SSE 去重） */
export function isNewer(id: number, lastId: number): boolean {
  return Number(id) > Number(lastId);
}

/** 消息摘要：去掉 HTML 标签并截断 */
export function summarize(text?: string, length = 60): string {
  if (!text) return '';
  const plain = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return plain.length > length ? `${plain.slice(0, length)}…` : plain;
}
