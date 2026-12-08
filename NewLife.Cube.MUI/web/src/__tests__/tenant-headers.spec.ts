import { describe, expect, it } from 'vitest';
import { createApiClient, createRequest, TokenManager } from '@newlifex/cube';
import { buildSwitchTenantRequest } from '@/utils/tenant';

interface AdapterConfig {
  url?: string;
  headers: { toJSON?: () => Record<string, string> } & Record<string, string>;
}

/** 用真实 createApiClient 构造“带附加租户头的旧会话”，在适配器里捕获最终发出的请求头 */
function createStaleSessionClient() {
  const sent: Array<{ url?: string; headers: Record<string, string> }> = [];
  const client = createApiClient({
    baseURL: '',
    tokenManager: new TokenManager({ getToken: () => 'stale-token', setToken: () => {}, clearToken: () => {} }),
    additionalRequestHeaders: () => ({ 'X-Tenant': 't1', 'X-Tenant-Id': '1' }),
  });
  client.defaults.adapter = (async (config: AdapterConfig) => {
    sent.push({ url: config.url, headers: config.headers.toJSON?.() ?? { ...config.headers } });
    return { data: { code: 0, data: true }, status: 200, statusText: 'OK', headers: {}, config };
  }) as never;
  return { sent, request: createRequest(client) };
}

describe('切换租户请求头', () => {
  it('对照：带附加头的旧会话，普通请求会携带非空 X-Tenant / X-Tenant-Id', async () => {
    const { sent, request } = createStaleSessionClient();
    await request({ url: '/Auth/Tenants', method: 'get' });

    expect(sent[0].headers['X-Tenant']).toBe('t1');
    expect(sent[0].headers['X-Tenant-Id']).toBe('1');
  });

  it('切换请求显式清空 X-Tenant / X-Tenant-Id，tenantId=0 也不例外', async () => {
    const { sent, request } = createStaleSessionClient();
    for (const tenantId of [0, 5]) {
      await request({ url: '/Auth/SwitchTenant', method: 'post', ...buildSwitchTenantRequest(tenantId) });
    }

    expect(sent).toHaveLength(2);
    for (const call of sent) {
      expect(call.headers['X-Tenant'] ?? '').toBe('');
      expect(call.headers['X-Tenant-Id'] ?? '').toBe('');
    }
  });
});
