import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers';

/**
 * 通知（F-01 / F-02 / 清单 §6.3）：铃铛未读数、最近消息、消息中心列表与已读。
 * 站内信数据用路由夹具注入（演示库没有稳定可造的站内信），断言仍走真实请求契约。
 */
const ITEMS = [
  { id: 101, bizId: 'e2e-biz-101', title: 'E2E 通知一', content: '第一条内容', category: 'Business', level: 'Info', read: false, createTime: '2026-12-04 10:00:00' },
  { id: 102, bizId: 'e2e-biz-102', title: 'E2E 通知二', content: '第二条内容', category: 'Security', level: 'Warning', read: false, createTime: '2026-12-04 09:00:00' },
  { id: 103, bizId: 'e2e-biz-103', title: 'E2E 通知三', content: '第三条内容', category: 'Business', level: 'Info', read: true, createTime: '2026-12-03 09:00:00' },
];

interface NotifyMock {
  count: number;
  readRequests: Array<Record<string, unknown>>;
  readAll: number;
}

async function mockNotify(page: Page): Promise<NotifyMock> {
  const state: NotifyMock = { count: 2, readRequests: [], readAll: 0 };

  await page.route('**/Notify/Count', (route) => route.fulfill({ json: { code: 0, data: { count: state.count } } }));
  await page.route(/.*\/Notify\/Recent(\?.*)?$/, (route) =>
    route.fulfill({ json: { code: 0, data: ITEMS.filter((item) => !item.read) } }),
  );
  await page.route(/.*\/Notify\/List(\?.*)?$/, (route) =>
    route.fulfill({
      json: { code: 0, data: { items: ITEMS, totalCount: ITEMS.length, pageIndex: 1, pageSize: 20 } },
    }),
  );
  await page.route(/.*\/Notify\/Incremental(\?.*)?$/, (route) => route.fulfill({ json: { code: 0, data: [] } }));
  await page.route(/.*\/Notify\/StreamTicket$/, (route) =>
    route.fulfill({ status: 200, json: { code: 0, data: { ticket: 'e2e-ticket' } } }),
  );
  // SSE 保持空流，避免真实后端推送的未读数覆盖夹具
  await page.route(/.*\/Notify\/Stream(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': e2e\n\n' }),
  );
  await page.route(/.*\/Notify\/Read$/, async (route) => {
    state.readRequests.push(route.request().postDataJSON() as Record<string, unknown>);
    state.count = Math.max(0, state.count - 1);
    await route.fulfill({ json: { code: 0, data: true } });
  });
  await page.route(/.*\/Notify\/ReadAll$/, async (route) => {
    state.readAll += 1;
    state.count = 0;
    await route.fulfill({ json: { code: 0, data: { count: 0 } } });
  });
  return state;
}

test.describe('通知铃铛与消息中心', () => {
  test('铃铛显示未读数与最近消息，点击后标记已读', async ({ page }) => {
    const state = await mockNotify(page);
    await login(page);

    const bell = page.getByRole('button', { name: '通知' });
    await expect(bell.locator('.MuiBadge-badge')).toHaveText('2');
    await bell.click();
    await expect(page.getByText('消息通知').first()).toBeVisible();
    await expect(page.getByText('E2E 通知一')).toBeVisible();
    await expect(page.getByText('E2E 通知二')).toBeVisible();

    await page.getByText('E2E 通知一').click();
    await expect.poll(() => state.readRequests.length).toBe(1);
    expect(state.readRequests[0]['id']).toBe(101);
    expect(state.readRequests[0]['channel']).toBe('InApp');
    await expect(bell.locator('.MuiBadge-badge')).toHaveText('1');
  });

  test('消息中心列表渲染并支持全部已读', async ({ page }) => {
    const state = await mockNotify(page);
    await login(page);
    await page.goto('/notify');

    await expect(page.getByText('E2E 通知二')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('E2E 通知三')).toBeVisible();

    // 打开未读消息即自动标记已读
    await page.getByText('E2E 通知二').click();
    await expect.poll(() => state.readRequests.length).toBe(1);
    expect(state.readRequests[0]['id']).toBe(102);

    // 全部已读
    await page.getByRole('button', { name: /全部已读/ }).click();
    await expect.poll(() => state.readAll).toBe(1);
  });
});
