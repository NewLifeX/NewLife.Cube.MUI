/**
 * SSE 响应读取（fetch + ReadableStream）
 *
 * 用于需要自定义 Authorization 头的服务端事件流（EventSource 不支持请求头）：
 * 逐块解码、按空行切分事件、解析 `data:` 负载。
 */
import { t } from '@/i18n';

/** 一条 SSE 事件 */
export interface SseEvent {
  event: string;
  data: string;
}

/**
 * 逐条读取 SSE 事件
 *
 * @param response fetch 响应（需 body 可读）
 * @param onEvent 事件回调；返回 false 可提前终止
 */
export async function readSseStream(
  response: Response,
  onEvent: (event: SseEvent) => boolean | void,
): Promise<void> {
  if (!response.body) throw new Error(t('响应不支持流式读取'));
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index = buffer.indexOf('\n\n');
      while (index >= 0) {
        const chunk = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const event = parseSseChunk(chunk);
        if (event && onEvent(event) === false) return;
        index = buffer.indexOf('\n\n');
      }
    }
    if (buffer.trim()) {
      const event = parseSseChunk(buffer);
      if (event) onEvent(event);
    }
  } finally {
    reader.releaseLock();
  }
}

/** 解析单个 SSE 事件块 */
export function parseSseChunk(chunk: string): SseEvent | null {
  let event = 'message';
  const data: string[] = [];
  for (const raw of chunk.split(/\r?\n/)) {
    if (!raw || raw.startsWith(':')) continue;
    if (raw.startsWith('event:')) event = raw.slice(6).trim();
    else if (raw.startsWith('data:')) data.push(raw.slice(5).trimStart());
  }
  if (!data.length) return null;
  return { event, data: data.join('\n') };
}

/** 解析 JSON 数据；失败返回 null */
export function parseSseJson<T = Record<string, unknown>>(event: SseEvent): T | null {
  try {
    return JSON.parse(event.data) as T;
  } catch {
    return null;
  }
}
