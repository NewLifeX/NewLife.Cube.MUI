import { expect, type Page } from '@playwright/test';

/** 主账号（可用 ADMIN_USER/ADMIN_PASS 覆盖） */
export const ADMIN_USER = process.env.ADMIN_USER || 'admin';
export const ADMIN_PASS = process.env.ADMIN_PASS || 'admin';

/** 登录并等待进入工作台 */
export async function login(page: Page, username = ADMIN_USER, password = ADMIN_PASS): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('用户名', { exact: true }).fill(username);
  await page.getByLabel('密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page).toHaveURL(/\/home/, { timeout: 20_000 });
}

/**
 * 拦截 AI 配置，开启 AI 助手悬浮球
 *
 * 站点 `features.ai.enabled` 优先级高于 `/Cube/GetAiConfig` 的 AISwitch，
 * 只改 GetAiConfig 时悬浮球仍被站点配置隐藏，因此两处一起放行。
 */
export async function mockAiEnabled(page: Page): Promise<void> {
  await page.route('**/Cube/GetAiConfig', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ code: 0, data: { aiSwitch: true, aiPrimaryColor: '#2ecc71' } }),
    });
  });
  await page.route('**/Cube/Site', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const data = body?.data ?? {};
    body.data = {
      ...data,
      features: { ...(data.features ?? {}), ai: { ...(data.features?.ai ?? {}), enabled: true } },
    };
    await route.fulfill({ status: response.status(), contentType: 'application/json', body: JSON.stringify(body) });
  });
}

/**
 * 模拟 SSE 响应：先输出工具调用，再流式输出 Markdown，最后返回 fill_form 结果
 */
export async function mockAiChat(page: Page): Promise<void> {
  const events = [
    { type: 'tool_call_start', toolCallId: 't1', name: 'query_data' },
    { type: 'content_delta', content: '## 分析结果\n\n' },
    { type: 'content_delta', content: '- **记录数**：3\n- 状态：正常\n\n' },
    { type: 'tool_call_done', toolCallId: 't1', name: 'query_data' },
    {
      type: 'tool_call_done',
      toolCallId: 't2',
      name: 'fill_form',
      result: JSON.stringify({ kind: 'fill_form', values: { Name: 'AI学生', Age: 18 } }),
    },
  ];
  const body = events.map((item) => `data: ${JSON.stringify(item)}\n\n`).join('');
  await page.route('**/Ai/AiChat', async (route) => {
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
      body,
    });
  });
}
