/**
 * 导入结果（C-07）解析与失败行导出。
 *
 * 后端 `POST /api/{area}/{controller}/import` 返回 ImportReport：
 * `{ total, success, invalid, failed, errors: [{ row, message, sheet }] }`。
 * 共享包 API 客户端默认不拆信封，因此这里同时兼容 AxiosResponse、统一响应信封与报告本体。
 */

/** 导入失败行 */
export interface ImportRowError {
  /** 数据行序号，从 1 开始；0 表示批次级错误 */
  row: number;
  /** 错误说明 */
  message: string;
  /** 来源文件或数据集名称 */
  sheet?: string;
}

/** 导入结果报告 */
export interface ImportReport {
  /** 数据总行数（不含表头与空行） */
  total: number;
  /** 成功导入行数 */
  success: number;
  /** 无效行数（全空行等被跳过的行） */
  invalid: number;
  /** 失败行数 */
  failed: number;
  /** 失败明细 */
  errors: ImportRowError[];
}

/** 统一响应信封 */
export interface ApiEnvelope {
  code: number;
  message?: string;
  data?: unknown;
}

function toInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.trunc(parsed);
  }
  return null;
}

/**
 * 从 AxiosResponse 或统一响应信封中取出信封对象
 *
 * @param source 接口返回值
 * @returns 含 code 的信封；无法识别时返回 null
 */
export function readApiEnvelope(source: unknown): ApiEnvelope | null {
  if (!source || typeof source !== 'object') return null;
  const obj = source as Record<string, unknown>;
  if (typeof obj.code === 'number') {
    return {
      code: obj.code,
      message: typeof obj.message === 'string' ? obj.message : undefined,
      data: obj.data,
    };
  }
  // AxiosResponse：{ status, data: 信封 }
  if ('status' in obj && 'data' in obj) return readApiEnvelope(obj.data);
  return null;
}

/**
 * 解析后端导入报告
 *
 * @param source 接口返回值（AxiosResponse / 信封 / 报告本体）
 * @returns 结构完整时返回报告，否则 null（旧后端只返回 message）
 */
export function readImportReport(source: unknown): ImportReport | null {
  const envelope = readApiEnvelope(source);
  const data = envelope ? envelope.data : source;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

  const raw = data as Record<string, unknown>;
  const total = toInt(raw.total);
  const success = toInt(raw.success);
  const invalid = toInt(raw.invalid);
  if (total == null || success == null || invalid == null) return null;

  const errors: ImportRowError[] = [];
  if (Array.isArray(raw.errors)) {
    for (const item of raw.errors) {
      if (!item || typeof item !== 'object') continue;
      const row = toInt((item as Record<string, unknown>).row) ?? 0;
      const message = String((item as Record<string, unknown>).message ?? '');
      const sheetRaw = (item as Record<string, unknown>).sheet;
      const sheet = typeof sheetRaw === 'string' && sheetRaw.trim() ? sheetRaw.trim() : undefined;
      errors.push(sheet ? { row, message, sheet } : { row, message });
    }
  }

  const failed = toInt(raw.failed) ?? errors.length;
  return { total, success, invalid, failed, errors };
}

function escapeCsv(value: string): string {
  const text = value ?? '';
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * 生成失败行 CSV（含表头）
 *
 * @param errors 失败明细
 * @param headers 表头文案，默认“行号/来源/原因”
 * @returns CSV 文本
 */
export function buildImportErrorCsv(
  errors: ImportRowError[],
  headers: readonly string[] = ['行号', '来源', '原因'],
  batchLabel = '批次',
): string {
  const lines = [headers.map(escapeCsv).join(',')];
  for (const item of errors) {
    const row = item.row > 0 ? String(item.row) : batchLabel;
    lines.push([row, item.sheet ?? '', item.message].map(escapeCsv).join(','));
  }
  return lines.join('\r\n');
}

/**
 * 下载失败行 CSV（UTF-8 BOM，Excel 可直接打开）
 *
 * @param errors 失败明细
 * @param headers 表头文案
 * @param batchLabel 批次级错误（row=0）的行号文案
 * @returns 下载文件名
 */
export function downloadImportErrorCsv(
  errors: ImportRowError[],
  headers?: readonly string[],
  batchLabel?: string,
): string {
  const name = `import-errors-${new Date().toISOString().slice(0, 10)}.csv`;
  const blob = new Blob([`\uFEFF${buildImportErrorCsv(errors, headers, batchLabel)}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return name;
}
