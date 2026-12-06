import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PageHeader from '@/components/PageHeader';

describe('PageHeader', () => {
  it('菜单名与菜单描述同时渲染，描述位于标题之后', () => {
    const html = renderToStaticMarkup(
      <PageHeader title="用户" remark="用户管理描述" description="共 2 条" />,
    );
    const titleText = '>用户</h1>';
    const titleIndex = html.indexOf(titleText);
    const remarkIndex = html.indexOf('data-testid="page-header-remark"');
    expect(html).toContain(titleText);
    expect(titleIndex).toBeGreaterThanOrEqual(0);
    expect(remarkIndex).toBeGreaterThanOrEqual(0);
    expect(remarkIndex).toBeGreaterThan(titleIndex);
    expect(html).toContain('用户管理描述');
    expect(html).toContain('共 2 条');
  });

  it('未配置菜单描述时不渲染空节点', () => {
    const html = renderToStaticMarkup(<PageHeader title="用户" />);
    const emptyHtml = renderToStaticMarkup(<PageHeader title="用户" remark="" />);
    const titleText = '>用户</h1>';
    expect(html).toContain(titleText);
    expect(emptyHtml).toContain(titleText);
    expect(html.indexOf(titleText)).toBeGreaterThanOrEqual(0);
    expect(emptyHtml.indexOf(titleText)).toBeGreaterThanOrEqual(0);
    expect(html).not.toContain('data-testid="page-header-remark"');
    expect(emptyHtml).not.toContain('data-testid="page-header-remark"');
    expect(html).not.toContain('用户管理描述');
  });
});
