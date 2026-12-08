/**
 * mock 专用配置的护栏验证：每个子进程用不同的 E2E_MOCK_BASE_URL / 命令行加载配置（--list 不启动浏览器）。
 * 合法基址取自当前运行环境（已通过同一配置校验）。
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const cwd = process.cwd();
const cli = path.join(path.dirname(createRequire(path.join(cwd, 'package.json')).resolve('@playwright/test/package.json')), 'cli.js');
const validBase = process.env.E2E_MOCK_BASE_URL!;

function loadConfig(baseUrl: string | undefined, extraArgs: string[] = []) {
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (baseUrl === undefined) delete env.E2E_MOCK_BASE_URL;
  else env.E2E_MOCK_BASE_URL = baseUrl;
  const result = spawnSync(process.execPath, [cli, 'test', '-c', 'playwright.mock.config.ts', '--list', ...extraArgs], {
    cwd,
    env,
    encoding: 'utf8',
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

test.describe('mock 配置护栏', () => {
  test('合法纯 origin（含末尾单个 /）可加载', () => {
    expect(loadConfig(validBase).status).toBe(0);
    expect(loadConfig(`${validBase}/`).status).toBe(0);
  });

  for (const [title, value] of [
    ['缺失', undefined],
    ['非法 URL', 'not a url'],
    ['https 协议', 'https://127.0.0.1:5000'],
    ['非回环主机', 'http://example.com:5000'],
    ['主机名伪装', 'http://localhost.evil.com:5000'],
    ['缺少端口', 'http://127.0.0.1'],
    ['带凭据', 'http://user:pw@127.0.0.1:5000'],
    ['带路径 /x', 'http://127.0.0.1:5000/x'],
    ['带路径 /app/', 'http://127.0.0.1:5000/app/'],
    ['多个末尾斜杠', 'http://127.0.0.1:5000//'],
    ['带查询', 'http://127.0.0.1:5000/?a=1'],
    ['空查询', 'http://127.0.0.1:5000/?'],
    ['带片段', 'http://127.0.0.1:5000/#x'],
    ['空片段', 'http://127.0.0.1:5000#'],
  ] as const) {
    test(`拒绝：${title}`, () => {
      const result = loadConfig(value);
      expect(result.status).not.toBe(0);
      expect(result.output).toContain('E2E_MOCK_BASE_URL');
    });
  }

  test('拒绝命令行 --output', () => {
    for (const args of [['--output', 'x'], ['--output=x']]) {
      const result = loadConfig(validBase, args);
      expect(result.status).not.toBe(0);
      expect(result.output).toContain('--output is not allowed');
    }
  });
});
