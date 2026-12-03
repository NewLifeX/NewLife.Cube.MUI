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
import { getFieldValue, resolveWidgets, validateRequiredFields } from '@newlifex/cube';
import api from '@/api';
import FieldInput from '@/components/FieldInput';
import { notify } from '@/stores/notice';
import { t } from '@/i18n';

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
        const mappings = resolveWidgets(list).filter((item) => !item.field.primaryKey && !item.field.readOnly);
        setFields(mappings);
        const values =
          ((objectRes?.data as { data?: Record<string, unknown> } | undefined)?.data ??
            (objectRes?.data as Record<string, unknown> | undefined)) ??
          {};
        const normalized: Record<string, unknown> = {};
        for (const item of mappings) {
          const value = getFieldValue(values, item.field.name);
          if (value === 'true') normalized[item.field.name] = true;
          else if (value === 'false') normalized[item.field.name] = false;
          else if (value !== undefined) normalized[item.field.name] = value;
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
    setSaving(true);
    try {
      await api.client.put(type, form);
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
          {current.map((field) => (
            <Box key={field.field.name} sx={{ display: 'flex', gap: 2, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <Box sx={{ width: { xs: '100%', md: 220 }, pt: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {field.field.displayName || field.field.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {field.field.name}
                </Typography>
              </Box>
              <Box sx={{ flex: 1, minWidth: 260 }}>
                <FieldInput
                  mapping={field}
                  value={form[field.field.name] ?? ''}
                  onChange={(value) => setForm((prev) => ({ ...prev, [field.field.name]: value }))}
                />
              </Box>
              {field.field.description ? (
                <Typography variant="caption" color="text.secondary" sx={{ width: { xs: '100%', md: 260 }, pt: 1 }}>
                  {field.field.description}
                </Typography>
              ) : null}
            </Box>
          ))}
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
