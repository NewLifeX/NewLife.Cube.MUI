/**
 * 用户资料详情（/Admin/User/Detail 与 /Admin/User/Detail/:id）
 *
 * 系统管理员查看指定用户的基础资料与登录统计；本人也可查看自己的资料。
 * 非系统管理员不请求他人数据（直接显示无权限状态），失败时给出独立错误态。
 */
import { useEffect, useState } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import type { DataField, PageMeta } from '@newlifex/cube';
import { getFieldValue } from '@newlifex/cube';
import api from '@/api';
import PageHeader from '@/components/PageHeader';
import { useUserStore } from '@/stores/user';
import { t } from '@/i18n';
import { formatDate, formatFieldValue, isMinDate } from '@/utils/format';
import { resolveUserTargetId } from '@/utils/userNav';

type DetailError = 'forbidden' | 'notfound' | 'failed' | null;

/** 取详情对象中的值（后端可能返回 PascalCase 或 camelCase） */
function pick(data: Record<string, unknown> | null | undefined, ...keys: string[]): unknown {
  if (!data) return undefined;
  for (const key of keys) {
    const value = getFieldValue(data, key);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

/** 从异常中读取 HTTP 状态码 */
function statusOf(error: unknown): number | undefined {
  const value = error as { response?: { status?: number }; status?: number } | null;
  return value?.response?.status ?? value?.status;
}

/** 头像地址：完整 URL / 绝对路径直接使用，裸文件名回退头像接口 */
function resolveAvatarUrl(value: unknown, userId: number): string | undefined {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return undefined;
  if (/^https?:\/\//i.test(text) || text.startsWith('/')) return text;
  return `/Cube/Avatar?id=${userId}`;
}

/** 字段是否属于要展示的详情字段（跳过头像与空值噪音） */
function detailFieldsOf(meta: PageMeta | null): DataField[] {
  const fields = meta?.detail ?? meta?.editForm ?? meta?.list ?? [];
  return fields.filter((field) => {
    const name = (field.name || '').toLowerCase();
    if (name === 'avatar' || name === 'password') return false;
    return field.visible !== false;
  });
}

export default function UserDetail() {
  const location = useLocation();
  const userInfo = useUserStore((state) => state.userInfo);
  const targetId = resolveUserTargetId(location.pathname, location.search);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<DetailError>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const currentId = userInfo?.id;
  const isAdmin = userInfo?.isSystemAdmin === true;
  const isSelf = currentId != null && targetId != null && currentId === targetId;
  const allowed = isAdmin || isSelf;

  useEffect(() => {
    if (targetId == null) {
      setLoading(false);
      setError('notfound');
      setMeta(null);
      setDetail(null);
      return;
    }
    // 登录信息尚未加载时不请求；等 Layout 拉取用户信息后再判定权限
    if (!userInfo) return;
    if (!allowed) {
      setLoading(false);
      setError('forbidden');
      setMeta(null);
      setDetail(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([api.page.getPage('/Admin/User'), api.page.getDetail<Record<string, unknown>>('/Admin/User', targetId)])
      .then(([metaRes, detailRes]) => {
        if (cancelled) return;
        setMeta(metaRes.data ?? null);
        setDetail(detailRes.data ?? null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const status = statusOf(err);
        setError(status === 404 ? 'notfound' : status === 403 ? 'forbidden' : 'failed');
        setMeta(null);
        setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [targetId, userInfo, allowed, reloadKey]);

  const displayName = String(pick(detail, 'displayName', 'DisplayName') ?? userInfo?.displayName ?? '');
  const userName = String(pick(detail, 'name', 'Name') ?? '');
  const title = displayName || (targetId != null ? `${t('用户')} #${targetId}` : t('用户详情'));
  const roleText = String(pick(detail, 'roleNames', 'RoleNames', 'roleName', 'RoleName') ?? '');
  const roles = roleText
    .split(/[,，、/]/)
    .map((item) => item.trim())
    .filter(Boolean);
  const avatar = resolveAvatarUrl(pick(detail, 'avatar', 'AvatarImage', 'Avatar'), targetId ?? 0);
  const enabled = pick(detail, 'enable', 'Enable');
  const online = pick(detail, 'online', 'Online');
  const logins = pick(detail, 'logins', 'Logins');
  const lastLogin = pick(detail, 'lastLogin', 'LastLogin');
  const lastLoginIp = pick(detail, 'lastLoginIP', 'LastLoginIP', 'lastLoginIp');
  const registerTime = pick(detail, 'registerTime', 'RegisterTime');
  const fields = detailFieldsOf(meta);

  const backButton = (
    <Button component={RouterLink} to="/Admin/User" variant="outlined" size="small">
      {t('返回用户列表')}
    </Button>
  );

  if (loading) {
    return (
      <>
        <PageHeader title={title || t('用户详情')} description={targetId != null ? `ID ${targetId}` : undefined} extra={backButton} />
        <Box sx={{ maxWidth: 960, mx: 'auto' }} data-testid="user-detail-loading" aria-busy="true">
          <Card sx={{ mb: 2 }}>
            <CardContent>
              <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
                <Skeleton variant="circular" width={64} height={64} />
                <Box sx={{ flex: 1 }}>
                  <Skeleton variant="text" width="40%" height={32} />
                  <Skeleton variant="text" width="28%" />
                </Box>
              </Stack>
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <Skeleton variant="text" width="30%" height={28} />
              <Skeleton variant="rounded" height={120} />
            </CardContent>
          </Card>
        </Box>
      </>
    );
  }

  if (error) {
    const message =
      error === 'forbidden' ? t('没有权限查看该用户') : error === 'notfound' ? t('用户不存在') : t('加载失败');
    return (
      <>
        <PageHeader title={t('用户详情')} description={targetId != null ? `ID ${targetId}` : undefined} extra={backButton} />
        <Box sx={{ maxWidth: 720, mx: 'auto' }} data-testid="user-detail-error">
          <Alert
            severity={error === 'forbidden' ? 'warning' : 'error'}
            action={
              error === 'failed' ? (
                <Button color="inherit" size="small" onClick={() => setReloadKey((value) => value + 1)}>
                  {t('重试')}
                </Button>
              ) : undefined
            }
          >
            {message}
          </Alert>
        </Box>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={title}
        description={`${t('用户')} ID ${targetId ?? ''}${userName ? ` · ${userName}` : ''}`}
        extra={backButton}
      />
      <Box sx={{ maxWidth: 960, mx: 'auto' }} data-testid="user-detail">
        <Card sx={{ mb: 2 }}>
          <CardContent>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: { xs: 'flex-start', sm: 'center' } }}>
              <Avatar src={avatar} sx={{ width: 64, height: 64 }}>
                {(displayName || userName || '?').slice(0, 1)}
              </Avatar>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                  <Typography variant="h6" component="h2" sx={{ wordBreak: 'break-word' }}>
                    {displayName || userName || `${t('用户')} #${targetId}`}
                  </Typography>
                  {online === true || online === 'true' || online === 1 ? (
                    <Chip size="small" color="success" label={t('在线')} />
                  ) : null}
                  {enabled === false || enabled === 'false' || enabled === 0 ? (
                    <Chip size="small" color="default" label={t('已停用')} />
                  ) : null}
                  {roles.map((role) => (
                    <Chip key={role} size="small" color="primary" variant="outlined" label={role} />
                  ))}
                </Stack>
                {userName ? (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                    {userName}
                  </Typography>
                ) : null}
              </Box>
            </Stack>
            <Divider sx={{ my: 2 }} />
            <Grid container spacing={2}>
              {[
                { label: t('登录次数'), value: logins != null ? String(logins) : '—' },
                { label: t('最近登录'), value: lastLogin ? formatDate(lastLogin) || String(lastLogin) : '—' },
                { label: t('登录IP'), value: lastLoginIp != null && lastLoginIp !== '' ? String(lastLoginIp) : '—' },
                {
                  label: t('注册时间'),
                  value: registerTime && !isMinDate(registerTime) ? formatDate(registerTime, true) || String(registerTime) : '—',
                },
              ].map((item) => (
                <Grid key={item.label} size={{ xs: 6, sm: 3 }}>
                  <Typography variant="caption" color="text.secondary">
                    {item.label}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 600, wordBreak: 'break-word' }}>
                    {item.value}
                  </Typography>
                </Grid>
              ))}
            </Grid>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <Typography variant="subtitle1" sx={{ mb: 2 }}>
              {t('基础资料')}
            </Typography>
            {fields.length ? (
              <Grid container spacing={2}>
                {fields.map((field) => {
                  const raw = pick(detail, field.name);
                  if (raw === undefined) return null;
                  const text = formatFieldValue(raw, field) || String(raw);
                  return (
                    <Grid key={field.name} size={{ xs: 12, sm: 6 }}>
                      <Typography variant="caption" color="text.secondary">
                        {field.displayName || field.name}
                      </Typography>
                      <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>
                        {text}
                      </Typography>
                    </Grid>
                  );
                })}
              </Grid>
            ) : (
              <Typography variant="body2" color="text.secondary">
                {t('暂无数据')}
              </Typography>
            )}
          </CardContent>
        </Card>
      </Box>
    </>
  );
}
