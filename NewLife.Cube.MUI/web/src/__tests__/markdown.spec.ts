import { describe, expect, it } from 'vitest';
import { escapeHtml, renderMarkdown } from '@/utils/markdown';

describe('renderMarkdown', () => {
  it('渲染标题、粗体与行内代码', () => {
    const html = renderMarkdown('# 标题\n\n**粗体** 与 `code`');
    expect(html).toContain('<h1>标题</h1>');
    expect(html).toContain('<strong>粗体</strong>');
    expect(html).toContain('<code>code</code>');
  });

  it('围栏代码块保留语言并转义内容', () => {
    const html = renderMarkdown('```ts\nconst a = 1 < 2;\n```');
    expect(html).toContain('class="language-ts"');
    expect(html).toContain('1 &lt; 2');
  });

  it('转义原始 HTML，阻断脚本注入', () => {
    const html = renderMarkdown('<script>alert(1)</script>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(escapeHtml('<img onerror="x">')).toBe('&lt;img onerror=&quot;x&quot;&gt;');
  });

  it('拒绝 javascript: 链接协议', () => {
    const html = renderMarkdown('[点我](javascript:alert(1))');
    expect(html).toContain('href="#"');
    expect(html).not.toContain('javascript:');
  });

  it('渲染无序列表、表格与引用', () => {
    const html = renderMarkdown('- a\n- b\n\n| 列 | 值 |\n| --- | --- |\n| x | 1 |\n\n> 引用');
    expect(html).toContain('<ul>');
    expect(html).toContain('<table>');
    expect(html).toContain('<blockquote>');
  });

  it('未闭合代码块不丢内容', () => {
    const html = renderMarkdown('```\nabc');
    expect(html).toContain('<pre><code>abc</code></pre>');
  });
});
