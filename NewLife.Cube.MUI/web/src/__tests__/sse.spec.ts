// SSE 解析单测：事件名、多行 data 与 JSON 负载
import { describe, expect, it } from 'vitest';
import { parseSseChunk, parseSseJson } from '@/utils/sse';

describe('SSE 解析', () => {
  it('解析命名事件与多行 data', () => {
    expect(parseSseChunk('event: count\ndata: {"count":3}')).toEqual({ event: 'count', data: '{"count":3}' });
    expect(parseSseChunk('data: line1\ndata: line2')).toEqual({ event: 'message', data: 'line1\nline2' });
  });

  it('忽略注释与空块', () => {
    expect(parseSseChunk(': ping')).toBeNull();
    expect(parseSseChunk('event: ping')).toBeNull();
  });

  it('解析 JSON 数据并容错', () => {
    expect(parseSseJson({ event: 'message', data: '{"type":"text","content":"hi"}' })).toEqual({
      type: 'text',
      content: 'hi',
    });
    expect(parseSseJson({ event: 'message', data: 'not-json' })).toBeNull();
  });
});
