/**
 * README 界面截图采集脚本（MUI）
 *
 * 用法：
 *   1. 构建前端并启动 UserCenter 示例站：cd NewLife.Cube.MUI/web && pnpm build
 *   2. 构建宿主：dotnet build UserCenter/UserCenter.csproj
 *   3. 启动示例站：Bin/UserCenter/UserCenter.exe --urls http://localhost:7123
 *   4. cd E2ETest && pnpm install && pnpm exec playwright install chromium
 *   5. node screenshots/capture.mjs
 *
 * 产物：Doc/screenshots/{zh-CN,en-US}/{login,workbench,list,form,user-center,user-detail,ai-assistant,dark,mobile}.png（桌面 1728×900，移动端 390×844）
 * 演示数据通过 /api/Admin/User 写入（用户名 demo_ 前缀，截图后按返回主键清理）。
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:7123';
const REPO_ROOT = path.resolve(process.cwd(), '..');
const OUT_ROOT = path.join(REPO_ROOT, 'Doc', 'screenshots');
const LANGS = (process.env.SHOT_LANGS || 'zh-CN,en-US').split(',').map((s) => s.trim()).filter(Boolean);
const LANG_KEY = 'cube-language';
const DESKTOP = { width: 1728, height: 900 };
const MOBILE = { width: 390, height: 844 };

const SEED_USERS = [
  { Name: 'demo_zhangming', DisplayName: '张明', Sex: 1, Age: 28, Mobile: '13800000001', Enable: true },
  { Name: 'demo_lijing', DisplayName: '李静', Sex: 2, Age: 32, Mobile: '13800000002', Enable: true },
  { Name: 'demo_wanghao', DisplayName: '王浩', Sex: 1, Age: 35, Mobile: '13800000003', Enable: true },
  { Name: 'demo_zhaoxue', DisplayName: '赵雪', Sex: 2, Age: 26, Mobile: '13800000004', Enable: true },
  { Name: 'demo_chenchen', DisplayName: '陈晨', Sex: 1, Age: 30, Mobile: '13800000005', Enable: true },
  { Name: 'demo_zhouyue', DisplayName: '周悦', Sex: 2, Age: 24, Mobile: '13800000006', Enable: true },
];

/** 列表列偏好（服务端 Page-MUI 配置），只保留核心列 */
const PAGE_CONFIG = {
  order: ['Name', 'DisplayName', 'Sex', 'Mobile', 'RoleName', 'Enable'],
  hidden: ['Id', 'AvatarImage', 'Mail', 'AreaName', 'RoleNames', 'DepartmentName', 'Logins', 'LastLogin', 'OnlineTime'],
  pinned: {},
};

const AI_ANSWERS = {
  'zh-CN': [
    '## 用户数据概览',
    '',
    '当前列表共 **6** 名用户，平均年龄 29.2 岁，全部处于启用状态。',
    '',
    '| 指标 | 数值 |',
    '| --- | --- |',
    '| 用户总数 | 6 |',
    '| 平均年龄 | 29.2 |',
    '| 启用比例 | 100% |',
    '',
    '> 建议按角色与部门维度继续下钻。',
  ].join('\n'),
  'en-US': [
    '## User overview',
    '',
    'The list has **6** users, all enabled, average age 29.2.',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    '| Users | 6 |',
    '| Average age | 29.2 |',
    '| Enabled | 100% |',
    '',
    '> Drill down by role and department next.',
  ].join('\n'),
};

const log = (...args) => console.log('[shots]', ...args);

async function settle(page, ms = 800) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(ms);
}

async function shot(page, dir, name, clip) {
  await page.mouse.move(0, 0);
  const file = path.join(dir, `${name}.png`);
  await page.screenshot({ path: file, animations: 'disabled', ...(clip ? { clip } : {}) });
  const size = fs.statSync(file).size;
  log(`${path.basename(path.dirname(file))}/${name}.png ${(size / 1024).toFixed(0)} KB`);
  return { name, file, size };
}

/** 登录页只保留卡片与少量留白，避免大片渐变背景占满图 */
async function shotLogin(page, dir) {
  const box = await page.locator('.MuiCard-root').first().boundingBox();
  if (!box) return shot(page, dir, 'login');
  const pad = 48;
  const viewport = page.viewportSize();
  const clip = {
    x: Math.max(0, Math.round(box.x - pad)),
    y: Math.max(0, Math.round(box.y - pad)),
    width: Math.round(box.width + pad * 2),
    height: Math.round(box.height + pad * 2),
  };
  if (viewport) {
    clip.width = Math.min(clip.width, viewport.width - clip.x);
    clip.height = Math.min(clip.height, viewport.height - clip.y);
  }
  return shot(page, dir, 'login', clip);
}

async function login(page) {
  await page.goto('/login');
  await page.locator('input[autocomplete="username"]').waitFor({ timeout: 30000 });
  await page.locator('input[autocomplete="username"]').fill('admin');
  await page.locator('input[autocomplete="current-password"]').fill('admin');
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/home', { timeout: 30000 });
  // 等“登录成功”提示消失、工作台图表完成首屏绘制
  await page.locator('.MuiSnackbar-root').first().waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {});
  await settle(page, 1200);
}

/** 等性能监控曲线至少两个点，避免空白折线 */
async function waitMonitor(page) {
  await page
    .waitForFunction(
      () => {
        const lines = Array.from(document.querySelectorAll('svg polyline'));
        return (
          lines.length >= 2 &&
          lines.every((line) => (line.getAttribute('points') || '').trim().split(/\s+/).length >= 2)
        );
      },
      null,
      { timeout: 30000 },
    )
    .catch(() => {});
}

/** 通过接口准备一份干净的演示数据，返回新建行主键 */
async function seed(page) {
  const list = await page.request.get('/api/Admin/User?pageIndex=0&pageSize=100');
  if (list.ok()) {
    const json = await list.json();
    const rows = Array.isArray(json?.data) ? json.data : (json?.data?.rows ?? []);
    for (const row of rows) {
      const name = row?.name ?? row?.Name;
      // 清理历史截图遗留（shot_/demo_ 前缀），避免示例库旧数据进入截图
      if (row?.id != null && (/^(shot|demo)_/.test(name) || SEED_USERS.some((x) => x.Name === name))) {
        await page.request.delete(`/api/Admin/User/${row.id}`);
      }
    }
  }

  const ids = [];
  for (const row of SEED_USERS) {
    const res = await page.request.post('/api/Admin/User', { data: row });
    const json = await res.json().catch(() => null);
    const id = json?.data?.id ?? json?.data?.Id;
    if (id != null) ids.push(id);
  }
  log(`演示数据已写入：${ids.length} 名用户`);
  return ids;
}

/** 截图后按主键清理演示用户 */
async function cleanup(page, ids) {
  for (const id of ids) await page.request.delete(`/api/Admin/User/${id}`).catch(() => {});
  if (ids.length) log(`演示数据已清理：${ids.length} 名用户`);
}

/** 读取服务端页面配置（MUI kind），用于截图后还原 */
async function readPageConfig(page) {
  const res = await page.request.get('/Cube/GetPageConfig?kind=MUI&page=/Admin/User');
  if (!res.ok()) return null;
  const json = await res.json().catch(() => null);
  return json?.data ?? null;
}

/** 覆盖服务端列配置 */
async function writePageConfig(page, config) {
  const res = await page.request.post('/Cube/SetPageConfig?kind=MUI&page=/Admin/User', { data: config });
  return res.ok();
}

async function mockAi(page, lang) {
  await page.route('**/Cube/GetAiConfig', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ code: 0, data: { aiSwitch: true, aiPrimaryColor: '#1976d2' } }),
    });
  });
  const answer = AI_ANSWERS[lang] ?? AI_ANSWERS['en-US'];
  await page.route('**/Ai/AiChat', async (route) => {
    const events = [
      { type: 'tool_call_start', toolCallId: 't1', name: 'query_data' },
      { type: 'tool_call_done', toolCallId: 't1', name: 'query_data', result: '{"count":4}' },
      { type: 'content_delta', content: answer },
    ];
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''),
    });
  });
}

/** 打开站点开关：AI 助手（截图后还原） */
async function enableAi(page) {
  const res = await page.request.get('/api/Admin/Cube');
  if (!res.ok()) return null;
  const json = await res.json().catch(() => null);
  const model = json?.data?.data ?? json?.data;
  if (!model || typeof model !== 'object') return null;
  const original = model.aiSwitch === true;
  if (!original) {
    model.aiSwitch = true;
    await page.request.put('/api/Admin/Cube', { data: model });
  }
  return { model, original };
}

async function restoreAi(page, state) {
  if (!state || state.original) return;
  await page.request.put('/api/Admin/Cube', { data: { ...state.model, aiSwitch: false } }).catch(() => {});
}

/**
 * 关键字过滤出演示用户，避免示例库中的其它测试账号进入截图。
 *
 * 当前 /Admin/User 的 meta.search 不再下发「关键字」字段，改由后端仍支持的 q 查询参数过滤；
 * 通过 URL 进入时 DynamicPage 会把 q 作为固定筛选条件保留。
 */
async function searchDemo(page) {
  await page.goto('/Admin/User?q=demo');
  await page.locator('.MuiTable-root').waitFor({ timeout: 30000 });
  await page
    .waitForFunction(() => document.querySelectorAll('.MuiTableBody-root tr').length >= 6, null, { timeout: 15000 })
    .catch(() => {});
  await page.waitForTimeout(800);
}

/** 新增弹窗填入演示值（前后端字段标签在中英文下不同，按候选标签匹配） */
async function fillDemoForm(page, isZh) {
  const dialog = page.locator('.MuiDialog-root').last();
  const fields = [
    [/^(名称|Name)/, '陈小雨'],
    [/^(密码|Password)/, 'e2e12345'],
    [/^(昵称|Nickname)/, '陈小雨'],
    [/^(邮件|Mail)/, 'e2e@example.com'],
    [/^(手机|Mobile)/, '13800138000'],
    [/^(年龄|Age)/, '18'],
  ];
  for (const [label, value] of fields) {
    const input = dialog.getByLabel(label).first();
    if (await input.isVisible().catch(() => false)) await input.fill(value);
  }
}

async function captureLanguage(browser, lang) {
  const dir = path.join(OUT_ROOT, lang);
  fs.mkdirSync(dir, { recursive: true });
  const isZh = lang === 'zh-CN';

  const context = await browser.newContext({ baseURL: BASE, viewport: DESKTOP, locale: lang, deviceScaleFactor: 1 });
  await context.addInitScript(([key, value]) => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  }, [LANG_KEY, lang]);
  const page = await context.newPage();
  const shots = [];

  await page.goto('/login');
  await page.locator('button[type="submit"]').waitFor({ timeout: 30000 }).catch(() => {});
  await settle(page, 900);
  shots.push(await shotLogin(page, dir));

  await login(page);
  await waitMonitor(page);
  await settle(page, 600);
  shots.push(await shot(page, dir, 'workbench'));

  await page.goto('/Admin/User');
  await page.locator('.MuiTable-root').waitFor({ timeout: 30000 });
  await settle(page, 700);
  await searchDemo(page);
  shots.push(await shot(page, dir, 'list'));

  await page.getByRole('button', { name: /^(新增|New)$/ }).first().click();
  await page.locator('.MuiDialog-root').waitFor();
  await settle(page, 500);
  await fillDemoForm(page, isZh);
  await page.mouse.move(0, 0);
  await settle(page, 500);
  shots.push(await shot(page, dir, 'form'));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const discard = page.getByRole('button', { name: /^(放弃|Discard|Leave)/ });
  if (await discard.first().isVisible().catch(() => false)) await discard.first().click();
  await page.waitForTimeout(400);

  await page.goto('/profile');
  await page.getByText(new RegExp(isZh ? '基础信息' : 'Basic information')).first().waitFor({ timeout: 20000 });
  await settle(page, 900);
  shots.push(await shot(page, dir, 'user-center'));

  // 用户详情：系统管理员查看指定用户，展示 UserNav 的管理员上下文
  const infoRes = await page.request.get('/Auth/Info');
  const infoJson = await infoRes.json().catch(() => null);
  const adminId = infoJson?.data?.id ?? 1;
  await page.goto(`/Admin/User/Detail?Id=${adminId}`);
  await page.getByTestId('user-detail').waitFor({ timeout: 20000 });
  await page.getByTestId('user-nav').waitFor({ timeout: 10000 });
  await settle(page, 900);
  shots.push(await shot(page, dir, 'user-detail'));

  await mockAi(page, lang);
  await page.goto('/Admin/User');
  await page.locator('.MuiTable-root').waitFor({ timeout: 30000 });
  await settle(page, 700);
  await searchDemo(page);
  await page.getByRole('button', { name: isZh ? 'AI 助手' : 'AI assistant' }).click();
  await page.getByPlaceholder(isZh ? '输入问题，Enter 发送' : 'Ask a question, press Enter to send').waitFor();
  await page
    .getByPlaceholder(isZh ? '输入问题，Enter 发送' : 'Ask a question, press Enter to send')
    .fill(isZh ? '分析当前用户数据' : 'Analyze the current user list');
  await page.getByRole('button', { name: /^(发送|Send)$/ }).click();
  await page.locator('.cube-ai-markdown').filter({ hasText: isZh ? '用户数据概览' : 'User overview' }).waitFor({ timeout: 15000 });
  await page.getByText('query_data').first().waitFor({ timeout: 10000 }).catch(() => {});
  await settle(page, 700);
  shots.push(await shot(page, dir, 'ai-assistant'));
  await page.getByRole('button', { name: isZh ? '关闭' : 'Close' }).last().click();
  await page.waitForTimeout(300);

  // 深色主题：写入本地偏好后重载，避免菜单弹层残留在截图里
  await page.evaluate(() => localStorage.setItem('cube-dark-mode', '1'));
  await page.goto('/home');
  await waitMonitor(page);
  await settle(page, 700);
  await page.mouse.move(0, 0);
  shots.push(await shot(page, dir, 'dark'));
  await page.evaluate(() => localStorage.setItem('cube-dark-mode', '0'));

  await context.close();

  const mobileContext = await browser.newContext({
    baseURL: BASE,
    viewport: MOBILE,
    locale: lang,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  await mobileContext.addInitScript(([key, value]) => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  }, [LANG_KEY, lang]);
  const mobilePage = await mobileContext.newPage();
  await login(mobilePage);
  await mobilePage.goto('/home');
  await settle(mobilePage, 1100);
  shots.push(await shot(mobilePage, dir, 'mobile'));
  await mobileContext.close();

  return shots;
}

(async () => {
  const browser = await chromium.launch();
  const all = [];
  let setupPage = null;
  let setupContext = null;
  let seededIds = [];
  let originalPageConfig = null;
  let aiState = null;
  try {
    setupContext = await browser.newContext({ baseURL: BASE });
    setupPage = await setupContext.newPage();
    await login(setupPage);
    aiState = await enableAi(setupPage);
    seededIds = await seed(setupPage);
    originalPageConfig = await readPageConfig(setupPage);
    await writePageConfig(setupPage, PAGE_CONFIG);

    for (const lang of LANGS) {
      log(`语言：${lang}`);
      all.push(...(await captureLanguage(browser, lang)));
    }
  } finally {
    if (setupPage) {
      // 没有历史配置时写回空偏好，避免把截图用的列设置留在示例库
      await writePageConfig(setupPage, originalPageConfig ?? { order: [], hidden: [], pinned: {} });
      if (seededIds.length) await cleanup(setupPage, seededIds);
      await restoreAi(setupPage, aiState);
    }
    if (setupContext) await setupContext.close();
    await browser.close();
  }
  const total = all.reduce((sum, s) => sum + s.size, 0);
  log(`完成：${all.length} 张，合计 ${(total / 1024 / 1024).toFixed(2)} MB`);
})();
