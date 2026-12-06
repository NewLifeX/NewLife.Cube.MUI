/**
 * 配置页（ConfigController<T>）
 *
 * 后端接口：GET `{type}` 返回配置对象；PUT `{type}` 保存；GET `{type}/meta` 的字段在 editForm。
 * 按字段 Category 分组，每行一个配置项（标签 + 控件 + 说明）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Stack,
  Tab,
  Tabs,
  Typography,
} from '@mui/material';
import type { DataField, FieldMapping } from '@newlifex/cube';
import { getFieldValue, mapValueKey, resolveWidgets, validateRequiredFields } from '@newlifex/cube';
import api from '@/api';
import FieldInput from '@/components/FieldInput';
import { notify } from '@/stores/notice';
import { t } from '@/i18n';
import { coerceConfigFormValues } from '@/utils/form';

export default function ConfigPage({ type }: { type: string }) {
  const [fields, setFields] = useState<FieldMapping[]>([]);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.all([api.page.getPage(type).catch(() => null), api.client.get(type).catch(() => null)])
      .then(([metaRes, objectRes]) => {
        if (cancelled) return;
        const list = (metaRes?.data?.editForm ?? metaRes?.data?.addForm ?? []) as DataField[];
        if (!list.length) {
          setError(t('无法获取配置字段，请确认该页面为配置控制器'));
          return;
        }
        const mappings = resolveWidgets(list).filter((item) => !item.field.primaryKey && (!item.field.readOnly || !!item.field.mapField));
        setFields(mappings);
        const values =
          ((objectRes?.data as { data?: Record<string, unknown> } | undefined)?.data ??
            (objectRes?.data as Record<string, unknown> | undefined)) ??
          {};
        const normalized: Record<string, unknown> = {};
        for (const item of mappings) {
          const key = mapValueKey(item.field);
          const value = getFieldValue(values, key);
          if (value === 'true') normalized[key] = true;
          else if (value === 'false') normalized[key] = false;
          else if (value !== undefined) normalized[key] = value;
          // 映射显示名只用于回显，提交前会移除
          if (key !== item.field.name) {
            const label = getFieldValue(values, item.field.name);
            if (label !== undefined) normalized[item.field.name] = label;
          }
        }
        setForm(normalized);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [type]);

  const groups = useMemo(() => {
    const map = new Map<string, FieldMapping[]>();
    for (const field of fields) {
      const key = field.field.category || t('常规');
      map.set(key, [...(map.get(key) ?? []), field]);
    }
    return [...map.entries()];
  }, [fields]);

  const save = useCallback(async () => {
    const invalid = validateRequiredFields(fields, form);
    if (invalid.length) {
      notify.error(invalid.map((item) => item.message).join('；'));
      return;
    }
    const normalized = coerceConfigFormValues(fields, form);
    if (normalized.errors.length) {
      notify.error(normalized.errors.map((item) => item.message).join('；'));
      return;
    }
    setSaving(true);
    try {
      await api.client.put(type, normalized.values);
      notify.success(t('保存成功'));
    } catch (err) {
      notify.error((err as Error)?.message || t('保存失败'));
    } finally {
      setSaving(false);
    }
  }, [fields, form, type]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (error) return <Alert severity="warning">{error}</Alert>;

  const current = groups[tab]?.[1] ?? [];

  return (
    <Card>
      <CardContent>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
          <Typography variant="subtitle1">{t('保存设置')}</Typography>
          <Button variant="contained" disabled={saving} onClick={() => void save()}>
            {t('保存')}
          </Button>
        </Box>
        <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ mb: 2 }} variant="scrollable">
          {groups.map(([category]) => (
            <Tab key={category} label={category} />
          ))}
        </Tabs>
        <Stack spacing={2}>
          {current.map((mapping) => {
            const field = mapping.field;
            const valueKey = mapValueKey(field);
            return (
            <Box key={field.name} sx={{ display: 'flex', gap: 2, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <Box sx={{ width: { xs: '100%', md: 220 }, pt: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {field.displayName || field.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {field.name}
                </Typography>
              </Box>
              <Box sx={{ flex: 1, minWidth: 260 }}>
                <FieldInput
                  mapping={mapping}
                  value={form[valueKey] ?? ''}
                  onChange={(value) => setForm((prev) => {
                    const next = { ...prev, [valueKey]: value };
                    if (valueKey !== field.name) delete next[field.name];
                    return next;
                  })}
                  fallbackLabel={valueKey !== field.name ? String(form[field.name] ?? '') : undefined}
                />
              </Box>
              {field.description ? (
                <Typography variant="caption" color="text.secondary" sx={{ width: { xs: '100%', md: 260 }, pt: 1 }}>
                  {field.description}
                </Typography>
              ) : null}
            </Box>
          );
          })}
        </Stack>
        <Box sx={{ mt: 2 }}>
          <Button variant="contained" disabled={saving} onClick={() => void save()}>
            {t('保存')}
          </Button>
        </Box>
      </CardContent>
    </Card>
  );
}
