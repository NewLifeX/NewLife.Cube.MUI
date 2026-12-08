/**
 * Cron 表达式编辑器（SPA-34r）
 *
 * `itemType=cron` 的字段不得用纯文本框：提供秒/分/时/日/月/周六段输入、常用模板一键套用、
 * 当前表达式的人话预览；星期支持 `MON` 等英文缩写并在提交前归一为数字；段数不足时给出提示。
 */
import { useMemo, type ReactNode } from 'react';
import { Alert, Box, Chip, Stack, TextField, Typography } from '@mui/material';
import { t } from '@/i18n';
import {
  CRON_PRESETS,
  CRON_SEGMENT_RANGES,
  CRON_SEGMENTS,
  checkCronSegments,
  cronSegments,
  describeCron,
  isCronComplete,
  normalizeCronWeek,
  setCronSegment,
  type CronMessages,
  type CronSegment,
} from '@/utils/cron';

/** Cron 编辑器属性 */
export interface CronEditorProps {
  /** 当前表达式 */
  value?: string | null;
  /** 表达式变更回调（已归一星期缩写） */
  onChange: (value: string) => void;
  /** 字段级错误 */
  error?: string;
  /** 字段说明 */
  helperText?: string;
  disabled?: boolean;
  size?: 'small' | 'medium';
}

// Cron 表达式编辑器（SPA-34r）
const SEGMENT_LABEL_KEYS: Record<CronSegment, string> = {
  second: 'Cron 秒',
  minute: 'Cron 分',
  hour: 'Cron 时',
  day: 'Cron 日',
  month: 'Cron 月',
  week: 'Cron 周',
};

/** 星期名称词条键 */
const WEEK_KEYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** 构建当前语言的人话预览词条 */
function cronMessages(): CronMessages {
  return {
    everyUnit: (unit) => t('每{{unit}}', { unit }),
    anyUnit: (unit) => t('任意{{unit}}', { unit }),
    everyStep: (step, unit) => t('每 {{step}} {{unit}}', { step, unit }),
    rangeUnit: (from, to, unit) => t('{{from}} 到 {{to}} {{unit}}', { from, to, unit }),
    listUnit: (list, unit) => t('{{unit}} {{list}}', { unit, list }),
    atUnit: (value2, unit) => t('第 {{value}} {{unit}}', { value: value2, unit }),
    unitName: (segment) => t(SEGMENT_LABEL_KEYS[segment]),
    weekName: (value2) => t(WEEK_KEYS[Number(value2)] ?? value2),
    joiner: t('，'),
  };
}

/**
 * 把星期段的英文缩写就地归一（逐段输入时即时生效）
 *
 * @param segment 段名
 * @param raw 原始输入
 * @returns 归一后的段值
 */
function normalizeSegmentInput(segment: CronSegment, raw: string): string {
  if (segment !== 'week') return raw;
  return normalizeCronWeek(`* * * * * ${raw}`).split(' ')[5] ?? raw;
}

export default function CronEditor({
  value,
  onChange,
  error,
  helperText,
  disabled,
  size = 'small',
}: CronEditorProps): ReactNode {
  const text = normalizeCronWeek(value ?? '');
  const segments = useMemo(() => cronSegments(text), [text]);
  const complete = isCronComplete(text);
  const checks = useMemo(() => checkCronSegments(text), [text]);
  const summary = useMemo(() => describeCron(text, cronMessages()), [text]);
  const invalid = checks.filter((item) => !item.valid);

  const commit = (next: string) => {
    if (disabled) return;
    onChange(normalizeCronWeek(next.trim()));
  };

  return (
    <Box sx={{ width: '100%' }}>
      {/* 常用模板 */}
      <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap', mb: 1 }}>
        {CRON_PRESETS.map((preset) => {
          const active = text.trim() === preset.value;
          return (
            <Chip
              key={preset.value}
              size="small"
              color={active ? 'primary' : 'default'}
              variant={active ? 'filled' : 'outlined'}
              label={t(preset.labelKey)}
              onClick={() => commit(preset.value)}
              disabled={disabled}
            />
          );
        })}
      </Stack>

      {/* 六段输入 */}
      <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap', mb: 1 }}>
        {CRON_SEGMENTS.map((segment, index) => (
          <TextField
            key={segment}
            size={size}
            label={t(SEGMENT_LABEL_KEYS[segment])}
            placeholder={CRON_SEGMENT_RANGES[segment]}
            value={segments[index]}
            disabled={disabled}
            error={!!error || (checks[index].value !== '' && !checks[index].valid)}
            onChange={(event) => commit(setCronSegment(text, index, normalizeSegmentInput(segment, event.target.value)))}
            slotProps={{ htmlInput: { 'aria-label': t(SEGMENT_LABEL_KEYS[segment]), style: { minWidth: 72 } } }}
            sx={{ width: 96 }}
          />
        ))}
      </Stack>

      {/* 原始表达式：允许整串粘贴编辑 */}
      <TextField
        size={size}
        fullWidth
        label={t('Cron 表达式')}
        placeholder="0 0 9 * * *"
        value={text}
        disabled={disabled}
        error={!!error}
        helperText={error || helperText}
        onChange={(event) => commit(event.target.value)}
        onBlur={() => commit(text)}
      />

      {/* 人话预览 / 段数不足 / 越界提示 */}
      {summary ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
          {summary}
        </Typography>
      ) : null}
      {text.trim() && !complete ? (
        <Alert severity="warning" sx={{ mt: 0.75, py: 0.25 }}>
          {t('Cron 表达式不足六段（秒 分 时 日 月 周），请补全后再保存')}
        </Alert>
      ) : null}
      {complete && invalid.length ? (
        <Alert severity="error" sx={{ mt: 0.75, py: 0.25 }}>
          {t('Cron 表达式存在越界取值：{{segments}}', {
            segments: invalid.map((item) => t(SEGMENT_LABEL_KEYS[item.segment])).join('、'),
          })}
        </Alert>
      ) : null}
    </Box>
  );
}
