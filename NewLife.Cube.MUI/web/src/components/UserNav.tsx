/**
 * 用户导航（UserNav）
 *
 * 在本人账户与系统管理员查看用户两种上下文之间提供一条可横向滚动的单行导航。
 * 逻辑全部来自 utils/userNav.ts 的纯函数；本组件只负责渲染、焦点与溢出表现。
 */
import type { ComponentType } from 'react';
import { Box, Chip, Typography } from '@mui/material';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import {
  AdminPanelSettingsOutlined,
  ArticleOutlined,
  BadgeOutlined,
  BusinessOutlined,
  HistoryOutlined,
  LinkOutlined,
  NotificationsNoneOutlined,
  PersonOutlineRounded,
  ShieldOutlined,
  VpnKeyOutlined,
} from '@mui/icons-material';
import { useUserStore } from '@/stores/user';
import { resolveUserNav, type UserNavKey } from '@/utils/userNav';
import { t } from '@/i18n';

const NAV_ICONS: Record<UserNavKey, ComponentType<{ fontSize?: 'small' }>> = {
  profile: PersonOutlineRounded,
  security: ShieldOutlined,
  tenants: BusinessOutlined,
  detail: BadgeOutlined,
  connects: LinkOutlined,
  tokens: VpnKeyOutlined,
  oauth: HistoryOutlined,
  logs: ArticleOutlined,
  notifications: NotificationsNoneOutlined,
};

export default function UserNav() {
  const location = useLocation();
  const userInfo = useUserStore((state) => state.userInfo);
  const nav = resolveUserNav({
    pathname: location.pathname,
    search: location.search,
    userInfo,
  });
  if (!nav) return null;

  const isAdmin = nav.kind === 'admin';
  const targetLabel = isAdmin
    ? nav.targetName || `${t('用户')} #${nav.targetId ?? ''}`
    : '';

  return (
    <Box
      component="nav"
      aria-label={t('用户导航')}
      data-testid="user-nav"
      data-kind={nav.kind}
      sx={{
        mb: 1.5,
        minWidth: 0,
        maxWidth: '100%',
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        bgcolor: 'background.paper',
        overflow: 'hidden',
      }}
    >
      <Box
        data-testid="user-nav-context"
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 1,
          minWidth: 0,
          px: 1.5,
          pt: 1.25,
          pb: 0.75,
        }}
      >
        {isAdmin ? (
          <>
            <Chip
              size="small"
              icon={<AdminPanelSettingsOutlined />}
              label={t('系统管理员视图')}
              sx={{ bgcolor: 'action.selected', color: 'primary.main', fontWeight: 600 }}
            />
            <Typography
              variant="body2"
              data-testid="user-nav-target"
              title={targetLabel}
              sx={{
                minWidth: 0,
                maxWidth: 260,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                fontWeight: 600,
              }}
            >
              {targetLabel}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
              ID {nav.targetId}
            </Typography>
            <Chip size="small" variant="outlined" label={t('只读查看')} />
          </>
        ) : (
          <Chip
            size="small"
            label={t('我的账户')}
            sx={{ bgcolor: 'action.selected', color: 'primary.main', fontWeight: 600 }}
          />
        )}
      </Box>

      <Box
        data-testid="user-nav-scroll"
        sx={{
          display: 'flex',
          alignItems: 'stretch',
          gap: 0.25,
          px: 1,
          minWidth: 0,
          maxWidth: '100%',
          overflowX: 'auto',
          overscrollBehaviorX: 'contain',
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        {nav.items.map((item) => {
          const Icon = NAV_ICONS[item.key];
          return (
            <Box
              key={item.key}
              component={RouterLink}
              to={item.href}
              data-testid={`user-nav-${item.key}`}
              data-active={item.active ? 'true' : 'false'}
              aria-current={item.active ? 'page' : undefined}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.75,
                flex: 'none',
                minHeight: 44,
                px: 1.5,
                borderBottom: 2,
                borderBottomColor: item.active ? 'primary.main' : 'transparent',
                borderTopLeftRadius: 4,
                borderTopRightRadius: 4,
                bgcolor: item.active ? 'action.selected' : 'transparent',
                color: item.active ? 'primary.main' : 'text.secondary',
                fontSize: 13,
                fontWeight: item.active ? 600 : 400,
                lineHeight: 1.2,
                textDecoration: 'none',
                whiteSpace: 'nowrap',
                '&:hover': { bgcolor: 'action.hover', color: 'text.primary' },
                '&:focus-visible': {
                  outline: '2px solid',
                  outlineColor: 'primary.main',
                  outlineOffset: '-2px',
                },
              }}
            >
              <Icon fontSize="small" />
              {t(item.label)}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
