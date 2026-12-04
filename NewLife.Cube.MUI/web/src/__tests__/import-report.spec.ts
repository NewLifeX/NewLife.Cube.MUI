// 导入结果解析与失败行 CSV 单测：兼容 AxiosResponse / 信封 / 报告本体，CSV 转义
import { describe, expect, it } from 'vitest';
import { buildImportErrorCsv, readApiEnvelope, readImportReport } from '@/utils/importReport';

const report = {
  total: 12,
  success: 10,
  invalid: 1,
  failed: 1,
  errors: [{ row: 7, message: 'Input string was not in a correct format.', sheet: 'User' }],
};

describe('导入结果解析', () => {
  it('解析统一响应信封', () => {
    const parsed = readImportReport({ code: 0, message: 'Imported [x.xlsx], 12 rows.', data: report });
    expect(parsed).toEqual(report);
  });

  it('解析 AxiosResponse 外层', () => {
    const parsed = readImportReport({ status: 200, data: { code: 0, message: 'ok', data: report } });
    expect(parsed?.total).toBe(12);
    expect(parsed?.errors[0].row).toBe(7);
  });

  it('缺少统计字段时返回 null', () => {
    expect(readImportReport({ code: 0, message: 'ok', data: { success: 1 } })).toBeNull();
    expect(readImportReport('not-an-object')).toBeNull();
  });

  it('failed 缺失时按明细数量补齐，row=0 视为批次错误', () => {
    const parsed = readImportReport({ code: 0, data: { total: 3, success: 2, invalid: 0, errors: [{ row: 0, message: 'batch failed' }] } });
    expect(parsed?.failed).toBe(1);
    expect(parsed?.errors[0].row).toBe(0);
  });

  it('读取信封消息', () => {
    expect(readApiEnvelope({ code: 0, message: 'done', data: null })?.message).toBe('done');
    expect(readApiEnvelope({ status: 200, data: { code: 0, message: 'ok' } })?.message).toBe('ok');
    expect(readApiEnvelope({ message: 'not an envelope' })).toBeNull();
  });
});

describe('失败行 CSV', () => {
  it('输出表头并转义逗号、引号与换行', () => {
    const csv = buildImportErrorCsv(
      [
        { row: 7, message: 'bad, "quoted"\nline', sheet: 'User' },
        { row: 0, message: 'batch failed' },
      ],
      ['行号', '来源', '原因'],
    );
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('行号,来源,原因');
    expect(lines[1]).toBe('7,User,"bad, ""quoted""\nline"');
    expect(lines[2]).toBe('批次,,batch failed');
  });

  it('支持自定义批次文案', () => {
    expect(buildImportErrorCsv([{ row: 0, message: 'batch failed' }], undefined, 'Batch')).toBe(
      '行号,来源,原因\r\nBatch,,batch failed',
    );
  });
});
