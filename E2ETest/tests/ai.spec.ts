import { expect, test } from '@playwright/test';
import { login, mockAiChat, mockAiEnabled } from './helpers';

test.describe('AI 助手', () => {
  test('悬浮球打开面板，SSE 流式渲染 Markdown 与工具调用，并智能填充表单', async ({ page }) => {
    await mockAiEnabled(page);
    await mockAiChat(page);
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByRole('columnheader', { name: /名称/ })).toBeVisible();
    await expect(page.getByRole('button', { name: '新增' }).first()).toBeVisible();

    await page.getByRole('button', { name: 'AI 助手' }).click();
    await expect(page.getByText('我是 AI 助手，可以分析数据、填写表单、检查系统状态')).toBeVisible();

    await page.getByPlaceholder('输入问题，Enter 发送').fill('分析当前列表并填写一条学生记录');
    await page.getByRole('button', { name: '发送' }).click();

    // 流式 Markdown 渲染
    await expect(page.locator('.cube-ai-markdown')).toContainText('分析结果');
    await expect(page.locator('.cube-ai-markdown strong')).toContainText('记录数');
    // 工具调用展示
    await expect(page.getByText('query_data').first()).toBeVisible();

    // fill_form 事件打开新增弹窗并预填
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('名称')).toHaveValue('AI学生');
    await expect(dialog.getByLabel('年龄')).toHaveValue('18');
  });
});
