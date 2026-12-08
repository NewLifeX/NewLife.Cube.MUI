/**
 * 我的租户（/profile/tenants）
 *
 * 数据来自 GET /Auth/Tenants，只返回当前用户自己的成员关系，包含停用成员关系与停用租户。
 * 全部成员关系一次性展示（不分页、不截断）；只有后端标记 canSwitch 的租户允许切换，
 * 系统管理员可返回管理后台（tenantId=0）。切换成功后整页刷新，由服务端 Cookie 决定当前租户。
 * 加载/切换失败只在页面内展示一次后端真实消息，不走全局提示。
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { Business, Group as GroupIcon } from '@mui/icons-material';
import PageHeader from '@/components/PageHeader';
import { isTenantSwitchBusy, fetchTenants, switchTenant } from '@/api/tenants';
import { tenantMembersPath } from '@/utils/tenantMembers';
import { useTenantSwitchStore } from '@/stores/tenantSwitch';
import { useUserStore } from '@/stores/user';
import { t } from '@/i18n';
import {
  resolveCurrentTenant,
  showSystemTenantConsole,
  tenantErrorMessage,
  tenantNameOf,
  toTenantRows,
  type TenantDisabledReason,
  type TenantMembershipResult,
} from '@/utils/tenant';

/** 停用原因文案 */
function reasonText(reason: TenantDisabledReason): string {
  return reason === 'membership' ? t('成员关系已停用') : t('租户已停用');
}

export default function ProfileTenants(): ReactNode {
  const navigate = useNavigate();
  const userInfo = useUserStore((state) => state.userInfo);
  const [data, setData] = useState<TenantMembershipResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [switchError, setSwitchError] = useState('');
  const switchingId = useTenantSwitchStore((state) => state.target);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setData(await fetchTenants());
    } catch (error) {
      setLoadError(tenantErrorMessage(error, t('加载租户失败')));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => toTenantRows(data), [data]);
  const current = useMemo(() => resolveCurrentTenant(data, userInfo), [data, userInfo]);
  const showConsole = showSystemTenantConsole(data);

  /** 切换租户；与顶栏共用切换锁，成功后整页刷新，菜单与数据随租户变化 */
  const handleSwitch = async (tenantId: number) => {
    if (switchingId !== null) return;
    setSwitchError('');
    try {
      await switchTenant(tenantId);
      window.location.reload();
    } catch (error) {
      if (isTenantSwitchBusy(error)) return;
      setSwitchError(tenantErrorMessage(error, t('切换租户失败')));
    }
  };

  const switching = switchingId !== null;

  return (
    <>
      <PageHeader title={t('我的租户')} description={t('查看你加入的全部租户，并在可切换的租户之间切换。')} />
      <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
        {loading ? (
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', py: 4, justifyContent: 'center' }} data-testid="tenant-loading">
            <CircularProgress size={20} />
            <Typography variant="body2" color="text.secondary">
              {t('加载中…')}
            </Typography>
          </Stack>
        ) : loadError ? (
          <Alert
            severity="error"
            data-testid="tenant-load-error"
            action={
              <Button color="inherit" size="small" onClick={() => void load()}>
                {t('重试')}
              </Button>
            }
          >
            {loadError}
          </Alert>
        ) : !data?.enableTenant ? (
          <Alert severity="info" data-testid="tenant-disabled">
            {t('当前系统未启用多租户')}
          </Alert>
        ) : (
          <Stack spacing={2}>
            {switchError ? (
              <Alert severity="error" data-testid="tenant-switch-error" onClose={() => setSwitchError('')}>
                {switchError}
              </Alert>
            ) : null}

            <Card>
              <CardContent>
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={2}
                  sx={{ alignItems: { xs: 'flex-start', sm: 'center' }, justifyContent: 'space-between' }}
                >
                  <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }} data-testid="tenant-current">
                    <Business color="primary" />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="caption" color="text.secondary">
                        {t('当前租户')}
                      </Typography>
                      <Typography variant="subtitle1" sx={{ fontWeight: 600 }} noWrap>
                        {current.isAdminConsole ? t('系统管理后台') : current.name}
                      </Typography>
                      {current.code && !current.isAdminConsole ? (
                        <Typography variant="caption" color="text.secondary">
                          {current.code}
                        </Typography>
                      ) : null}
                    </Box>
                  </Stack>
                  {showConsole ? (
                    <Button
                      variant="outlined"
                      disabled={switching}
                      onClick={() => void handleSwitch(0)}
                      data-testid="tenant-admin-console"
                    >
                      {t('返回管理后台')}
                    </Button>
                  ) : null}
                </Stack>
              </CardContent>
            </Card>

            <Card>
              {rows.length === 0 ? (
                <CardContent>
                  <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 3 }}>
                    {t('你还没有加入任何租户。')}
                  </Typography>
                </CardContent>
              ) : (
                <TableContainer>
                  <Table size="small" data-testid="tenant-table">
                    <TableHead>
                      <TableRow>
                        <TableCell>{t('租户')}</TableCell>
                        <TableCell>{t('角色')}</TableCell>
                        <TableCell>{t('状态')}</TableCell>
                        <TableCell>{t('加入时间')}</TableCell>
                        <TableCell>{t('停用原因')}</TableCell>
                        <TableCell align="right">{t('操作')}</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {rows.map((row) => {
                        // 租户行给出成员管理入口（SPA-63r）
                        const membersPath = tenantMembersPath(row.tenantId);
                        return (
                          <TableRow key={row.tenantId} hover data-testid={`tenant-row-${row.tenantId}`}>
                            <TableCell>
                              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                {tenantNameOf(row)}
                              </Typography>
                              {row.code ? (
                                <Typography variant="caption" color="text.secondary">
                                  {row.code}
                                </Typography>
                              ) : null}
                            </TableCell>
                            <TableCell>{row.roleNames || '-'}</TableCell>
                            <TableCell>
                              <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
                                {row.isCurrent ? <Chip size="small" color="success" label={t('当前租户')} /> : null}
                                <Chip
                                  size="small"
                                  variant="outlined"
                                  color={row.enabled ? 'primary' : 'default'}
                                  label={row.enabled ? t('已启用') : t('已停用')}
                                />
                              </Stack>
                            </TableCell>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>{row.joinTimeText}</TableCell>
                            <TableCell>
                              {row.disabledReasons.length ? row.disabledReasons.map(reasonText).join('、') : '-'}
                            </TableCell>
                            <TableCell align="right">
                              <Stack direction="row" spacing={1} useFlexGap sx={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                                {membersPath ? (
                                  <Button size="small" startIcon={<GroupIcon />} onClick={() => navigate(membersPath)}>
                                    {t('成员管理')}
                                  </Button>
                                ) : null}
                                {row.canSwitch ? (
                                  <Button
                                    size="small"
                                    variant="outlined"
                                    disabled={switching}
                                    onClick={() => void handleSwitch(row.tenantId)}
                                    startIcon={switchingId === row.tenantId ? <CircularProgress size={14} /> : undefined}
                                  >
                                    {t('切换租户')}
                                  </Button>
                                ) : row.isCurrent ? (
                                  <Typography variant="caption" color="text.secondary">
                                    -
                                  </Typography>
                                ) : (
                                  <Typography variant="caption" color="text.secondary">
                                    {t('不可切换')}
                                  </Typography>
                                )}
                              </Stack>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Card>
          </Stack>
        )}
      </Box>
    </>
  );
}
