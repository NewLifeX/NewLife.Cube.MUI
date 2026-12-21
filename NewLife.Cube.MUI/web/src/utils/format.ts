/**
 * 字段值展示格式化
 *
 * 对齐后端 `ViewHelper.FormatValue` 与魔方皮肤设计规范：
 * percent / money / decimal(p,s) / TimeSpan / Time / GMK / 日期时间。
 */
import type { DataField } from '@newlifex/cube';
import { t } from '@/i18n';
import { getFieldValue, timeSpanToSeconds, timeSpanUnitOfDescription } from '@newlifex/cube';

/** 单元格呈现类型 */
export type CellControl =
  | 'text'
  | 'boolean'
  | 'number'
  | 'money'
  | 'percent'
  | 'decimal'
  | 'timespan'
  | 'timestamp'
  | 'gmk'
  | 'date'
  | 'time'
  | 'image'
  | 'file'
  | 'color'
  | 'icon'
  | 'json'
  | 'lov';

/** 千分位 + 固定小数位 */
function withThousands(value: number, digits: number): string {
  return value.toLocaleString('zh-CN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/**
 * 解析百分比字段的缩放除数
 *
 * @param description 字段描述（如「万分之一」或英文 1/1000）
 * @returns 除数；未命中缩放词时返回 1
 */
export function resolvePercentDivisor(description?: string): number {
  if (!description) return 1;
  if (description.includes('万分之一') || description.includes('1/10000')) return 10000;
  if (description.includes('千分之一') || description.includes('1/1000')) return 1000;
  if (description.includes('百分之一') || description.includes('1/100')) return 100;
  if (description.includes('十分之一') || description.includes('1/10')) return 10;
  return 1;
}

/**
 * 根据字段元数据推断单元格呈现类型
 *
 * @param field 字段元数据
 * @returns 呈现类型
 */
export function resolveCellControl(field: DataField): CellControl {
  const itemType = (field.itemType || '').trim();
  const lower = itemType.toLowerCase();
  const typeName = (field.typeName || '').toLowerCase();

  if (lower === 'gmk') return 'gmk';
  if (/^timespan\b/.test(lower) || /^timespan/.test(typeName)) return 'timespan';
  if (/^time(?!span)\b/.test(lower) && lower !== 'time' && lower.startsWith('time-')) return 'date';
  if (lower === 'time' || lower.startsWith('time:')) return 'timestamp';
  if (lower === 'percent') return 'percent';
  if (lower === 'money') return 'money';
  if (/^decimal\b/.test(lower)) return 'decimal';
  if (lower === 'image' || lower === 'avatar') return 'image';
  if (lower === 'file' || lower === 'upload') return 'file';
  if (lower === 'color') return 'color';
  if (lower === 'icon') return 'icon';
  if (lower === 'json') return 'json';
  if (lower === 'date') return 'date';
  if (lower === 'datetime') return 'time';

  if (field.dataSource && Object.keys(field.dataSource).length) return 'lov';
  if (typeName === 'boolean') return 'boolean';
  if (/^(int16|int32|int64|byte|single|double|decimal)$/i.test(typeName)) return 'number';
  return 'text';
}

function formatDotNetDate(date: Date, format: string): string {
  if (!format || Number.isNaN(date.getTime())) return '';
  const pad = (value: number, width = 2) => String(value).padStart(width, '0');
  const hours = date.getHours();
  const tokens: Array<[string, string]> = [
    ['yyyy', String(date.getFullYear())],
    ['yy', String(date.getFullYear()).slice(-2)],
    ['MM', pad(date.getMonth() + 1)],
    ['M', String(date.getMonth() + 1)],
    ['dd', pad(date.getDate())],
    ['d', String(date.getDate())],
    ['HH', pad(hours)],
    ['H', String(hours)],
    ['hh', pad(hours % 12 || 12)],
    ['h', String(hours % 12 || 12)],
    ['mm', pad(date.getMinutes())],
    ['m', String(date.getMinutes())],
    ['ss', pad(date.getSeconds())],
    ['s', String(date.getSeconds())],
    ['fff', pad(date.getMilliseconds(), 3)],
    ['f', String(Math.floor(date.getMilliseconds() / 100))],
    ['tt', hours < 12 ? 'AM' : 'PM'],
  ];

  let result = '';
  let index = 0;
  while (index < format.length) {
    const ch = format[index];
    if (ch === "'" || ch === '"') {
      const end = format.indexOf(ch, index + 1);
      if (end < 0) {
        result += format.slice(index + 1);
        break;
      }
      result += format.slice(index + 1, end);
      index = end + 1;
      continue;
    }
    const hit = tokens.find(([token]) => format.startsWith(token, index));
    if (hit) {
      result += hit[1];
      index += hit[0].length;
      continue;
    }
    result += ch;
    index += 1;
  }
  return result;
}

function formatTimeSpanDefault(totalSeconds: number): string {
  const negative = totalSeconds < 0;
  const abs = Math.abs(totalSeconds);
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  const seconds = Math.floor(abs % 60);
  const fraction = Math.round((abs - Math.floor(abs)) * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');

  let text =
    days > 0 ? `${days}.${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  if (fraction > 0) text += `.${String(fraction).padStart(3, '0').replace(/0+$/, '')}`;
  return negative ? `-${text}` : text;
}

function formatTimeSpanCustom(totalSeconds: number, format: string): string {
  const negative = totalSeconds < 0;
  const abs = Math.abs(totalSeconds);
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  const seconds = Math.floor(abs % 60);
  const milliseconds = Math.round((abs - Math.floor(abs)) * 1000);
  const pad = (value: number, width = 2) => String(value).padStart(width, '0');
  const tokens: Array<[string, string]> = [
    ['dd', pad(days)],
    ['d', String(days)],
    ['hh', pad(hours)],
    ['h', String(hours)],
    ['mm', pad(minutes)],
    ['m', String(minutes)],
    ['ss', pad(seconds)],
    ['s', String(seconds)],
    ['fff', pad(milliseconds, 3)],
    ['ff', pad(Math.floor(milliseconds / 10), 2)],
    ['f', String(Math.floor(milliseconds / 100))],
  ];

  let result = '';
  let index = 0;
  while (index < format.length) {
    const ch = format[index];
    if (ch === "'" || ch === '"') {
      const end = format.indexOf(ch, index + 1);
      if (end < 0) {
        result += format.slice(index + 1);
        break;
      }
      result += format.slice(index + 1, end);
      index = end + 1;
      continue;
    }
    if (ch === '\\' && index + 1 < format.length) {
      result += format[index + 1];
      index += 2;
      continue;
    }
    const hit = tokens.find(([token]) => format.startsWith(token, index));
    if (hit) {
      result += hit[1];
      index += hit[0].length;
      continue;
    }
    result += ch;
    index += 1;
  }
  return negative ? `-${result}` : result;
}

/**
 * 是否后端「未填写」的日期值（DateTime.MinValue / Unix 0）
 *
 * @param value 原始值
 * @returns 命中「未填写」返回 true
 */
export function isMinDate(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return false;
  if (value instanceof Date) {
    const year = value.getFullYear();
    return !Number.isNaN(year) && year <= 1;
  }
  const text = String(value).trim();
  if (!text) return false;
  const head = /^(\d{4})-/.exec(text);
  if (head) return Number(head[1]) <= 1;
  const date = new Date(text);
  return !Number.isNaN(date.getTime()) && date.getFullYear() <= 1;
}

/** 日期时间格式化。dateOnly 输出 yyyy-MM-dd，否则到秒 */
export function formatDate(value: unknown, dateOnly = false): string {
  if (!value) return '';
  if (isMinDate(value)) return '';
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else {
    const text = String(value);
    date = new Date(text.includes('T') ? text : text.replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return text;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const base = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return dateOnly ? base : `${base} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * 按字段元数据格式化单元格文本
 *
 * @param value 原始值
 * @param field 字段元数据
 * @returns 展示文本；空值返回空串
 */
export function formatFieldValue(value: unknown, field: DataField): string {
  if (value === null || value === undefined) return '';
  if (value === '') return '';
  const control = resolveCellControl(field);
  const itemType = (field.itemType || '').trim();

  switch (control) {
    case 'boolean':
      return value === true || value === 'true' || value === 1 ? t('是') : t('否');
    case 'date': {
      const custom = /^time-(.+)$/i.exec(itemType);
      if (custom) {
        const date = new Date(String(value).includes('T') ? String(value) : String(value).replace(' ', 'T'));
        return Number.isNaN(date.getTime()) ? String(value) : formatDotNetDate(date, custom[1]);
      }
      const dateOnly = itemType.toLowerCase() === 'date' || /date|day$/i.test(field.name);
      return formatDate(value, dateOnly);
    }
    case 'time':
      return formatDate(value, false);
    case 'timestamp': {
      const seconds = Number(value);
      if (!Number.isFinite(seconds) || seconds <= 0) return '';
      const date = new Date(seconds * 1000);
      if (Number.isNaN(date.getTime())) return String(value);
      const custom = /^time:(.+)$/i.exec(itemType) || /^time-(.+)$/i.exec(itemType);
      return formatDotNetDate(date, custom?.[1] || 'yyyy-MM-dd HH:mm:ss');
    }
    case 'timespan': {
      const num = Number(value);
      if (!Number.isFinite(num)) return String(value);
      const totalSeconds = timeSpanToSeconds(num, timeSpanUnitOfDescription(field.description));
      const format = itemType.includes(':') ? itemType.slice(itemType.indexOf(':') + 1).trim() : '';
      return format ? formatTimeSpanCustom(totalSeconds, format) : formatTimeSpanDefault(totalSeconds);
    }
    case 'percent': {
      const num = Number(value);
      if (!Number.isFinite(num)) return String(value);
      const divisor = resolvePercentDivisor(field.description);
      const scale = field.scale ?? 0;
      const digits = scale >= 2 ? scale - 2 : 0;
      return `${withThousands((num / divisor) * 100, digits)}%`;
    }
    case 'money': {
      const num = Number(value);
      return Number.isFinite(num) ? withThousands(num, 2) : String(value);
    }
    case 'decimal': {
      const num = Number(value);
      if (!Number.isFinite(num)) return String(value);
      const matched = /^decimal\(\s*\d+\s*,\s*(\d+)\s*\)$/i.exec(itemType);
      const digits = Math.min(Math.max(matched ? Number(matched[1]) : (field.scale ?? 2), 0), 8);
      return num.toFixed(digits);
    }
    case 'number': {
      const num = Number(value);
      if (!Number.isFinite(num)) return String(value);
      return withThousands(num, 0);
    }
    case 'gmk': {
      const num = Number(value);
      if (!Number.isFinite(num)) return String(value);
      if (num < 1024) return withThousands(Math.trunc(num), 0);
      const units = ['K', 'M', 'G', 'T', 'P', 'E', 'Z', 'Y'];
      let size = num / 1024;
      for (const unit of units) {
        if (size < 1024 || unit === 'Y') return `${withThousands(size, 2)}${unit}`;
        size /= 1024;
      }
      return String(num);
    }
    case 'lov': {
      const key = String(value);
      return field.dataSource?.[key] ?? key;
    }
    case 'json':
      return jsonPreview(value);
    case 'image':
    case 'file':
    case 'color':
    case 'icon':
      return String(value);
    default:
      if (typeof value === 'object') {
        try {
          return JSON.stringify(value);
        } catch {
          return String(value);
        }
      }
      return String(value);
  }
}

function toJsonText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return String(value);
  }
}

/** 格式化 JSON（2 空格缩进）。非法文本原样返回 */
export function formatJsonText(value: unknown, indent = 2): string {
  const text = toJsonText(value);
  if (!text.trim()) return '';
  try {
    const parsed = JSON.parse(text);
    return JSON.stringify(parsed, null, Math.max(0, indent)) ?? text;
  } catch {
    return text;
  }
}

/** 压缩 JSON。非法文本原样返回 */
export function compactJsonText(value: unknown): string {
  const text = toJsonText(value);
  if (!text.trim()) return '';
  try {
    return JSON.stringify(JSON.parse(text)) ?? text;
  } catch {
    return text;
  }
}

/** 列表单行摘要 */
export function jsonPreview(value: unknown, maxLength = 120): string {
  if (maxLength <= 0) return '';
  const line = compactJsonText(value).replace(/[\r\n\t]+/g, ' ');
  return line.length > maxLength ? `${line.slice(0, maxLength)}…` : line;
}

/** 链接 URL 模板中的 {字段} 是否都有行值；没有占位符视为有效（空 TraceId 不生成星尘坏链接） */
export function linkTemplateHasValue(template: string, row: Record<string, unknown>): boolean {
  return Array.from(template.matchAll(/\{(\w+)\}/g), (match) => match[1]).every((key) => {
    const value = getFieldValue(row, key);
    return value !== undefined && value !== null && value !== '';
  });
}
