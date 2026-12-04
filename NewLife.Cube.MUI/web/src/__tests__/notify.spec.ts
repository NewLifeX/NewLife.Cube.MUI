// 通知域纯函数单测：查询参数、未读徽标、退避与摘要
import { describe, expect, it } from 'vitest';
import {
  buildNotifyQuery,
  categoryLabel,
  channelLabel,
  isNewer,
  nextReconnectDelay,
  summarize,
  unreadBadge,
} from '@/utils/notify';

describe('通知域纯函数', () => {
  it('未读徽标超过 99 显示 99+', () => {
    expect(unreadBadge(0)).toBe('');
    expect(unreadBadge(5)).toBe('5');
    expect(unreadBadge(120)).toBe('99+');
  });

  it('构造列表查询：空值不传，时间只取日期', () => {
    expect(buildNotifyQuery({})).toEqual({ pageIndex: 1, pageSize: 20 });
    expect(
      buildNotifyQuery({
        category: 'System',
        read: false,
        start: '2026-01-02T03:04:05',
        end: '2026-02-03',
        key: '  hello  ',
        pageIndex: 2,
        pageSize: 50,
      }),
    ).toEqual({
      category: 'System',
      read: false,
      start: '2026-01-02',
      end: '2026-02-03',
      key: 'hello',
      pageIndex: 2,
      pageSize: 50,
    });
  });

  it('重连退避指数增长且封顶', () => {
    expect(nextReconnectDelay(0)).toBe(1000);
    expect(nextReconnectDelay(1)).toBe(2000);
    expect(nextReconnectDelay(4)).toBe(16000);
    expect(nextReconnectDelay(10)).toBe(30000);
  });

  it('分类与渠道标签', () => {
    expect(categoryLabel('system')).toBe('系统');
    expect(categoryLabel('Custom')).toBe('Custom');
    expect(channelLabel('InApp')).toBe('站内信');
    expect(channelLabel('Mail')).toBe('邮箱');
    expect(channelLabel('X')).toBe('X');
  });

  it('摘要去掉 HTML 并截断', () => {
    expect(summarize('<b>hello</b>   world')).toBe('hello world');
    expect(summarize('abcdef', 3)).toBe('abc…');
  });

  it('消息编号比较用于 SSE 去重', () => {
    expect(isNewer(3, 2)).toBe(true);
    expect(isNewer(2, 2)).toBe(false);
  });
});
