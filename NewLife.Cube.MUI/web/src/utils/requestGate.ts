/**
 * 异步请求序号闸门
 *
 * 输入变化时立即作废旧请求，只有最新请求可以提交结果，避免慢响应覆盖当前关键词。
 */
export interface RequestGate {
  /** 开始一次新请求并返回序号 */
  next(): number;
  /** 作废当前所有未完成请求 */
  invalidate(): void;
  /** 指定序号的请求是否仍为最新 */
  isCurrent(token: number): boolean;
}

/**
 * 创建请求序号闸门
 *
 * @returns 线程内（单实例）使用的请求闸门
 */
export function createRequestGate(): RequestGate {
  let sequence = 0;
  return {
    next: () => ++sequence,
    invalidate: () => {
      sequence += 1;
    },
    isCurrent: (token) => token === sequence,
  };
}
