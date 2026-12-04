import { createCubeApi, type CubeApi, type TokenStorage } from '@newlifex/cube';
import { getCurrentLanguage, t } from '@/i18n';
import { CUBE_TOKEN_EVENT } from '@/api/tokenEvents';
import { notify } from '@/stores/notice';

/** 从 Cookie 读取指定键（localStorage 丢失时回退） */
function readCookie(key: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${key}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * 双通道 Token 存储：localStorage 优先 + Cookie 兜底
 *
 * 「保存密码」登录后令牌同时写入持久 Cookie（后端有效期 365 天），
 * 浏览器清理 localStorage 后仍可从 Cookie 恢复登录态。
 */
let lastValidToken: string | null = null;

const tokenStorage: TokenStorage = {
  getToken: () => {
    const token = localStorage.getItem('token') ?? readCookie('token');
    if (token) lastValidToken = token;
    return token;
  },
  setToken: (token, expireIn) => {
    lastValidToken = token;
    localStorage.setItem('token', token);
    const exp = expireIn && expireIn > 0 ? `; max-age=${expireIn}` : '';
    document.cookie = `token=${encodeURIComponent(token)}; path=/; SameSite=Lax${exp}`;
    window.dispatchEvent(new Event(CUBE_TOKEN_EVENT));
  },
  clearToken: () => {
    localStorage.removeItem('token');
    document.cookie = 'token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    window.dispatchEvent(new Event(CUBE_TOKEN_EVENT));
  },
};

/**
 * 全局 API 客户端
 *
 * - 实体接口自动补 /api 前缀，服务接口（/Auth /Cube /Sso）同源直连；
 * - 请求统一携带 Accept-Language，后端按此返回本地化菜单/元数据与消息；
 * - 401 统一跳转登录页并带上回跳地址；/Cube/* 的瞬时 401 不打断会话。
 */
export const api: CubeApi = createCubeApi({
  baseURL: import.meta.env.DEV ? '' : (import.meta.env.VITE_API_URL ?? ''),
  tokenStorage,
  tokenHeaderPrefix: 'Bearer ',
  metaCacheScope: () => getCurrentLanguage(),
  additionalRequestHeaders: () => ({ 'Accept-Language': getCurrentLanguage() }),
  onUnauthorized(url) {
    // 菜单/站点等辅助接口的瞬时 401 不应把用户踢下线；恢复最近有效令牌，真正的会话失效由实体接口兜住
    if (url && url.startsWith('/Cube/') && lastValidToken) {
      tokenStorage.setToken(lastValidToken);
      return;
    }
    if (typeof window === 'undefined') return;
    const { pathname, search } = window.location;
    if (pathname === '/login') return;
    window.location.href = `/login?redirect=${encodeURIComponent(pathname + search)}`;
  },
  onBusinessError(code, message) {
    // 后端业务码 403/429 走 HTTP 200 + code，需要在这里转成用户可见反馈
    if (code === 403) notify.error(message || t('没有访问权限'));
    else if (code === 429) notify.warning(message || t('请求过于频繁'));
  },
  onResponseError(info) {
    if (info.status === 403) notify.error(info.message || t('没有访问权限'));
    else if (info.status === 429) notify.warning(info.message || t('请求过于频繁'));
    else if (info.status === 503) notify.error(info.message || t('服务暂不可用'));
    else if (info.isNetwork) notify.error(t('网络已断开'));
  },
});

export default api;
