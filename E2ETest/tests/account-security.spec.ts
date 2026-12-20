import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe('账户安全与数据导出', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('安全评分、密码强度与个人数据下载可用', async ({ page }) => {
    await page.goto('/profile');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: '导出个人数据' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('personal-data.json');

    await page.goto('/profile/security');
    await expect(page.getByText('安全评分', { exact: true })).toBeVisible();
    await expect(page.getByText(/邮箱 · /)).toBeVisible();
    await page.getByLabel('新密码', { exact: true }).fill('Abcd1234!');
    await expect(page.getByTestId('password-strength')).toContainText('密码强度 4 / 4');
  });

  test('免旧密码策略隐藏原密码输入并给出说明', async ({ page }) => {
    await page.route('**/Admin/User/ChangePasswordPolicy', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, data: { requireOldPass: false, ssoName: 'NewLife' } }),
      }),
    );
    await page.goto('/profile/security');
    await expect(page.getByText('当前登录方式无需输入原密码')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByLabel('原密码', { exact: true })).toHaveCount(0);
  });
});
