/**
 * 消息中心（F-01 ~ F-04）
 *
 * 分类/已读/时间/关键字筛选，标记已读、全部已读、处理、删除，通知偏好与移动端推送设备注册。
 * 实时消息由 Layout 的 SSE 推入铃铛；本页加载时刷新一次列表。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Pagination,
  Select,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import DoneIcon from '@mui/icons-material/Done';
import MarkEmailReadIcon from '@mui/icons-material/MarkEmailRead';
import notifyApi, { type NotifyItem, type NotifyPreference } from '@/api/notify';
import { useConfirm } from '@/components/ConfirmProvider';
import { t } from '@/i18n';
import { notify } from '@/stores/notice';
import { useNotifyStore } from '@/stores/notifications';
import {
  buildNotifyQuery,
  categoryLabel,
  channelLabel,
  NOTIFY_CATEGORIES,
  NOTIFY_CHANNELS,
  summarize,
} from '@/utils/notify';
import { formatDate } from '@/utils/format';

const DEVICE_KEY = 'cube-push-token';

type TabKey = 'all' | 'unread' | 'preferences' | 'devices';

export default function NotifyCenter() {
  const [params, setParams] = useSearchParams();
  const confirm = useConfirm();
  const rawTab = params.get('tab');
  const tab: TabKey = rawTab === 'unread' || rawTab === 'preferences' || rawTab === 'devices' ? rawTab : 'all';
  const markAllRead = useNotifyStore((state) => state.markAllRead);
  const streamState = useNotifyStore((state) => state.streamState);

  const [category, setCategory] = useState('');
  const [key, setKey] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<NotifyItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<NotifyItem | null>(null);

  const [preferences, setPreferences] = useState<NotifyPreference[]>([]);
  const [prefLoading, setPrefLoading] = useState(false);
  const [prefSaving, setPrefSaving] = useState(false);

  const [deviceToken, setDeviceToken] = useState(() => localStorage.getItem(DEVICE_KEY) ?? '');
  const [platform, setPlatform] = useState('web');
  const [deviceBusy, setDeviceBusy] = useState(false);

  const setTab = (value: TabKey) => {
    const next = new URLSearchParams(params);
    if (value === 'all') next.delete('tab');
    else next.set('tab', value);
    setParams(next, { replace: true });
  };

  const load = useCallback(async () => {
    if (tab === 'preferences' || tab === 'devices') return;
    setLoading(true);
    setError('');
    try {
      const result = await notifyApi.list(
        buildNotifyQuery({
          category,
          read: tab === 'unread' ? false : undefined,
          key,
          start,
          end,
          pageIndex: page,
          pageSize: 20,
        }),
      );
      setItems(result.items);
      setTotal(result.totalCount);
      if (!selected && result.items.length) setSelected(result.items[0]);
    } catch (err) {
      setError((err as Error)?.message || t('加载失败'));
    } finally {
      setLoading(false);
    }
    // selected 不作为依赖，避免选中后重复请求
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, category, key, start, end, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadPreferences = useCallback(async () => {
    setPrefLoading(true);
    try {
      setPreferences(await notifyApi.preferences());
    } catch (err) {
      notify.error((err as Error)?.message || t('加载失败'));
    } finally {
      setPrefLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'preferences') void loadPreferences();
  }, [tab, loadPreferences]);

  const filtered = useMemo(
    () => (tab === 'unread' ? items.filter((item) => !item.read) : items),
    [items, tab],
  );

  const markOne = async (item: NotifyItem) => {
    try {
      await notifyApi.read(item.id, item.bizId);
      setItems((list) => list.map((x) => (x.id === item.id ? { ...x, read: true } : x)));
      setSelected((current) => (current?.id === item.id ? { ...current, read: true } : current));
      await useNotifyStore.getState().refresh();
    } catch (err) {
      notify.error((err as Error)?.message || t('操作失败'));
    }
  };

  const handleOne = async (item: NotifyItem) => {
    if (!item.bizId) return;
    try {
      await notifyApi.handle(item.bizId);
      setItems((list) => list.map((x) => (x.id === item.id ? { ...x, handled: true } : x)));
      setSelected((current) => (current?.id === item.id ? { ...current, handled: true } : current));
      notify.success(t('处理完成'));
    } catch (err) {
      notify.error((err as Error)?.message || t('操作失败'));
    }
  };

  const removeOne = async (item: NotifyItem) => {
    const ok = await confirm({
      title: t('删除通知'),
      content: summarize(item.content, 80) || item.title,
      okText: t('删除'),
      danger: true,
    });
    if (!ok) return;
    try {
      await notifyApi.remove(item.id);
      setItems((list) => list.filter((x) => x.id !== item.id));
      if (selected?.id === item.id) setSelected(null);
      notify.success(t('删除成功'));
      await useNotifyStore.getState().refresh();
    } catch (err) {
      notify.error((err as Error)?.message || t('删除失败'));
    }
  };

  const readAll = async () => {
    try {
      await markAllRead();
      setItems((list) => list.map((item) => ({ ...item, read: true })));
      notify.success(t('操作成功'));
    } catch (err) {
      notify.error((err as Error)?.message || t('操作失败'));
    }
  };

  const toggleChannel = (categoryName: string, channel: string) => {
    setPreferences((list) =>
      list.map((item) =>
        item.category === categoryName
          ? {
              ...item,
              channels: item.channels.includes(channel)
                ? item.channels.filter((value) => value !== channel)
                : [...item.channels, channel],
            }
          : item,
      ),
    );
  };

  const savePreferences = async () => {
    setPrefSaving(true);
    try {
      await Promise.all(preferences.map((item) => notifyApi.savePreferences(item.category, item.channels)));
      notify.success(t('保存成功'));
    } catch (err) {
      notify.error((err as Error)?.message || t('保存失败'));
    } finally {
      setPrefSaving(false);
    }
  };

  const registerDevice = async () => {
    if (!deviceToken.trim()) {
      notify.warning(t('请输入'));
      return;
    }
    setDeviceBusy(true);
    try {
      await notifyApi.registerDevice(deviceToken.trim(), platform);
      localStorage.setItem(DEVICE_KEY, deviceToken.trim());
      notify.success(t('设备已注册'));
    } catch (err) {
      notify.error((err as Error)?.message || t('操作失败'));
    } finally {
      setDeviceBusy(false);
    }
  };

  const unregisterDevice = async () => {
    if (!deviceToken.trim()) return;
    setDeviceBusy(true);
    try {
      await notifyApi.unregisterDevice(deviceToken.trim());
      localStorage.removeItem(DEVICE_KEY);
      notify.success(t('设备已注销'));
    } catch (err) {
      notify.error((err as Error)?.message || t('操作失败'));
    } finally {
      setDeviceBusy(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 1200, mx: 'auto' }}>
      <Card>
        <CardContent>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1 }}>
            <Typography variant="h6" sx={{ flex: 1 }}>
              {t('消息通知')}
            </Typography>
            <Chip
              size="small"
              color={streamState === 'open' ? 'success' : streamState === 'polling' ? 'warning' : 'default'}
              label={streamState === 'open' ? t('在线') : streamState === 'polling' ? t('轮询') : t('离线')}
            />
            {tab !== 'preferences' && tab !== 'devices' ? (
              <Button size="small" startIcon={<DoneAllIcon />} onClick={() => void readAll()}>
                {t('全部已读')}
              </Button>
            ) : null}
          </Box>

          <Tabs value={tab} onChange={(_, value: TabKey) => setTab(value)} variant="scrollable" sx={{ mb: 2 }}>
            <Tab value="all" label={t('全部')} />
            <Tab value="unread" label={t('未读')} />
            <Tab value="preferences" label={t('通知偏好')} />
            <Tab value="devices" label={t('推送设备')} />
          </Tabs>

          {tab === 'preferences' ? (
            prefLoading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                <CircularProgress />
              </Box>
            ) : (
              <Stack spacing={1.5}>
                {preferences.map((item) => (
                  <Box key={item.category} sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                    <Typography variant="body2" sx={{ width: 120, fontWeight: 600 }}>
                      {t(categoryLabel(item.category))}
                    </Typography>
                    <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
                      {NOTIFY_CHANNELS.map((channel) => (
                        <FormControlLabel
                          key={channel}
                          control={
                            <Switch
                              size="small"
                              checked={item.channels.includes(channel)}
                              onChange={() => toggleChannel(item.category, channel)}
                            />
                          }
                          label={t(channelLabel(channel))}
                        />
                      ))}
                    </Stack>
                  </Box>
                ))}
                <Box>
                  <Button variant="contained" disabled={prefSaving} onClick={() => void savePreferences()}>
                    {t('保存偏好')}
                  </Button>
                </Box>
              </Stack>
            )
          ) : tab === 'devices' ? (
            <Stack spacing={2} sx={{ maxWidth: 520 }}>
              <Alert severity="info">{t('注册本机推送')}</Alert>
              <TextField
                label={t('推送设备')}
                value={deviceToken}
                onChange={(event) => setDeviceToken(event.target.value)}
                helperText={t('设备令牌')}
              />
              <FormControl fullWidth size="small">
                <InputLabel>{t('类型')}</InputLabel>
                <Select value={platform} label={t('类型')} onChange={(event) => setPlatform(event.target.value)}>
                  <MenuItem value="web">Web</MenuItem>
                  <MenuItem value="android">Android</MenuItem>
                  <MenuItem value="ios">iOS</MenuItem>
                </Select>
              </FormControl>
              <Stack direction="row" spacing={1}>
                <Button variant="contained" disabled={deviceBusy} onClick={() => void registerDevice()}>
                  {t('注册本机推送')}
                </Button>
                <Button color="error" variant="outlined" disabled={deviceBusy} onClick={() => void unregisterDevice()}>
                  {t('注销本机推送')}
                </Button>
              </Stack>
            </Stack>
          ) : (
            <>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2, flexWrap: 'wrap' }}>
                <FormControl size="small" sx={{ minWidth: 150 }}>
                  <InputLabel>{t('通知分类')}</InputLabel>
                  <Select value={category} label={t('通知分类')} onChange={(event) => setCategory(event.target.value)}>
                    <MenuItem value="">{t('全部')}</MenuItem>
                    {NOTIFY_CATEGORIES.map((item) => (
                      <MenuItem key={item} value={item}>
                        {t(categoryLabel(item))}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField
                  size="small"
                  label={t('搜索')}
                  value={key}
                  onChange={(event) => setKey(event.target.value)}
                  sx={{ minWidth: 200 }}
                />
                <TextField
                  size="small"
                  type="date"
                  label={t('时间')}
                  value={start}
                  onChange={(event) => setStart(event.target.value)}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
                <TextField
                  size="small"
                  type="date"
                  value={end}
                  onChange={(event) => setEnd(event.target.value)}
                  slotProps={{ inputLabel: { shrink: true, sx: { display: 'none' } } }}
                />
                <Button onClick={() => void load()}>{t('刷新')}</Button>
              </Stack>

              {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}

              {loading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                  <CircularProgress />
                </Box>
              ) : filtered.length ? (
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '360px 1fr' }, gap: 2 }}>
                  <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, maxHeight: 520, overflowY: 'auto' }}>
                    {filtered.map((item) => (
                      <Box
                        key={item.id}
                        onClick={() => {
                          setSelected(item);
                          if (!item.read) void markOne(item);
                        }}
                        sx={{
                          px: 1.5,
                          py: 1,
                          borderBottom: 1,
                          borderColor: 'divider',
                          cursor: 'pointer',
                          bgcolor: selected?.id === item.id ? 'action.selected' : item.read ? 'transparent' : 'action.hover',
                        }}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          {!item.read ? <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'primary.main' }} /> : null}
                          <Typography variant="body2" sx={{ fontWeight: item.read ? 400 : 600, flex: 1 }} noWrap>
                            {item.title || t('新消息')}
                          </Typography>
                          <Chip size="small" variant="outlined" label={t(categoryLabel(item.category))} sx={{ height: 18, fontSize: 11 }} />
                        </Box>
                        <Typography variant="caption" color="text.secondary" noWrap component="div">
                          {summarize(item.content, 40)}
                        </Typography>
                        <Typography variant="caption" color="text.disabled">
                          {formatDate(item.createTime)}
                        </Typography>
                      </Box>
                    ))}
                  </Box>
                  <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 2, minHeight: 260 }}>
                    {selected ? (
                      <>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                          <Typography variant="subtitle1" sx={{ flex: 1 }}>
                            {selected.title || t('通知详情')}
                          </Typography>
                          {selected.handled ? <Chip size="small" color="success" label={t('处理完成')} /> : null}
                          <Tooltip title={t('标记已读')}>
                            <span>
                              <Button size="small" startIcon={<MarkEmailReadIcon />} disabled={selected.read} onClick={() => void markOne(selected)}>
                                {t('已读')}
                              </Button>
                            </span>
                          </Tooltip>
                          {selected.bizId ? (
                            <Button size="small" startIcon={<DoneIcon />} disabled={selected.handled} onClick={() => void handleOne(selected)}>
                              {t('处理')}
                            </Button>
                          ) : null}
                          <Button size="small" color="error" startIcon={<DeleteOutlineIcon />} onClick={() => void removeOne(selected)}>
                            {t('删除')}
                          </Button>
                        </Box>
                        <Divider sx={{ my: 1 }} />
                        <Typography variant="caption" color="text.secondary">
                          {formatDate(selected.createTime)} · {t(categoryLabel(selected.category))}
                        </Typography>
                        <Typography variant="body2" sx={{ mt: 1, whiteSpace: 'pre-wrap' }}>
                          {selected.content || '—'}
                        </Typography>
                        {selected.link ? (
                          <Button sx={{ mt: 2 }} variant="outlined" href={selected.link} target={/^https?:/i.test(selected.link) ? '_blank' : '_self'}>
                            {t('打开')}
                          </Button>
                        ) : null}
                      </>
                    ) : (
                      <Box sx={{ py: 8, textAlign: 'center', color: 'text.secondary' }}>{t('暂无通知')}</Box>
                    )}
                  </Box>
                </Box>
              ) : (
                <Alert severity="info">{t('暂无通知')}</Alert>
              )}

              {total > 20 ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
                  <Pagination count={Math.ceil(total / 20)} page={page} onChange={(_, value) => setPage(value)} />
                </Box>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}
