import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe('菜单搜索与导航', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('Ctrl+K 打开菜单搜索并按拼音跳转', async ({ page }) => {
    await page.goto('/home');
    await page.keyboard.press('Control+k');
    const input = page.getByPlaceholder('输入菜单名称或拼音');
    await expect(input).toBeVisible();
    await input.fill('yh');
    await expect(page.getByText('系统管理 › 用户', { exact: true })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/Admin\/User$/);
  });

  test('侧栏叶子菜单图标按语义区分', async ({ page }) => {
    await page.goto('/home');
    const sidebar = page.locator('.MuiDrawer-root nav').first();
    await expect(sidebar.getByText('系统管理', { exact: true })).toBeVisible();
    // 展开两个根菜单，叶子项才会渲染
    await sidebar.getByRole('button', { name: '系统管理' }).click();
    await sidebar.getByRole('button', { name: '魔方管理' }).click();

    const icons = await sidebar.locator('.MuiCollapse-root .MuiListItemButton-root').evaluateAll((items) =>
      items.map((el) => {
        const label = el.querySelector('.MuiListItemText-primary')?.textContent?.trim() || '';
        // 用 svg path 作为图标标识：MUI 图标未输出可读名称
        const path = el.querySelector('.MuiListItemIcon-root svg path')?.getAttribute('d') || '';
        return { label, path };
      }),
    );

    expect(icons.length).toBeGreaterThanOrEqual(10);
    const missing = icons.filter((item) => !item.path).map((item) => item.label);
    expect(missing, `缺少图标的菜单：${missing.join('、')}`).toEqual([]);
    const distinct = new Set(icons.map((item) => item.path)).size;
    expect(distinct).toBeGreaterThanOrEqual(Math.ceil(icons.length / 2));
  });

  test('点击侧边菜单打开实体页并生成标签', async ({ page }) => {
    await page.goto('/home');
    const sidebar = page.locator('nav').first();
    await sidebar.getByRole('button', { name: '系统管理' }).click();
    await sidebar.getByRole('button', { name: '用户', exact: true }).click();
    await expect(page).toHaveURL(/\/Admin\/User$/);
    await expect(page.getByRole('columnheader', { name: /名称/ })).toBeVisible();
  });
});
