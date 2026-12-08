/**
 * 真实后端契约校验（可选，默认跳过）
 *
 * 打真实后端（默认本机 7116，admin/admin）验证非空关键字必须用 `key`、
 * 关联搜索显示取 `mapProvider.display`、`Area` 在 `/api/Cube` 区。
 *
 * 默认**不参与常规 `pnpm test:unit`**（避免依赖本机后端、也避免无证据时误判通过）：
 * - 常规运行：整组 `describe.skip`，报告显示 skipped；
 * - 采集证据：`CUBE_E2E_LIVE=1` 才真正执行；
 * - 必测：`CUBE_E2E_REQUIRED=1` 时后端不可达直接失败。
 */
import { describe, expect, it } from 'vitest';
import { toMapOptions, type MapProviderMeta } from '@/utils/mapProvider';

interface NodeEnv {
  env?: Record<string, string | undefined>;
}

const nodeProcess = (globalThis as unknown as { process?: NodeEnv }).process;
const env = (name: string, fallback: string): string => nodeProcess?.env?.[name] ?? fallback;

const BASE = env('CUBE_E2E_BASE_URL', 'https://localhost:7116').replace(/\/+$/, '');
const USER = env('CUBE_E2E_USER', 'admin');
const PASS = env('CUBE_E2E_PASS', 'admin');
const LIVE = env('CUBE_E2E_LIVE', '') === '1';
const REQUIRED = env('CUBE_E2E_REQUIRED', '') === '1';

if (nodeProcess?.env) nodeProcess.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

/** 登录拿令牌；失败返回 null */
async function login(): Promise<string | null> {
  try {
    const res = await fetch(`${BASE}/Auth/Login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: USER, password: PASS }),
    });
    const body = (await res.json()) as { code?: number; data?: { access_token?: string } };
    return body?.code === 0 ? body.data?.access_token ?? null : null;
  } catch {
    return null;
  }
}

const suite = LIVE ? describe : describe.skip;

suite('真实后端：非空关键字 key 命中', () => {
  const get = async (token: string, path: string) => {
    const res = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    return { status: res.status, body: (await res.json()) as { code?: number; data?: unknown; page?: { totalCount?: number } } };
  };

  it('Tenant?key=默认 命中，q= 静默 0 行', async () => {
    const token = await login();
    if (!token && REQUIRED) throw new Error(`后端不可达或登录失败：${BASE}`);
    if (!token) return;
    const provider: MapProviderMeta = { entity: 'Tenant', key: 'Id', display: 'Name' };
    const viaQ = await get(token, `/api/Admin/Tenant?q=${encodeURIComponent('默认')}&pageSize=20`);
    const viaKey = await get(token, `/api/Admin/Tenant?key=${encodeURIComponent('默认')}&pageSize=20`);
    expect(viaKey.body.page?.totalCount ?? 0).toBeGreaterThan(0);
    expect(viaQ.body.page?.totalCount ?? 0).toBe(0);
    const options = toMapOptions(viaKey.body.data, provider);
    expect(options[0]).toEqual({ value: 1, label: '默认租户' });
  });

  it('Department?key=新生命 命中，显示名取自 mapProvider.display', async () => {
    const token = await login();
    if (!token && REQUIRED) throw new Error(`后端不可达或登录失败：${BASE}`);
    if (!token) return;
    const provider: MapProviderMeta = { entity: 'Department', key: 'Id', display: 'Name' };
    const res = await get(token, `/api/Admin/Department?key=${encodeURIComponent('新生命')}&pageSize=20`);
    expect(res.body.page?.totalCount ?? 0).toBeGreaterThan(0);
    expect(toMapOptions(res.body.data, provider).some((item) => item.label.includes('新生命'))).toBe(true);
  });

  it('跨区域：Area 在 /api/Cube，/api/Admin/Area 404', async () => {
    const token = await login();
    if (!token && REQUIRED) throw new Error(`后端不可达或登录失败：${BASE}`);
    if (!token) return;
    const cube = await get(token, '/api/Cube/Area?pageSize=1');
    const admin = await get(token, '/api/Admin/Area?pageSize=1');
    expect(cube.status).toBe(200);
    expect(admin.status).toBe(404);
  });
});
