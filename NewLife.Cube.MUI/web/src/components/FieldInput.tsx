/**
 * 字段渲染组件（MUI 皮肤）
 *
 * 控件类型一律由共享规则引擎 `resolveWidget` 决定，本组件只把抽象 widget 映射到 MUI 控件：
 * 与 Vue/Svelte/Angular 皮肤共用同一套 ItemType 口径（密码/颜色/时长/地区/映射下拉/多选/日期…）。
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  TextField, Switch, Select, MenuItem, FormControl, FormControlLabel,
  InputLabel, Typography, Stack, Box, Button, Popover, Tooltip,
  type TextFieldProps,
} from '@mui/material';
import type { AreaOption, FieldMapping, TimeSpanParts, TimeSpanUnit } from '@newlifex/cube';
import {
  createAreaCascade,
  joinTimeSpan,
  splitTimeSpan,
  timeSpanUnitOfDescription,
} from '@newlifex/cube';
import api from '@/api';
import { t } from '@/i18n';
import AttachmentField from '@/components/AttachmentField';
import UserSearchSelect from '@/components/UserSearchSelect';
import CronEditor from '@/components/CronEditor';
import { renderMarkdown } from '@/utils/markdown';
import { resolveMenuIcon } from '@/utils/icon';
import { compactJsonText, formatJsonText } from '@/utils/format';
import { isUserFormField } from '@/utils/searchFields';
import { isFieldDisabled } from '@/utils/form';

interface FieldInputProps {
  mapping: FieldMapping;
  value: any;
  onChange: (value: any) => void;
  label?: string;
  size?: 'small' | 'medium';
  /** 搜索区：布尔改为全部/是/否，下拉增加“全部” */
  mode?: 'form' | 'search';
  /** 实体上下文：附件上传需要 type 与记录主键 */
  context?: { type?: string; recordId?: string | number | null };
  /** 字段级错误（来自后端 fieldErrors 或前端校验） */
  error?: string;
  /** 映射字段详情中的显示名，搜索结果未命中时复用回显 */
  fallbackLabel?: string;
}

/** 多选值归一：数组 / 逗号串 / JSON 串 */
function toMultiArray(v: any): string[] {
  if (v == null || v === '') return [];
  if (Array.isArray(v)) return v.map(String);
  const text = String(v).trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    /* 非 JSON，按逗号串处理 */
  }
  return text.split(',').filter(Boolean);
}

/** 解析 /Cube/Lookup 的选项：数组 [{Label,Value}] 或 { value: label } */
function parseLovMap(source: unknown): Record<string, string> {
  const map: Record<string, string> = {};
  if (!source) return map;
  const list = Array.isArray(source)
    ? source
    : source && typeof source === 'object' && Array.isArray((source as { options?: unknown }).options)
      ? ((source as { options: unknown[] }).options)
      : null;
  if (list) {
    for (const item of list) {
      const row = (item ?? {}) as Record<string, unknown>;
      const value = row['value'] ?? row['Value'] ?? row['id'] ?? row['Id'];
      const label = row['label'] ?? row['Label'] ?? row['text'] ?? row['Text'] ?? row['name'] ?? row['Name'];
      if (value !== undefined && value !== null) map[String(value)] = String(label ?? value ?? '');
    }
    return map;
  }
  for (const [value, label] of Object.entries(source as Record<string, unknown>)) {
    map[value] = typeof label === 'object' && label ? String((label as { text?: unknown; name?: unknown }).text ?? (label as { name?: unknown }).name ?? value) : String(label);
  }
  return map;
}

export default function FieldInput({ mapping, value, onChange, label, size = 'small', mode = 'form', context, error, fallbackLabel }: FieldInputProps): ReactNode {
  const { widget, field, props: wprops } = mapping;
  const text = label ?? field.displayName ?? field.name;
  // 下拉控件需要 labelId 关联，否则屏幕阅读器与测试都无法按标签定位
  const selectId = useId();
  const commonProps: Partial<TextFieldProps> = {
    label: text,
    size,
    fullWidth: true,
    required: field.required,
    disabled: isFieldDisabled(field),
    error: !!error,
    helperText: error || field.description,
  };
  const [preview, setPreview] = useState(false);
  const [iconAnchor, setIconAnchor] = useState<null | HTMLElement>(null);

  const dataSource = (wprops?.dataSource ?? field.dataSource) as Record<string, string> | undefined;

  /** 值集选项：/Cube/Lookup 返回 { 类型名: [{Label,Value}] }，统一转成 { value: label } */
  const [lovOptions, setLovOptions] = useState<Record<string, string> | null>(null);
  const lovCode = field.lovCode;
  useEffect(() => {
    if (!lovCode || dataSource || (widget !== 'lov' && widget !== 'lovMulti')) return;
    let cancelled = false;
    // /Cube/Lookup 按枚举类型名建索引（不含 Enum. 前缀），列表型值集直接使用编码
    const key = lovCode.startsWith('Enum.') ? lovCode.slice(5) : lovCode;
    void api.client
      .get('/Cube/Lookup', { params: { codes: key } })
      .then((res) => {
        if (cancelled) return;
        const source = (res.data as { data?: Record<string, unknown> })?.data;
        const value = source?.[key] ?? source?.[lovCode] ?? (source ? Object.values(source)[0] : undefined);
        setLovOptions(parseLovMap(value));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // dataSource 存在时优先使用，无需远程加载
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lovCode, dataSource, widget]);

  const optionList = dataSource ? Object.entries(dataSource) : Object.entries(lovOptions ?? {});
  const jsonError = useMemo(() => {
    if (widget !== 'json' || !value) return '';
    try {
      JSON.parse(String(value));
      return '';
    } catch (error) {
      return (error as Error).message;
    }
  }, [widget, value]);

  // ── 时长 ──
  const spanUnit = (wprops?.unit as TimeSpanUnit) ?? timeSpanUnitOfDescription(field.description);
  const [spanParts, setSpanParts] = useState<TimeSpanParts>(() => splitTimeSpan(value, spanUnit));
  const spanRef = useRef(value);
  useEffect(() => {
    if (spanRef.current === value) return;
    spanRef.current = value;
    setSpanParts(splitTimeSpan(value, spanUnit));
  }, [value, spanUnit]);

  const onSpanChange = (key: keyof TimeSpanParts, v: string) => {
    const next = { ...spanParts, [key]: Number(v || 0) };
    setSpanParts(next);
    const joined = joinTimeSpan(next, spanUnit);
    spanRef.current = joined;
    onChange(joined);
  };

  // ── 地区级联 ──
  const areaLevel = Number(wprops?.areaLevel ?? 3) || 3;
  const [areaOptions, setAreaOptions] = useState<AreaOption[][]>([]);
  const [areaPath, setAreaPath] = useState<number[]>([]);
  const cascadeRef = useRef<ReturnType<typeof createAreaCascade> | null>(null);
  const areaValueRef = useRef(value);

  useEffect(() => {
    if (widget !== 'area') return;
    cascadeRef.current ??= createAreaCascade(api.area, areaLevel);
    let cancelled = false;
    void cascadeRef.current.init(Number(value ?? 0) || 0).then((state) => {
      if (cancelled) return;
      setAreaOptions(state.options);
      setAreaPath(state.path);
      areaValueRef.current = state.value;
    });
    return () => {
      cancelled = true;
    };
    // 仅初次挂载/切换字段时初始化，后续由 onAreaChange 维护
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widget, areaLevel, field.name]);

  const onAreaChange = async (level: number, raw: string) => {
    if (!cascadeRef.current) return;
    const state = await cascadeRef.current.selectLevel(level, raw === '' ? null : Number(raw));
    setAreaOptions(state.options);
    setAreaPath(state.path);
    areaValueRef.current = state.value;
    onChange(state.value ?? '');
  };

  // itemType=cron 的字段使用六段编辑器（SPA-34r），不得用纯文本框
  if (String(field.itemType ?? '').trim().toLowerCase() === 'cron') {
    return (
      <CronEditor
        value={String(value ?? '')}
        onChange={(next) => onChange(next)}
        size={size}
        disabled={isFieldDisabled(field)}
        error={error}
        helperText={error || field.description}
      />
    );
  }

  // itemType=user 的大基数关联走远程用户选择；提交编号，无名称时由控件回显 #编号
  if (isUserFormField(mapping)) {
    return (
      <UserSearchSelect
        value={value as number | string | null | undefined}
        onChange={(next) => onChange(next)}
        label={text}
        size={size}
        disabled={isFieldDisabled(field)}
        required={field.required}
        error={error}
        helperText={error || field.description}
        fallbackLabel={fallbackLabel}
      />
    );
  }

  switch (widget) {
    case 'area':
      return (
        <Stack spacing={1} sx={{ width: '100%' }}>
          {areaOptions.map((levelOptions, level) => (
            <FormControl key={level} fullWidth size={size}>
              <InputLabel shrink id={`${selectId}-area-${level}`}>{level === 0 ? `${text}（${t('省')}）` : t('下级地区')}</InputLabel>
              <Select
                notched
                displayEmpty
                labelId={`${selectId}-area-${level}`}
                id={`${selectId}-area-select-${level}`}
                value={String(areaPath[level] ?? '')}
                label={level === 0 ? `${text}（${t('省')}）` : t('下级地区')}
                onChange={(e) => void onAreaChange(level, e.target.value)}
              >
                <MenuItem value="">{t('请选择')}</MenuItem>
                {levelOptions.map((opt) => (
                  <MenuItem key={opt.id} value={String(opt.id)}>{opt.name}</MenuItem>
                ))}
              </Select>
            </FormControl>
          ))}
        </Stack>
      );

    case 'timeSpan':
      return (
        <Stack direction="row" spacing={1} sx={{ width: '100%' }}>
          {([
            { key: 'hours' as const, label: t('时'), max: undefined, step: 1, p: spanParts.hours },
            { key: 'minutes' as const, label: t('分'), max: 59, step: 1, p: spanParts.minutes },
            { key: 'seconds' as const, label: t('秒'), max: 59, step: 0.001, p: spanParts.seconds },
          ]).map((part) => (
            <TextField
              key={part.key}
              type="number"
              size={size}
              label={part.label}
              value={part.p}
              onChange={(e) => onSpanChange(part.key, e.target.value)}
              slotProps={{ htmlInput: { min: 0, max: part.max, step: part.step } }}
            />
          ))}
        </Stack>
      );

    case 'switch':
      if (mode === 'search') {
        return (
          <FormControl fullWidth size={size}>
            <InputLabel shrink id={`${selectId}-bool`}>{text}</InputLabel>
            <Select
              notched
              displayEmpty
              labelId={`${selectId}-bool`}
              id={`${selectId}-bool-select`}
              value={value === true || value === 'true' ? 'true' : value === false || value === 'false' ? 'false' : ''}
              label={text}
              onChange={(e) => {
                const raw = String(e.target.value);
                onChange(raw === '' ? '' : raw === 'true');
              }}
            >
              <MenuItem value="">{t('全部')}</MenuItem>
              <MenuItem value="true">{t('是')}</MenuItem>
              <MenuItem value="false">{t('否')}</MenuItem>
            </Select>
          </FormControl>
        );
      }
      return (
        <FormControlLabel
          control={<Switch checked={!!value} onChange={(_, v) => onChange(v)} disabled={isFieldDisabled(field)} />}
          label={text}
        />
      );

    case 'select':
    case 'lov':
    case 'lovMulti':
    case 'mapSelect': {
      const multiple = widget === 'lovMulti' || !!wprops?.multiple;
      return (
        <FormControl fullWidth size={size}>
          <InputLabel shrink id={`${selectId}-select-label`}>{text}</InputLabel>
          <Select
            multiple={multiple}
            notched
            displayEmpty
            labelId={`${selectId}-select-label`}
            id={`${selectId}-select`}
            value={multiple ? toMultiArray(value) : value == null ? '' : String(value)}
            label={text}
            onChange={(e) => {
              const raw = e.target.value as string | string[];
              if (!multiple) {
                onChange(raw ?? '');
                return;
              }
              const array = Array.isArray(raw) ? raw : toMultiArray(raw);
              onChange(array.join(','));
            }}
          >
            {!multiple && <MenuItem value="">{mode === 'search' ? t('全部') : t('请选择')}</MenuItem>}
            {optionList.map(([k, v]) => (
              <MenuItem key={k} value={k}>{v}</MenuItem>
            ))}
          </Select>
        </FormControl>
      );
    }

    case 'number':
    case 'mapInput':
      return (
        <TextField
          {...commonProps}
          type="number"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          slotProps={{ htmlInput: { step: wprops?.precision ? 10 ** -(Number(wprops.precision) || 0) : 1 } }}
        />
      );

    case 'datetime':
      return (
        <TextField {...commonProps} type="datetime-local" slotProps={{ inputLabel: { shrink: true } }} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      );

    case 'date':
      return (
        <TextField {...commonProps} type="date" slotProps={{ inputLabel: { shrink: true } }} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      );

    case 'time':
      return (
        <TextField {...commonProps} type="time" slotProps={{ inputLabel: { shrink: true } }} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      );

    case 'textarea':
      return (
        <TextField {...commonProps} multiline rows={4} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      );

    case 'password':
      return (
        <TextField {...commonProps} type="password" autoComplete="new-password" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      );

    case 'email':
      return (
        <TextField {...commonProps} type="email" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      );

    case 'phone':
      return (
        <TextField {...commonProps} type="tel" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      );

    case 'url':
      return (
        <TextField {...commonProps} type="url" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      );

    case 'color':
      return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, width: '100%' }}>
          <Box sx={{ width: 24, height: 24, borderRadius: 1, border: '1px solid rgba(0,0,0,0.24)', bgcolor: value || '#000000' }} />
          <TextField {...commonProps} value={value ?? ''} placeholder={t('颜色值，如 #1976d2')} onChange={(e) => onChange(e.target.value)} />
        </Box>
      );

    case 'image':
    case 'file':
      return (
        <AttachmentField
          value={value ?? ''}
          onChange={onChange}
          type={context?.type}
          recordId={context?.recordId}
          label={text}
          kind={widget === 'image' ? 'image' : 'file'}
          multiple={!!field.multiple}
          disabled={isFieldDisabled(field)}
          required={field.required}
          description={error || field.description}
        />
      );

    case 'icon': {
      const Icon = resolveMenuIcon(String(value ?? ''));
      const suggestions = [
        'dashboard', 'table', 'user', 'role', 'menu', 'setting', 'chart', 'calendar',
        'file', 'folder', 'lock', 'key', 'bell', 'chat', 'database', 'business',
        'globe', 'book', 'security', 'task',
      ];
      return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, width: '100%' }}>
          <Box
            onClick={(event) => !field.readOnly && setIconAnchor(event.currentTarget)}
            sx={{
              width: 36, height: 36, display: 'grid', placeItems: 'center',
              border: 1, borderColor: 'divider', borderRadius: 1,
              cursor: field.readOnly ? 'default' : 'pointer',
            }}
          >
            <Icon fontSize="small" />
          </Box>
          <TextField {...commonProps} value={value ?? ''} placeholder="fa-table" onChange={(e) => onChange(e.target.value)} />
          <Popover
            open={!!iconAnchor}
            anchorEl={iconAnchor}
            onClose={() => setIconAnchor(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
          >
            <Box sx={{ p: 1, display: 'grid', gridTemplateColumns: 'repeat(5, 40px)', gap: 0.5 }}>
              {suggestions.map((name) => {
                const OptionIcon = resolveMenuIcon(name);
                return (
                  <Tooltip key={name} title={name}>
                    <Button
                      size="small"
                      sx={{ minWidth: 36, p: 0.5 }}
                      onClick={() => {
                        onChange(name);
                        setIconAnchor(null);
                      }}
                    >
                      <OptionIcon fontSize="small" />
                    </Button>
                  </Tooltip>
                );
              })}
            </Box>
          </Popover>
        </Box>
      );
    }

    case 'markdown':
      return (
        <Box sx={{ width: '100%' }}>
          <TextField
            {...commonProps}
            multiline
            rows={8}
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value)}
            slotProps={{ input: { sx: { fontFamily: 'monospace' } } }}
          />
          <Button size="small" onClick={() => setPreview((v) => !v)}>
            {preview ? t('关闭') : t('预览')}
          </Button>
          {preview ? (
            <Box
              sx={{ mt: 1, p: 1.5, border: 1, borderColor: 'divider', borderRadius: 1, '& table': { borderCollapse: 'collapse' }, '& td, & th': { border: 1, borderColor: 'divider', px: 1 } }}
              dangerouslySetInnerHTML={{ __html: renderMarkdown(String(value ?? '')) }}
            />
          ) : null}
        </Box>
      );

    case 'html':
      return (
        <Box sx={{ width: '100%' }}>
          <TextField
            {...commonProps}
            multiline
            rows={8}
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value)}
            slotProps={{ input: { sx: { fontFamily: 'monospace' } } }}
          />
          <Button size="small" onClick={() => setPreview((v) => !v)}>
            {preview ? t('关闭') : t('预览')}
          </Button>
          {preview ? (
            <Box
              component="iframe"
              title="html-preview"
              sandbox=""
              srcDoc={String(value ?? '')}
              sx={{ mt: 1, width: '100%', height: 240, border: 1, borderColor: 'divider', borderRadius: 1, bgcolor: 'background.paper' }}
            />
          ) : null}
        </Box>
      );

    case 'json':
      return (
        <Box sx={{ width: '100%' }}>
          <TextField
            {...commonProps}
            multiline
            rows={8}
            value={value ?? ''}
            error={!!jsonError}
            helperText={jsonError || field.description}
            onChange={(e) => onChange(e.target.value)}
            slotProps={{ input: { sx: { fontFamily: 'monospace' } } }}
          />
          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              disabled={!value || !!jsonError}
              onClick={() => onChange(formatJsonText(value))}
            >
              {t('格式化')}
            </Button>
            <Button
              size="small"
              disabled={!value || !!jsonError}
              onClick={() => onChange(compactJsonText(value))}
            >
              {t('压缩')}
            </Button>
          </Stack>
        </Box>
      );

    case 'code':
      return (
        <TextField {...commonProps} multiline rows={8} value={value ?? ''} onChange={(e) => onChange(e.target.value)}
          slotProps={{ input: { sx: { fontFamily: 'monospace' } } }}
        />
      );

    case 'readonly':
      return (
        <Box sx={{ width: '100%' }}>
          <Typography variant="caption" color="text.secondary">{text}</Typography>
          <Typography variant="body2">{value ?? '-'}</Typography>
          {field.description ? (
            <Typography variant="caption" color="text.secondary">{field.description}</Typography>
          ) : null}
        </Box>
      );

    case 'link':
      return (
        <TextField {...commonProps} type="url" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      );

    default:
      return (
        <TextField {...commonProps} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      );
  }
}
