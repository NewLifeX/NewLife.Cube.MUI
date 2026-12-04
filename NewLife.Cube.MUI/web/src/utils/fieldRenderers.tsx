/**
 * 字段渲染器注册表（C-13）
 *
 * `/meta` 的 `field.view` 指向控制器 View/ItemView 的渲染器名；皮肤按名注册实现。
 * 未注册的渲染器回退默认单元格格式，保证后端新增渲染器不会白屏。
 */
import type { ReactNode } from 'react';
import { Avatar, Box, Chip, LinearProgress, Stack, Typography } from '@mui/material';
import type { DataField } from '@newlifex/cube';
import { resolveMenuIcon } from '@/utils/icon';
import { formatFieldValue } from '@/utils/format';
import { t } from '@/i18n';

export type FieldRenderer = (value: unknown, field: DataField, row: Record<string, unknown>) => ReactNode;

const renderers = new Map<string, FieldRenderer>();

/** 注册字段渲染器（同名覆盖） */
export function registerFieldRenderer(name: string, renderer: FieldRenderer): void {
  renderers.set(name.toLowerCase(), renderer);
}

/** 取字段渲染器 */
export function getFieldRenderer(name?: string | null): FieldRenderer | null {
  if (!name) return null;
  return renderers.get(name.toLowerCase()) ?? null;
}

/** 清空注册表（测试用） */
export function clearFieldRenderers(): void {
  renderers.clear();
}

const isTruthy = (value: unknown) => value === true || value === 'true' || value === 1;

registerFieldRenderer('bool', (value) => (
  <Chip size="small" label={isTruthy(value) ? t('是') : t('否')} color={isTruthy(value) ? 'success' : 'default'} />
));

registerFieldRenderer('badge', (value, field) => (
  <Chip size="small" variant="outlined" label={formatFieldValue(value, field) || '—'} />
));

registerFieldRenderer('tags', (value) => {
  const list = Array.isArray(value) ? value.map(String) : String(value ?? '').split(',').filter(Boolean);
  if (!list.length) return '—';
  return (
    <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap' }}>
      {list.map((item, index) => (
        <Chip key={`${item}-${index}`} size="small" label={item} sx={{ height: 20 }} />
      ))}
    </Stack>
  );
});

registerFieldRenderer('avatar', (value) => (
  <Avatar src={String(value ?? '')} sx={{ width: 28, height: 28 }} />
));

registerFieldRenderer('progress', (value) => {
  const num = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 120 }}>
      <LinearProgress variant="determinate" value={num} sx={{ flex: 1, height: 6, borderRadius: 3 }} />
      <Typography variant="caption">{num}%</Typography>
    </Box>
  );
});

registerFieldRenderer('money', (value, field) => formatFieldValue(value, field));

registerFieldRenderer('link', (value) => {
  const href = String(value ?? '');
  if (!href) return '—';
  return (
    <Box component="a" href={href} target="_blank" rel="noopener noreferrer" sx={{ color: 'primary.main' }}>
      {href}
    </Box>
  );
});

registerFieldRenderer('color', (value) => {
  const color = String(value ?? '');
  if (!color) return '—';
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
      <Box sx={{ width: 16, height: 16, borderRadius: 0.5, bgcolor: color, border: 1, borderColor: 'divider' }} />
      <Typography variant="body2">{color}</Typography>
    </Box>
  );
});

registerFieldRenderer('icon', (value) => {
  const Icon = resolveMenuIcon(String(value ?? ''));
  return <Icon fontSize="small" />;
});
