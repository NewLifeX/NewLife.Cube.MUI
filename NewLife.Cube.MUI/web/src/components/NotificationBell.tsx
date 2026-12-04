/**
 * 通知铃铛（F-01）
 *
 * 未读数徽标 + 最近消息 + 查看全部 + 全部已读；消息点击后按后端 `link` 跳转。
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Popover,
  Tooltip,
  Typography,
} from '@mui/material';
import NotificationsIcon from '@mui/icons-material/NotificationsOutlined';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import { t } from '@/i18n';
import { notify } from '@/stores/notice';
import { useNotifyStore } from '@/stores/notifications';
import { categoryLabel, summarize, unreadBadge } from '@/utils/notify';
import { formatDate } from '@/utils/format';

const STATE_COLOR: Record<string, string> = {
  open: 'success.main',
  connecting: 'warning.main',
  polling: 'info.main',
  closed: 'text.disabled',
};

export default function NotificationBell() {
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const count = useNotifyStore((state) => state.count);
  const recent = useNotifyStore((state) => state.recent);
  const loading = useNotifyStore((state) => state.loading);
  const streamState = useNotifyStore((state) => state.streamState);
  const refreshRecent = useNotifyStore((state) => state.refreshRecent);
  const markRead = useNotifyStore((state) => state.markRead);
  const markAllRead = useNotifyStore((state) => state.markAllRead);

  useEffect(() => {
    void refreshRecent(10);
    // 只在挂载时拉一次，后续由 SSE/轮询更新
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openPanel = (element: HTMLElement) => {
    setAnchor(element);
    void refreshRecent(10);
  };

  const onOpen = (item: (typeof recent)[number]) => {
    setAnchor(null);
    void markRead(item).catch(() => {});
    if (!item.link) return;
    if (/^https?:\/\//i.test(item.link)) window.open(item.link, '_blank', 'noopener');
    else navigate(item.link);
  };

  const onMarkAll = async () => {
    try {
      await markAllRead();
      notify.success(t('操作成功'));
    } catch (error) {
      notify.error((error as Error)?.message || t('操作失败'));
    }
  };

  return (
    <>
      <Tooltip title={`${t('通知')} · ${streamState === 'open' ? t('在线') : streamState === 'polling' ? t('实时连接已断开，已切换为轮询') : t('未读')}`}>
        <IconButton aria-label={t('通知')} onClick={(event) => openPanel(event.currentTarget)}>
          <Badge badgeContent={unreadBadge(count)} color="error" max={99}>
            <NotificationsIcon fontSize="small" />
          </Badge>
        </IconButton>
      </Tooltip>

      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { width: 380, maxWidth: '94vw' } } }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 1.25 }}>
          <Typography variant="subtitle2" sx={{ flex: 1 }}>
            {t('消息通知')}
          </Typography>
          <Tooltip title={t('实时连接')}>
            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: STATE_COLOR[streamState] ?? 'text.disabled' }} />
          </Tooltip>
          <Tooltip title={t('全部已读')}>
            <span>
              <IconButton size="small" disabled={!count || loading} onClick={() => void onMarkAll()}>
                <DoneAllIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        </Box>
        <Divider />
        {recent.length ? (
          <List dense disablePadding sx={{ maxHeight: 360, overflowY: 'auto' }}>
            {recent.map((item) => (
              <ListItemButton
                key={item.id}
                onClick={() => onOpen(item)}
                sx={{ alignItems: 'flex-start', gap: 1, bgcolor: item.read ? 'transparent' : 'action.hover' }}
              >
                <Box sx={{ width: 8, height: 8, borderRadius: '50%', mt: 1, bgcolor: item.read ? 'transparent' : 'primary.main', flexShrink: 0 }} />
                <ListItemText
                  slotProps={{ secondary: { component: 'div' } }}
                  primary={
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                      <Typography variant="body2" sx={{ fontWeight: item.read ? 400 : 600, flex: 1 }} noWrap>
                        {item.title || t('新消息')}
                      </Typography>
                      <Chip size="small" variant="outlined" label={t(categoryLabel(item.category))} sx={{ height: 18, fontSize: 11 }} />
                    </Box>
                  }
                  secondary={
                    <Box component="span" sx={{ display: 'block' }}>
                      <Typography variant="caption" color="text.secondary" component="span" sx={{ display: 'block' }}>
                        {summarize(item.content)}
                      </Typography>
                      <Typography variant="caption" color="text.disabled" component="span">
                        {formatDate(item.createTime)}
                      </Typography>
                    </Box>
                  }
                />
              </ListItemButton>
            ))}
          </List>
        ) : (
          <Box sx={{ py: 5, textAlign: 'center', color: 'text.secondary' }}>
            <NotificationsIcon sx={{ fontSize: 32, opacity: 0.4 }} />
            <Typography variant="body2">{t('暂无通知')}</Typography>
          </Box>
        )}
        <Divider />
        <Box sx={{ display: 'flex', justifyContent: 'space-between', px: 1.5, py: 0.75 }}>
          <Button
            size="small"
            onClick={() => {
              setAnchor(null);
              navigate('/notify');
            }}
          >
            {t('查看全部')}
          </Button>
          <Button
            size="small"
            onClick={() => {
              setAnchor(null);
              navigate('/notify?tab=preferences');
            }}
          >
            {t('通知偏好')}
          </Button>
        </Box>
      </Popover>
    </>
  );
}
