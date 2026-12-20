/**
 * 登录凭据与访问令牌自动续期（对齐 Vue 的 refresh_token 流程）。
 *
 * - 密码登录勾选“保存密码”或验证码登录、SSO 回跳带 refresh_token + u 时，
 *   记住刷新会话并在 401 时调用 /Auth/Refresh 换新访问令牌（由共享包协调并发重试）。
 * - 退出、换账号或取消“保存密码”后递增 generation，迟到刷新结果不能复活旧会话。
 * - 刷新令牌保存在 localStorage，仅用于请求体，不放进 URL；访问令牌仍走 Authorization。
 */
import type { TokenRefreshOptions } from '@newlifex/cube';

const REFRESH_KEY = 'refresh_token';
const PREFERENCE_KEY = 'cube.rememberLogin';
const ELIGIBLE_KEY = 'cube.tokenRefreshEligible';
const USER_KEY = 'cube.tokenRefreshUser';

/** 最小 Storage 接口，便于单元测试注入内存实现 */
export type RefreshStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

let generation = 0;

function defaultStorage(): RefreshStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function hashValue(hash: string, key: string): string {
  const match = hash.match(new RegExp(`(?:^|[#&?])${key}=([^&#]*)`));
  return match?.[1] ? decode(match[1]) : '';
}

/** SSO 回跳 URL 片段里的登录凭据 */
export interface LoginHashCredentials {
  /** 访问令牌 */
  token: string;
  /** 刷新令牌（后端未开启续期时为空） */
  refreshToken: string;
  /** 登录用户名，/Auth/Refresh 必填 */
  userName: string;
}

/**
 * 解析 SSO 回跳片段，兼容 `#token=...` 与 `#/home#token=...`。
 *
 * @param hash URL hash（含 #）
 * @returns 提取出的登录凭据，缺失项为空串
 */
export function parseLoginHash(hash: string): LoginHashCredentials {
  const text = hash || '';
  return {
    token: hashValue(text, 'token'),
    refreshToken: hashValue(text, 'refresh_token') || hashValue(text, 'refreshToken'),
    userName: hashValue(text, 'u') || hashValue(text, 'userName'),
  };
}

/** 是否勾选并允许跨会话保留登录偏好 */
export function getRememberLogin(storage: RefreshStorage | null = defaultStorage()): boolean {
  return storage?.getItem(PREFERENCE_KEY) === 'true';
}

/** 保存“记住登录”偏好；取消时立即撤销刷新资格 */
export function setRememberLogin(remember: boolean, storage: RefreshStorage | null = defaultStorage()): void {
  storage?.setItem(PREFERENCE_KEY, String(remember));
  if (!remember) revokeRefreshSession(storage);
}

/** 撤销刷新资格并让已发出的刷新结果失效 */
export function revokeRefreshSession(storage: RefreshStorage | null = defaultStorage()): void {
  generation++;
  storage?.removeItem(ELIGIBLE_KEY);
  storage?.removeItem(USER_KEY);
}

/**
 * 标记本次成功登录可自动续期。
 *
 * @param remember 是否允许跨会话续期
 * @param userName 登录用户名
 * @param storage 存储（默认 localStorage）
 */
export function rememberLoginSession(
  remember: boolean,
  userName?: string,
  storage: RefreshStorage | null = defaultStorage(),
): void {
  setRememberLogin(remember, storage);
  if (!remember) return;
  storage?.setItem(ELIGIBLE_KEY, 'true');
  if (userName) storage?.setItem(USER_KEY, userName);
}

/** 当前会话是否仍有刷新资格（偏好 + 本次登录授权同时满足） */
export function isRefreshSessionEligible(storage: RefreshStorage | null = defaultStorage()): boolean {
  return getRememberLogin(storage) && storage?.getItem(ELIGIBLE_KEY) === 'true';
}

/** 刷新会话代数：每次登录授权或撤销都会变化 */
export function getRefreshGeneration(): number {
  return generation;
}

/** 读取本人登录名（仅用于刷新请求） */
export function getRefreshUserName(storage: RefreshStorage | null = defaultStorage()): string | null {
  return storage?.getItem(USER_KEY) ?? null;
}

/** 读取刷新令牌 */
export function getRefreshToken(storage: RefreshStorage | null = defaultStorage()): string | null {
  return storage?.getItem(REFRESH_KEY) ?? null;
}

/** 保存或移除刷新令牌 */
export function storeRefreshToken(
  refreshToken: string | null | undefined,
  storage: RefreshStorage | null = defaultStorage(),
): void {
  if (refreshToken) storage?.setItem(REFRESH_KEY, refreshToken);
  else storage?.removeItem(REFRESH_KEY);
}

/**
 * 登录成功后的刷新凭据处理。
 *
 * @param data 登录/验证接口返回的数据
 * @param remember 本次是否允许自动续期
 * @param userName 登录用户名
 * @param storage 存储
 */
export function applyRefreshCredentials(
  data: { refreshToken?: unknown; RefreshToken?: unknown; refresh_token?: unknown } | null | undefined,
  remember: boolean,
  userName: string,
  storage: RefreshStorage | null = defaultStorage(),
): void {
  const raw = data?.refreshToken ?? data?.RefreshToken ?? data?.refresh_token;
  const refreshToken = typeof raw === 'string' ? raw : '';
  storeRefreshToken(refreshToken, storage);
  if (remember && refreshToken) rememberLoginSession(true, userName, storage);
  else {
    setRememberLogin(remember, storage);
    revokeRefreshSession(storage);
  }
}

/** 彻底清除刷新会话（退出登录） */
export function clearRefreshSession(storage: RefreshStorage | null = defaultStorage()): void {
  revokeRefreshSession(storage);
  storeRefreshToken(null, storage);
  storage?.setItem(PREFERENCE_KEY, 'false');
}

/** 标准化后的刷新响应 */
export interface RefreshResult {
  /** 新访问令牌 */
  accessToken: string;
  /** 轮换后的新刷新令牌（可缺省） */
  refreshToken?: string;
}

/**
 * 读取 /Auth/Refresh 响应信封，拒绝非 JSON 业务信号或空令牌。
 *
 * @param payload 响应体
 * @returns 标准化令牌；无效返回 null
 */
export function readRefreshEnvelope(payload: unknown): RefreshResult | null {
  if (!payload || typeof payload !== 'object') return null;
  const body = payload as { code?: unknown; data?: unknown };
  if (body.code !== 0) return null;
  const data = (body.data && typeof body.data === 'object' ? body.data : body) as Record<string, unknown>;
  const access = data.accessToken ?? data.access_token ?? data.Token ?? data.token;
  if (typeof access !== 'string' || !access.trim()) return null;
  const next = data.refreshToken ?? data.refresh_token ?? data.RefreshToken;
  return { accessToken: access, ...(typeof next === 'string' && next ? { refreshToken: next } : {}) };
}

/**
 * 将当前 API 基址换算为刷新地址：去掉末尾 `/api`，保留反向代理路径。
 *
 * @param baseUrl API 基址
 * @returns /Auth/Refresh 的完整路径
 */
export function refreshEndpoint(baseUrl = ''): string {
  return `${baseUrl.replace(/\/+$/, '').replace(/\/api$/i, '')}/Auth/Refresh`;
}

/** 令牌续期策略的依赖 */
export interface TokenRefreshPolicyOptions {
  /** 存储（默认 localStorage） */
  storage?: RefreshStorage | null;
  /** 读取当前访问令牌 */
  getAccessToken: () => string | null;
  /** 写回新访问令牌 */
  setAccessToken: (token: string) => void;
  /** API 基址 */
  baseUrl?: string | (() => string);
  /** 当前界面语言 */
  locale?: () => string;
  /** 测试替换 fetch */
  fetchImpl?: typeof fetch;
}

/**
 * 创建共享包 createCubeApi 可消费的 tokenRefresh 策略。
 *
 * 失败时不改本地令牌；只有 generation、访问令牌、刷新令牌均未变化才写回，
 * 避免退出或换账号后迟到响应复活旧会话。
 */
export function createTokenRefreshPolicy(options: TokenRefreshPolicyOptions): TokenRefreshOptions {
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  return {
    isEnabled: () =>
      isRefreshSessionEligible(storage) && !!getRefreshToken(storage) && !!getRefreshUserName(storage),
    getSessionKey: () => getRefreshGeneration(),
    async refresh(): Promise<void> {
      if (!storage) throw new Error('Refresh storage unavailable');
      const refreshToken = getRefreshToken(storage);
      const userName = getRefreshUserName(storage);
      if (!refreshToken || !userName || !isRefreshSessionEligible(storage)) {
        throw new Error('Refresh session unavailable');
      }
      const startedGeneration = getRefreshGeneration();
      const previousToken = options.getAccessToken();
      const base = typeof options.baseUrl === 'function' ? options.baseUrl() : (options.baseUrl ?? '');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const language = options.locale?.();
      if (language) headers['Accept-Language'] = language;
      const response = await (options.fetchImpl ?? fetch)(refreshEndpoint(base), {
        method: 'POST',
        headers,
        body: JSON.stringify({ refreshToken, userName }),
        credentials: 'include',
      });
      if (!response.ok) throw new Error(`Refresh failed: HTTP ${response.status}`);
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error('Invalid refresh response');
      }
      const result = readRefreshEnvelope(payload);
      if (!result) throw new Error('Invalid refresh response');
      if (
        startedGeneration !== getRefreshGeneration() ||
        previousToken !== options.getAccessToken() ||
        refreshToken !== getRefreshToken(storage) ||
        !isRefreshSessionEligible(storage)
      ) {
        throw new Error('Refresh session changed');
      }
      options.setAccessToken(result.accessToken);
      if (result.refreshToken) storeRefreshToken(result.refreshToken, storage);
    },
  };
}
