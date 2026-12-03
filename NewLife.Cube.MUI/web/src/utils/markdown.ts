/**
 * 安全 Markdown 渲染（AI 对话用）
 *
 * 先整体 HTML 转义，再识别少量 Markdown 语法，避免把模型输出当 HTML 注入（XSS）。
 * 覆盖：标题、粗体/斜体/删除线、行内代码、围栏代码块、链接、无序/有序列表、引用、表格、分隔线。
 */

/** HTML 转义 */
export function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 只允许 http/https/mailto/站内相对地址，杜绝 javascript: 等协议 */
function safeHref(raw: string): string {
  const href = raw.trim().replace(/^<|>$/g, '');
  if (/^(https?:\/\/|mailto:|\/|#)/i.test(href)) return href;
  return '#';
}

/** 行内语法：代码 → 粗体 → 斜体 → 删除线 → 链接 */
function renderInline(text: string): string {
  let out = text;
  out = out.replace(/`([^`\n]+)`/g, (_m, code: string) => `<code>${code}</code>`);
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  out = out.replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>');
  out = out.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  out = out.replace(/\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_m, label: string, href: string) => {
    const external = /^https?:\/\//i.test(href);
    const target = external ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${escapeHtml(safeHref(href))}"${target}>${label}</a>`;
  });
  return out;
}

/** 表格分隔行：|---|---| */
function isTableDivider(line: string): boolean {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);
}

function splitTableRow(line: string): string[] {
  const text = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return text.split('|').map((cell) => cell.trim());
}

/**
 * 渲染 Markdown 为安全 HTML
 *
 * @param markdown 模型输出
 * @returns HTML 字符串；异常时降级为转义纯文本
 */
export function renderMarkdown(markdown: string): string {
  if (!markdown) return '';

  try {
    const escaped = escapeHtml(markdown.replace(/\r\n/g, '\n'));
    const lines = escaped.split('\n');
    const html: string[] = [];
    let index = 0;
    let inCode = false;
    let codeLines: string[] = [];
    let codeLang = '';
    let listType: 'ul' | 'ol' | null = null;
    let inBlockquote = false;

    const closeList = () => {
      if (listType) {
        html.push(`</${listType}>`);
        listType = null;
      }
    };
    const closeBlockquote = () => {
      if (inBlockquote) {
        html.push('</blockquote>');
        inBlockquote = false;
      }
    };

    while (index < lines.length) {
      const line = lines[index];

      // 围栏代码块
      const fence = /^```\s*([\w+-]*)\s*$/.exec(line.trim());
      if (fence) {
        if (!inCode) {
          closeList();
          closeBlockquote();
          inCode = true;
          codeLang = fence[1] || '';
          codeLines = [];
        } else {
          const label = codeLang ? `<span class="md-code-lang">${codeLang}</span>` : '';
          html.push(`<pre>${label}<code class="language-${codeLang}">${codeLines.join('\n')}</code></pre>`);
          inCode = false;
        }
        index += 1;
        continue;
      }
      if (inCode) {
        codeLines.push(line);
        index += 1;
        continue;
      }

      // 空行：结束列表/引用
      if (!line.trim()) {
        closeList();
        closeBlockquote();
        index += 1;
        continue;
      }

      // 标题
      const heading = /^(#{1,6})\s+(.+)$/.exec(line);
      if (heading) {
        closeList();
        closeBlockquote();
        const level = heading[1].length;
        html.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
        index += 1;
        continue;
      }

      // 分隔线
      if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(line)) {
        closeList();
        closeBlockquote();
        html.push('<hr/>');
        index += 1;
        continue;
      }

      // 表格
      if (line.includes('|') && index + 1 < lines.length && isTableDivider(lines[index + 1])) {
        closeList();
        closeBlockquote();
        const header = splitTableRow(line);
        const rows: string[][] = [];
        index += 2;
        while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
          rows.push(splitTableRow(lines[index]));
          index += 1;
        }
        html.push('<table><thead><tr>');
        html.push(header.map((cell) => `<th>${renderInline(cell)}</th>`).join(''));
        html.push('</tr></thead><tbody>');
        for (const row of rows) {
          html.push('<tr>');
          html.push(row.map((cell) => `<td>${renderInline(cell)}</td>`).join(''));
          html.push('</tr>');
        }
        html.push('</tbody></table>');
        continue;
      }

      // 引用
      const quote = /^\s*&gt;\s?(.*)$/.exec(line);
      if (quote) {
        closeList();
        if (!inBlockquote) {
          html.push('<blockquote>');
          inBlockquote = true;
        }
        html.push(`<p>${renderInline(quote[1])}</p>`);
        index += 1;
        continue;
      }
      closeBlockquote();

      // 有序列表
      const ordered = /^\s*\d+\.\s+(.+)$/.exec(line);
      if (ordered) {
        if (listType !== 'ol') {
          closeList();
          html.push('<ol>');
          listType = 'ol';
        }
        html.push(`<li>${renderInline(ordered[1])}</li>`);
        index += 1;
        continue;
      }

      // 无序列表
      const unordered = /^\s*[-*+]\s+(.+)$/.exec(line);
      if (unordered) {
        if (listType !== 'ul') {
          closeList();
          html.push('<ul>');
          listType = 'ul';
        }
        html.push(`<li>${renderInline(unordered[1])}</li>`);
        index += 1;
        continue;
      }
      closeList();

      // 普通段落
      html.push(`<p>${renderInline(line)}</p>`);
      index += 1;
    }

    // 未闭合的围栏代码块按普通代码输出，避免内容丢失
    if (inCode) html.push(`<pre><code>${codeLines.join('\n')}</code></pre>`);
    closeList();
    closeBlockquote();
    return html.join('');
  } catch {
    return escapeHtml(markdown).replace(/\r?\n/g, '<br/>');
  }
}
