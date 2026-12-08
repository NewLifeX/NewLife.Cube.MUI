import type { Route } from '@playwright/test';

/** mock 专用基址的 origin（配置已保证它是纯 origin） */
export const MOCK_ORIGIN = new URL(process.env.E2E_MOCK_BASE_URL || 'http://127.0.0.1').origin;

/** 本次用例中被拦截的越界请求（origin 不等于基址） */
export const foreignRequests: string[] = [];

/**
 * 越界请求护栏：origin 不等于基址的请求一律 abort 并记录；同源请求返回 null 由调用方继续处理。
 * 用例结束时应断言 foreignRequests 为空。
 */
export function abortForeignOrigin(route: Route): Promise<void> | null {
  const url = route.request().url();
  if (new URL(url).origin === MOCK_ORIGIN) return null;
  foreignRequests.push(url);
  return route.abort('blockedbyclient');
}
