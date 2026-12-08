/**
 * 个人资料页「我的租户」摘要
 *
 * 多租户开启时展示当前租户与全部加入租户（含停用/不可切换项）标签，并提供进入完整列表页的入口。
 * 加载失败仅在卡片内展示一次后端消息，不走全局提示。
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, Box, Button, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { fetchTenants } from '@/api/tenants';
import { t } from '@/i18n';
import {
  resolveCurrentTenant,
  tenantErrorMessage,
  tenantNameOf,
  toTenantRows,
  type TenantMembershipResult,
  type TenantUserLike,
} from '@/utils/tenant';

export interface TenantSummaryProps {
  /** 是否启用多租户（来自 /Auth/Info 的 enableTenant） */
  enabled: boolean;
  /** 当前用户，成员关系缺失时用于回退当前租户名称 */
  user?: TenantUserLike | null;
}

export default function TenantSummary({ enabled, user }: TenantSummaryProps): ReactNode {
  const navigate = useNavigate();
  const [data, setData] = useState<TenantMembershipResult | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await fetchTenants());
    } catch (err) {
      setError(tenantErrorMessage(err, t('加载租户失败')));
    }
  }, []);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  const rows = useMemo(() => toTenantRows(data), [data]);
  const current = useMemo(() => resolveCurrentTenant(data, user), [data, user]);

  if (!enabled) return null;
  // 后端明确关闭多租户时整块隐藏，说明文案只在完整页展示
  if (data && !data.enableTenant) return null;

  return (
    <Card sx={{ mb: 2 }} data-testid="tenant-summary">
      <CardContent>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
          <Typography variant="subtitle1">{t('我的租户')}</Typography>
          <Button size="small" onClick={() => navigate('/profile/tenants')} data-testid="tenant-summary-all">
            {t('查看全部')}
          </Button>
        </Stack>
        {error ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={() => void load()}>
                {t('重试')}
              </Button>
            }
          >
            {error}
          </Alert>
        ) : !data ? (
          <Typography variant="body2" color="text.secondary">
            {t('加载中…')}
          </Typography>
        ) : (
          <Stack spacing={1.25}>
            <Box>
              <Typography variant="caption" color="text.secondary" sx={{ mr: 1 }}>
                {t('当前租户')}
              </Typography>
              <Chip
                size="small"
                color="success"
                data-testid="tenant-summary-current"
                label={current.isAdminConsole ? t('系统管理后台') : current.name}
              />
            </Box>
            {rows.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                {t('你还没有加入任何租户。')}
              </Typography>
            ) : (
              <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap' }} data-testid="tenant-summary-tags">
                {rows.map((row) => (
                  <Chip
                    key={row.tenantId}
                    size="small"
                    variant={row.isCurrent ? 'filled' : 'outlined'}
                    color={row.isCurrent ? 'success' : row.enabled ? 'primary' : 'default'}
                    label={row.enabled ? tenantNameOf(row) : `${tenantNameOf(row)} · ${t('已停用')}`}
                  />
                ))}
              </Stack>
            )}
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}
