/**
 * Cron 表达式工具（SPA-34r）
 *
 * 六段 Cron：秒 分 时 日 月 周。后端把 Cron 字段标记为 `itemType=cron`，
 * 前端提供分段输入 + 常用模板 + 人话预览，并在提交前把星期英文缩写归一成数字。
 *
 * 词条文案由调用方传入（`CronMessages`），本模块只做纯计算，便于单元测试。
 */

/** 六段名称，顺序与表达式一致 */
export const CRON_SEGMENTS = ['second', 'minute', 'hour', 'day', 'month', 'week'] as const;

/** Cron 段名 */
export type CronSegment = (typeof CRON_SEGMENTS)[number];

/** 每段取值范围提示（展示用） */
export const CRON_SEGMENT_RANGES: Record<CronSegment, string> = {
  second: '0-59',
  minute: '0-59',
  hour: '0-23',
  day: '1-31',
  month: '1-12',
  week: '0-6',
};

/** 常用模板：名称为词条键，值为六段表达式 */
export const CRON_PRESETS: Array<{ labelKey: string; value: string }> = [
  { labelKey: '每分钟', value: '* * * * * *' },
  { labelKey: '每 5 分钟', value: '0 */5 * * * *' },
  { labelKey: '每小时', value: '0 0 * * * *' },
  { labelKey: '每天 9 点', value: '0 0 9 * * *' },
  { labelKey: '工作日 9 点', value: '0 0 9 ? * 1-5' },
  { labelKey: '每周一 9 点', value: '0 0 9 ? * 1' },
  { labelKey: '每月 1 日零点', value: '0 0 0 1 * *' },
];

/** 星期英文缩写 → 数字（0=周日） */
export const CRON_WEEK_MAP: Record<string, string> = {
  SUN: '0',
  MON: '1',
  TUE: '2',
  WED: '3',
  THU: '4',
  FRI: '5',
  SAT: '6',
};

/** 数字星期 → 展示文案（由调用方本地化；仅用于识别合法星期 token） */
export const CRON_WEEK_KEYS = ['0', '1', '2', '3', '4', '5', '6'] as const;

/** 人话预览用词条，由调用方按当前语言提供 */
export interface CronMessages {
  /** 每（单位）：`每 分` */
  everyUnit: (unit: string) => string;
  /** 任意（单位）：`任意 日` */
  anyUnit: (unit: string) => string;
  /** 每 N 单位 */
  everyStep: (step: string, unit: string) => string;
  /** 从 a 到 b 单位 */
  rangeUnit: (from: string, to: string, unit: string) => string;
  /** 列表 */
  listUnit: (list: string, unit: string) => string;
  /** 第 X 单位 */
  atUnit: (value: string, unit: string) => string;
  /** 各段名称，如 秒/分/时 */
  unitName: (segment: CronSegment) => string;
  /** 星期名称（数字 0-6） */
  weekName: (value: string) => string;
  /** 段间连接符 */
  joiner: string;
}

/** 表达式按空白拆段，过滤空项 */
export function splitCron(expression: string | null | undefined): string[] {
  return String(expression ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * 判断表达式是否完整（六段）
 *
 * @param expression Cron 表达式
 * @returns 恰好六段时返回 true
 */
export function isCronComplete(expression: string | null | undefined): boolean {
  return splitCron(expression).length === 6;
}

/**
 * 表达式补全为六段（缺失段用 `*` 填充）
 *
 * @param expression Cron 表达式
 * @returns 始终六段的数组
 */
export function cronSegments(expression: string | null | undefined): string[] {
  const parts = splitCron(expression);
  return CRON_SEGMENTS.map((_, index) => parts[index] ?? '*');
}

/**
 * 星期英文缩写归一为数字
 *
 * 只处理第 6 段（星期），其它段原样保留；区间/列表中的缩写逐一替换。
 *
 * @param expression Cron 表达式
 * @returns 星期已归一为数字的表达式
 */
export function normalizeCronWeek(expression: string | null | undefined): string {
  const parts = splitCron(expression);
  return parts
    .map((part, index) =>
      index === 5 ? part.replace(/[A-Za-z]+/g, (word) => CRON_WEEK_MAP[word.toUpperCase()] ?? word) : part,
    )
    .join(' ');
}

/** 单个段的解析结果 */
export interface CronSegmentCheck {
  /** 段位置 */
  segment: CronSegment;
  /** 原始值 */
  value: string;
  /** 是否合法 */
  valid: boolean;
}

/** 段内 token 是否落在取值范围内（支持通配、步进、区间与列表） */
function isSegmentValid(segment: CronSegment, value: string): boolean {
  if (value === '*' || value === '?') return true;
  const bounds: Record<CronSegment, [number, number]> = {
    second: [0, 59],
    minute: [0, 59],
    hour: [0, 23],
    day: [1, 31],
    month: [1, 12],
    week: [0, 6],
  };
  const [min, max] = bounds[segment];
  const inRange = (text: string) => {
    if (!/^\d+$/.test(text)) return false;
    const num = Number(text);
    return num >= min && num <= max;
  };
  return value.split(',').every((token) => {
    const [body, step] = token.split('/');
    if (step !== undefined && (!/^\d+$/.test(step) || Number(step) <= 0)) return false;
    if (body === '*' || body === '?') return true;
    const range = body.split('-');
    if (range.length === 1) return inRange(range[0]);
    if (range.length === 2) return inRange(range[0]) && inRange(range[1]);
    return false;
  });
}

/**
 * 逐段校验表达式
 *
 * @param expression Cron 表达式
 * @returns 每段的校验结果（未提供的段以 `*` 视为合法占位）
 */
export function checkCronSegments(expression: string | null | undefined): CronSegmentCheck[] {
  const parts = cronSegments(expression);
  return CRON_SEGMENTS.map((segment, index) => {
    const value = parts[index];
    // 缺段用 * 占位，段数不足由 `isCronComplete` 单独提示
    return { segment, value: splitCron(expression)[index] ?? '', valid: isSegmentValid(segment, value) };
  });
}

/** 星期段 token 转显示名（数字或缩写） */
function weekText(value: string, messages: CronMessages): string {
  const normalized = normalizeCronWeek(`* * * * * ${value}`).split(' ')[5] ?? value;
  return (CRON_WEEK_KEYS as readonly string[]).includes(normalized) ? messages.weekName(normalized) : normalized;
}

/** 把一段翻译成人话：覆盖通配、步进、区间、枚举 */
function describeSegment(segment: CronSegment, value: string, messages: CronMessages): string {
  if (segment === 'week' && value === '?') return messages.anyUnit(messages.unitName('week'));

  const unit = messages.unitName(segment);
  if (value === '*') return messages.everyUnit(unit);
  if (value === '?') return messages.anyUnit(unit);

  const step = /^\*\/(\d+)$/.exec(value);
  if (step) return messages.everyStep(step[1], unit);

  const range = /^(\S+)-(\S+)$/.exec(value);
  if (range) {
    const from = segment === 'week' ? weekText(range[1], messages) : range[1];
    const to = segment === 'week' ? weekText(range[2], messages) : range[2];
    return messages.rangeUnit(from, to, unit);
  }

  const list = value.split(',');
  if (list.length > 1) {
    const names = list.map((item) => (segment === 'week' ? weekText(item, messages) : item));
    return messages.listUnit(names.join(' / '), unit);
  }

  if (segment === 'week') return weekText(value, messages);
  return messages.atUnit(value, unit);
}

/**
 * 把 Cron 表达式翻译成人话
 *
 * @param expression Cron 表达式
 * @param messages 本地化词条
 * @returns 人话预览；表达式不完整时返回空串
 */
export function describeCron(expression: string | null | undefined, messages: CronMessages): string {
  if (!isCronComplete(expression)) return '';
  const parts = cronSegments(normalizeCronWeek(expression));
  return CRON_SEGMENTS.map((segment, index) => describeSegment(segment, parts[index], messages)).join(messages.joiner);
}

/**
 * 在指定段写入值并重组成完整表达式
 *
 * @param expression 当前表达式
 * @param index 段序号（0-5）
 * @param value 新段值
 * @returns 重组后的六段表达式
 */
export function setCronSegment(expression: string | null | undefined, index: number, value: string): string {
  const parts = cronSegments(expression);
  parts[index] = value.trim() || '*';
  return normalizeCronWeek(parts.join(' '));
}
