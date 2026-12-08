import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

/**
 * MUI 皮肤 mock 专用配置（SPA-12 我的租户、菜单搜索 searchable）。
 *
 * 只运行 *.mock.spec.ts：所有接口由 route 截获，绝不启动真实 .NET 后端，也没有 webServer。
 *
 * 失败关闭的护栏（刻意保持简单，不再叠加其它校验）：
 * 1. 输出目录：每次加载配置都用 fs.mkdtempSync 在系统临时目录下创建全新目录，不读取任何环境变量，
 *    不提供可填的输出路径，因此不会清理任何已有目录；命令行出现 --output 一律抛错。
 *    worker 进程重新加载配置时会各自再创建一个目录，这些残留的空/小目录可以接受。
 * 2. E2E_MOCK_BASE_URL 必填，且必须是纯 origin：http://localhost:端口 或 http://127.0.0.1:端口，
 *    不带路径（仅允许末尾单个 /）、查询、片段与凭据。
 * 3. 用例里的 context.route 会拦截并 abort 所有 origin 不等于该基址的请求并记录，用例结束时断言没有越界请求。
 *    就绪探测（如有）只能用不跟随重定向的 Node http.get。
 *    已知前提：浏览器网络栈内部的重定向第二跳无法被 route 拦截，因此依赖
 *    “该回环端口上只有本测试启动的静态服务”，不再追求更多绕过防护。
 */
if (process.argv.some((arg) => arg === '--output' || arg.startsWith('--output='))) {
  throw new Error('The mock config creates its own output directory; --output is not allowed.');
}

const rawBaseURL = process.env.E2E_MOCK_BASE_URL;
if (!rawBaseURL) {
  throw new Error('E2E_MOCK_BASE_URL is required; the mock config never starts the real .NET backend.');
}

let mockURL: URL;
try {
  mockURL = new URL(rawBaseURL);
} catch {
  throw new Error(`E2E_MOCK_BASE_URL is not a valid URL: ${rawBaseURL}`);
}
if (mockURL.protocol !== 'http:') {
  throw new Error(`E2E_MOCK_BASE_URL must use http:, got ${mockURL.protocol}`);
}
if (mockURL.hostname !== 'localhost' && mockURL.hostname !== '127.0.0.1') {
  throw new Error(`E2E_MOCK_BASE_URL must target localhost or 127.0.0.1, got ${mockURL.hostname}`);
}
if (!mockURL.port) {
  throw new Error('E2E_MOCK_BASE_URL must include an explicit port.');
}
if (mockURL.username || mockURL.password) {
  throw new Error('E2E_MOCK_BASE_URL must not contain credentials.');
}
if (mockURL.pathname !== '/' || mockURL.search || mockURL.hash) {
  throw new Error('E2E_MOCK_BASE_URL must be a pure origin without path, query or hash.');
}
if (mockURL.origin !== rawBaseURL.replace(/\/$/, '')) {
  throw new Error(`E2E_MOCK_BASE_URL must be exactly ${mockURL.origin}, got ${rawBaseURL}`);
}

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.mock.spec.ts',
  outputDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pw-mui-')),
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: mockURL.origin,
    locale: 'zh-CN',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
  },
});
