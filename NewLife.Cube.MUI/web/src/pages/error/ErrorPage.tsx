/** 状态页（401/403/404/429/500/503/离线） */
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Typography,
} from '@mui/material';
import CloudOffIcon from '@mui/icons-material/CloudOff';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import SearchOffIcon from '@mui/icons-material/SearchOffOutlined';
import HourglassBottomIcon from '@mui/icons-material/HourglassBottom';
import ErrorOutlinedIcon from '@mui/icons-material/ErrorOutlined';
import BuildCircleOutlinedIcon from '@mui/icons-material/BuildCircleOutlined';
import { useNavigate } from 'react-router-dom';
import type { ReactElement } from 'react';
import { t } from '@/i18n';
import { useUserStore } from '@/stores/user';

interface ErrorPageProps {
  status?: number | 'offline' | 'meta';
  message?: string;
  onRetry?: () => void;
  /** 无 meta 时展示的页面路径 */
  page?: string;
}

const CONFIG: Record<string, { title: string; hint: string; icon: ReactElement; color: string }> = {
  '401': {
    title: '登录已失效，请重新登录',
    hint: '令牌过期或未登录，登录后会回到原页面。',
    icon: <LockOutlinedIcon sx={{ fontSize: 56 }} />,
    color: 'warning.main',
  },
  '403': {
    title: '没有访问权限',
    hint: '当前角色无权访问该页面，请联系管理员分配权限。',
    icon: <LockOutlinedIcon sx={{ fontSize: 56 }} />,
    color: 'error.main',
  },
  '404': {
    title: '页面不存在',
    hint: '链接可能已失效，或页面尚未部署到当前站点。',
    icon: <SearchOffIcon sx={{ fontSize: 56 }} />,
    color: 'text.disabled',
  },
  '429': {
    title: '请求过于频繁',
    hint: '请稍后重试。频繁操作会触发服务端限流。',
    icon: <HourglassBottomIcon sx={{ fontSize: 56 }} />,
    color: 'warning.main',
  },
  '500': {
    title: '服务器错误',
    hint: '服务端处理失败，可重试或联系管理员查看日志。',
    icon: <ErrorOutlinedIcon sx={{ fontSize: 56 }} />,
    color: 'error.main',
  },
  '503': {
    title: '服务暂不可用',
    hint: '服务正在维护或过载，请稍后再试。',
    icon: <BuildCircleOutlinedIcon sx={{ fontSize: 56 }} />,
    color: 'warning.main',
  },
  offline: {
    title: '网络已断开',
    hint: '请检查网络连接，恢复后刷新页面。',
    icon: <CloudOffIcon sx={{ fontSize: 56 }} />,
    color: 'text.disabled',
  },
  meta: {
    title: '无可用元数据',
    hint: '该页面没有返回 /meta 元数据，可能是接口型控制器或尚未适配的模块。',
    icon: <BuildCircleOutlinedIcon sx={{ fontSize: 56 }} />,
    color: 'info.main',
  },
};

export default function ErrorPage({ status = 404, message, onRetry, page }: ErrorPageProps) {
  const navigate = useNavigate();
  const key = String(status);
  const config = CONFIG[key] ?? CONFIG['404'];
  const userInfo = useUserStore((state) => state.userInfo);
  const tenantId = Number(userInfo?.tenantId ?? 0);
  const tenantName =
    userInfo?.tenantName || userInfo?.tenants?.find((item) => item.id === tenantId)?.name || '';
  const showTenant = key === '403' && userInfo?.enableTenant === true && tenantId > 0 && !!tenantName;
  const canSwitchTenant =
    showTenant && (userInfo?.isSystemAdmin === true || (userInfo?.tenants?.filter((item) => item.id !== tenantId).length ?? 0) > 0);

  return (
    <Box sx={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', p: 2 }}>
      <Card sx={{ maxWidth: 560, width: '100%' }}>
        <CardContent sx={{ textAlign: 'center', py: 5 }}>
          <Box sx={{ color: config.color, mb: 1 }}>{config.icon}</Box>
          <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>
            {key === 'offline' || key === 'meta' ? '' : key}
          </Typography>
          <Typography variant="h6">{t(config.title)}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1, mb: 2 }}>
            {t(config.hint)}
          </Typography>
          {showTenant ? (
            <Alert
              severity="info"
              data-testid="unauthorized-tenant"
              data-cy="unauthorized-tenant"
              sx={{ mb: 2, textAlign: 'left', alignItems: 'center' }}
              action={
                canSwitchTenant ? (
                  <Button
                    size="small"
                    data-testid="unauthorized-switch-tenant"
                    data-cy="unauthorized-switch-tenant"
                    onClick={() => navigate('/profile/tenants')}
                  >
                    {t('切换租户')}
                  </Button>
                ) : undefined
              }
            >
              {t('当前租户「{{name}}」下没有访问该页面的权限。', { name: tenantName })}
            </Alert>
          ) : null}
          {page ? <Chip size="small" variant="outlined" label={page} sx={{ mb: 1.5 }} /> : null}
          {message ? (
            <Typography variant="caption" color="error" sx={{ display: 'block', mb: 2, wordBreak: 'break-all' }}>
              {message}
            </Typography>
          ) : null}
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'center', flexWrap: 'wrap' }}>
            {key === '401' ? (
              <Button
                variant="contained"
                onClick={() => navigate(`/login?redirect=${encodeURIComponent(page || window.location.pathname)}`)}
              >
                {t('登录')}
              </Button>
            ) : null}
            {onRetry ? (
              <Button variant="contained" onClick={onRetry}>
                {t('刷新重试')}
              </Button>
            ) : (
              <Button variant="contained" onClick={() => window.location.reload()}>
                {t('刷新重试')}
              </Button>
            )}
            <Button onClick={() => navigate(-1)}>{t('返回上一页')}</Button>
            <Button onClick={() => navigate('/home')}>{t('回到工作台')}</Button>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
