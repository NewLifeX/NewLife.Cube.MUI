/**
 * 列宽真实渲染验证（SPA-21s）
 *
 * 用 `react-dom/server` 渲染真实的 MUI `Table` 片段：表头 `<th>` 与表体 `<td>`
 * 都消费同一个 `columnCellStyle(plan)`，断言生成的 HTML 里两边都带
 * `min-width` / `max-width` / 省略样式。用后端 `/api/Admin/Log/meta` 的真实区间：
 * Remark(320-640)、Action(120-220)、TraceId(80-160)、CreateTime(90-160)。
 */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Table, TableBody, TableCell, TableHead, TableRow } from '@mui/material';
import { columnCellStyle, planColumnWidth } from '@/utils/columnWidth';

/** 真实 /api/Admin/Log/meta 的列表字段（区间声明原样取自后端响应） */
const LOG_COLUMNS = [
  { name: 'Action', minWidth: 120, columnMaxWidth: 220 },
  { name: 'Remark', minWidth: 320, columnMaxWidth: 640 },
  { name: 'TraceId', minWidth: 80, columnMaxWidth: 160 },
  { name: 'CreateTime', minWidth: 90, columnMaxWidth: 160 },
];

/** 运行时样式断言：px 数值可能被 React 写成 `min-width:320px` */
function styleOf(html: string, tag: 'th' | 'td', column: string): string {
  // 按列名在 HTML 中定位对应单元格，取其 style 属性
  const cellRe = new RegExp(`<${tag}[^>]*data-col="${column}"[^>]*>`, 'i');
  const match = cellRe.exec(html);
  if (!match) throw new Error(`未找到 ${tag}[data-col=${column}]`);
  const styleRe = /style="([^"]*)"/i.exec(match[0]);
  return styleRe ? styleRe[1] : '';
}

describe('列宽真实渲染（表头 + 表体）', () => {
  it('表头与表体都渲染出 min-width / max-width / ellipsis', () => {
    const html = renderToStaticMarkup(
      <Table>
        <TableHead>
          <TableRow>
            {LOG_COLUMNS.map((col) => {
              const style = columnCellStyle(planColumnWidth(col as never));
              return (
                <TableCell key={col.name} component="th" data-col={col.name} style={style}>
                  {col.name}
                </TableCell>
              );
            })}
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow>
            {LOG_COLUMNS.map((col) => {
              const style = columnCellStyle(planColumnWidth(col as never));
              return (
                <TableCell key={col.name} data-col={col.name} style={style}>
                  {col.name} 值
                </TableCell>
              );
            })}
          </TableRow>
        </TableBody>
      </Table>,
    );

    for (const col of LOG_COLUMNS) {
      const expectedMin = `min-width:${col.minWidth}px`;
      const expectedMax = `max-width:${col.columnMaxWidth}px`;
      for (const tag of ['th', 'td'] as const) {
        const style = styleOf(html, tag, col.name);
        expect(style, `${tag} ${col.name} min-width`).toContain(expectedMin);
        expect(style, `${tag} ${col.name} max-width`).toContain(expectedMax);
        expect(style, `${tag} ${col.name} ellipsis`).toContain('text-overflow:ellipsis');
        expect(style, `${tag} ${col.name} overflow`).toContain('overflow:hidden');
        // 区间列不得写死 width，否则内容不会撑开
        expect(style, `${tag} ${col.name} width`).not.toMatch(/[^-]width:\d+px/);
      }
    }
  });

  it('未声明区间的列保持原定宽，不带省略与 max-width', () => {
    const html = renderToStaticMarkup(
      <Table>
        <TableHead>
          <TableRow>
            <TableCell component="th" data-col="Category" style={columnCellStyle(planColumnWidth({ name: 'Category' } as never, 160))}>
              Category
            </TableCell>
          </TableRow>
        </TableHead>
      </Table>,
    );
    const style = styleOf(html, 'th', 'Category');
    expect(style).toContain('width:160px');
    expect(style).not.toContain('max-width');
    expect(style).not.toContain('text-overflow');
  });
});
