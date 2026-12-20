import { describe, expect, it, vi } from 'vitest';
import {
  applyRefreshCredentials,
  clearRefreshSession,
  createTokenRefreshPolicy,
  getRefreshGeneration,
  getRefreshToken,
  getRememberLogin,
  isRefreshSessionEligible,
  parseLoginHash,
  readRefreshEnvelope,
  refreshEndpoint,
  rememberLoginSession,
  setRememberLogin,
  storeRefreshToken,
  type RefreshStorage,
} from '@/utils/tokenRefresh';

class MemoryStorage implements RefreshStorage {
  data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('SSO 回跳与刷新凭据', () => {
  it('解析 #token=...&refresh_token=...&u=... 与带路由前缀的片段', () => {
    expect(parseLoginHash('#token=a%2Bb&refresh_token=r1&u=admin')).toEqual({
      token: 'a+b',
      refreshToken: 'r1',
      userName: 'admin',
    });
    expect(parseLoginHash('#/home#token=access&refresh_token=refresh&u=alice')).toEqual({
      token: 'access',
      refreshToken: 'refresh',
      userName: 'alice',
    });
    expect(parseLoginHash('#/home?token=x')).toMatchObject({ token: 'x' });
  });

  it('记住登录只授予本次成功登录的刷新资格，取消即撤销', () => {
    const storage = new MemoryStorage();
    rememberLoginSession(true, 'alice', storage);
    storeRefreshToken('refresh-1', storage);
    expect(getRememberLogin(storage)).toBe(true);
    expect(isRefreshSessionEligible(storage)).toBe(true);

    setRememberLogin(false, storage);
    expect(isRefreshSessionEligible(storage)).toBe(false);
    expect(getRememberLogin(storage)).toBe(false);
  });

  it('登录响应保存 refreshToken；未记住或无 refreshToken 时不具备续期资格', () => {
    const storage = new MemoryStorage();
    applyRefreshCredentials({ refreshToken: 'r1' }, true, 'admin', storage);
    expect(getRefreshToken(storage)).toBe('r1');
    expect(isRefreshSessionEligible(storage)).toBe(true);

    applyRefreshCredentials({ refreshToken: 'r2' }, false, 'admin', storage);
    expect(getRefreshToken(storage)).toBe('r2');
    expect(isRefreshSessionEligible(storage)).toBe(false);

    applyRefreshCredentials({ refreshToken: '' }, true, 'admin', storage);
    expect(getRefreshToken(storage)).toBeNull();
    expect(isRefreshSessionEligible(storage)).toBe(false);
  });

  it('退出彻底清除刷新会话', () => {
    const storage = new MemoryStorage();
    storeRefreshToken('r1', storage);
    rememberLoginSession(true, 'admin', storage);
    const before = getRefreshGeneration();
    clearRefreshSession(storage);
    expect(getRefreshGeneration()).toBe(before + 1);
    expect(getRefreshToken(storage)).toBeNull();
    expect(isRefreshSessionEligible(storage)).toBe(false);
    expect(storage.getItem('cube.tokenRefreshUser')).toBeNull();
  });

  it('只接受 code=0 且带非空访问令牌的响应信封', () => {
    expect(readRefreshEnvelope({ code: 0, data: { accessToken: 'new', refreshToken: 'next' } })).toEqual({
      accessToken: 'new',
      refreshToken: 'next',
    });
    expect(readRefreshEnvelope({ code: 0, data: { access_token: 'snake' } })).toEqual({ accessToken: 'snake' });
    expect(readRefreshEnvelope({ code: 1, data: { accessToken: 'x' } })).toBeNull();
    expect(readRefreshEnvelope({ code: 0, data: { accessToken: ' ' } })).toBeNull();
    expect(readRefreshEnvelope(null)).toBeNull();
  });

  it('刷新地址去掉末尾 /api 并保留反向代理路径', () => {
    expect(refreshEndpoint('https://host/sub/api/')).toBe('https://host/sub/Auth/Refresh');
    expect(refreshEndpoint('/api')).toBe('/Auth/Refresh');
    expect(refreshEndpoint('')).toBe('/Auth/Refresh');
  });
});

describe('令牌自动续期策略', () => {
  it('刷新成功后写回新访问令牌并保存轮换令牌', async () => {
    const storage = new MemoryStorage();
    storeRefreshToken('r1', storage);
    rememberLoginSession(true, 'admin', storage);
    let token = 'old';
    const fetchImpl = vi.fn(async () => jsonResponse({ code: 0, data: { accessToken: 'new', refreshToken: 'r2' } }));
    const policy = createTokenRefreshPolicy({
      storage,
      getAccessToken: () => token,
      setAccessToken: (value) => {
        token = value;
      },
      baseUrl: '/sub/api',
      locale: () => 'zh-CN',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(policy.isEnabled()).toBe(true);
    await policy.refresh();
    expect(token).toBe('new');
    expect(getRefreshToken(storage)).toBe('r2');
    expect(fetchImpl).toHaveBeenCalledWith('/sub/Auth/Refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept-Language': 'zh-CN' },
      body: JSON.stringify({ refreshToken: 'r1', userName: 'admin' }),
      credentials: 'include',
    });
  });

  it('响应无效或刷新期间已退出时不写回访问令牌', async () => {
    const storage = new MemoryStorage();
    storeRefreshToken('r1', storage);
    rememberLoginSession(true, 'admin', storage);
    let token = 'old';
    const invalid = createTokenRefreshPolicy({
      storage,
      getAccessToken: () => token,
      setAccessToken: (value) => {
        token = value;
      },
      fetchImpl: (async () => jsonResponse({ code: 1 })) as unknown as typeof fetch,
    });
    await expect(invalid.refresh()).rejects.toThrow('Invalid refresh response');
    expect(token).toBe('old');

    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const delayed = createTokenRefreshPolicy({
      storage,
      getAccessToken: () => token,
      setAccessToken: (value) => {
        token = value;
      },
      fetchImpl: (async () => {
        await gate;
        return jsonResponse({ code: 0, data: { accessToken: 'late' } });
      }) as unknown as typeof fetch,
    });
    const task = delayed.refresh();
    clearRefreshSession(storage);
    release?.();
    await expect(task).rejects.toThrow('Refresh session changed');
    expect(token).toBe('old');
  });

  it('未记住登录或没有刷新凭据时禁用刷新', () => {
    const storage = new MemoryStorage();
    storeRefreshToken('r1', storage);
    rememberLoginSession(true, 'admin', storage);
    setRememberLogin(false, storage);
    const policy = createTokenRefreshPolicy({
      storage,
      getAccessToken: () => 'old',
      setAccessToken: () => {},
    });
    expect(policy.isEnabled()).toBe(false);
    expect(rememberLoginSession).toBeTypeOf('function');
  });
});
