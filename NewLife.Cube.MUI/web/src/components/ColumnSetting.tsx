/**
 * 列设置（显隐 + 顺序 + 恢复默认）
 *
 * 保存后由页面先应用本地偏好、再异步同步到服务端用户配置，无需重新拉取元数据。
 */
import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Checkbox,
  Divider,
  FormControlLabel,
  IconButton,
  Popover,
  Tooltip,
  Typography,
} from '@mui/material';
import SettingsIcon from '@mui/icons-material/Settings';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import type { FieldMapping } from '@newlifex/cube';
import { resetColumnPrefs, saveColumnPrefs, type ColumnPrefs } from '@/utils/columnPrefs';
import { notify } from '@/stores/notice';
import { t } from '@/i18n';

export interface ColumnSettingProps {
  /** 页面路径，如 /Admin/User */
  type: string;
  /** 参与配置的全部列（已按当前偏好排序） */
  allFields: FieldMapping[];
  /** 当前可见列名 */
  visibleFields: string[];
  /** 保存/恢复默认后回调 */
  onSaved: () => void;
}

export default function ColumnSetting({ type, allFields, visibleFields, onSaved }: ColumnSettingProps) {
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const [order, setOrder] = useState<string[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [pinned, setPinned] = useState<Record<string, 'left' | 'right'>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!anchor) return;
    const names = allFields.map((field) => field.field.name);
    setOrder(names);
    const visible = new Set(visibleFields);
    setHidden(names.filter((name) => !visible.has(name)));
  }, [anchor, allFields, visibleFields]);

  const togglePin = (name: string, side: 'left' | 'right') => {
    setPinned((prev) => {
      const next = { ...prev };
      if (next[name] === side) delete next[name];
      else next[name] = side;
      return next;
    });
  };

  const labelOf = (name: string) =>
    allFields.find((field) => field.field.name === name)?.field.displayName || name;

  const toggle = (name: string) => {
    setHidden((prev) => (prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]));
  };

  const move = (name: string, delta: -1 | 1) => {
    setOrder((prev) => {
      const index = prev.indexOf(name);
      const target = index + delta;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const persist = async (prefs: ColumnPrefs) => {
    setSaving(true);
    const synced = await saveColumnPrefs(type, prefs);
    setSaving(false);
    notify.success(synced ? t('列设置已保存') : t('已保存到本机（服务端同步失败）'));
    setAnchor(null);
    onSaved();
  };

  const reset = async () => {
    setSaving(true);
    await resetColumnPrefs(type);
    setSaving(false);
    notify.success(t('已恢复默认列设置'));
    setAnchor(null);
    onSaved();
  };

  return (
    <>
      <Tooltip title={t('列设置')}>
        <IconButton aria-label={t('列设置')} onClick={(e) => setAnchor(e.currentTarget)}>
          <SettingsIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Box sx={{ width: 380, p: 1.5 }}>
          <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
            {t('列设置')}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {t('勾选显示的列，可调整顺序')}
          </Typography>
          <Box sx={{ maxHeight: 'min(60vh, 480px)', overflowY: 'auto', mt: 1, pr: 0.5 }}>
            {order.map((name, index) => (
              <Box key={name} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <FormControlLabel
                  sx={{ flex: 1, minWidth: 0, mr: 0 }}
                  control={<Checkbox size="small" checked={!hidden.includes(name)} onChange={() => toggle(name)} />}
                  label={
                    <Typography variant="body2" noWrap title={labelOf(name)}>
                      {labelOf(name)}
                    </Typography>
                  }
                />
                <IconButton size="small" aria-label={t('上移')} disabled={index === 0} onClick={() => move(name, -1)}>
                  <ArrowUpwardIcon fontSize="inherit" />
                </IconButton>
                <IconButton
                  size="small"
                  aria-label={t('下移')}
                  disabled={index === order.length - 1}
                  onClick={() => move(name, 1)}
                >
                  <ArrowDownwardIcon fontSize="inherit" />
                </IconButton>
                <Tooltip title={t('固定左侧')}>
                  <IconButton size="small" color={pinned[name] === 'left' ? 'primary' : 'default'} onClick={() => togglePin(name, 'left')}>
                    <ChevronLeftIcon fontSize="inherit" />
                  </IconButton>
                </Tooltip>
                <Tooltip title={t('固定右侧')}>
                  <IconButton size="small" color={pinned[name] === 'right' ? 'primary' : 'default'} onClick={() => togglePin(name, 'right')}>
                    <ChevronRightIcon fontSize="inherit" />
                  </IconButton>
                </Tooltip>
              </Box>
            ))}
          </Box>
          <Divider sx={{ my: 1 }} />
          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
            <Button size="small" disabled={saving} onClick={() => void reset()}>
              {t('恢复默认')}
            </Button>
            <Button size="small" variant="contained" disabled={saving} onClick={() => void persist({ order, hidden, pinned })}>
              {t('保存')}
            </Button>
          </Box>
        </Box>
      </Popover>
    </>
  );
}
