/**
 * 租户成员管理（SPA-63r）
 *
 * 从租户列表行的「成员管理」进入（`/admin/tenants/members?tenantId=N`）：
 * - 成员列表分页拉全，按用户模糊搜索后加入；
 * - 启用/停用/移除按后端保护规则隐藏按钮（租户管理员与自身不可移除）；
 * - 失败只在页面内展示后端真实消息，不走全局提示。
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { ArrowBack } from '@mui/icons-material';
import PageHeader from '@/components/PageHeader';
import UserSearchSelect from '@/components/UserSearchSelect';
import { useConfirm } from '@/components/ConfirmProvider';
import api from '@/api';
import { t } from '@/i18n';
import { useUserStore } from '@/stores/user';
import { filterTenantRoles, memberGuard, readTenantIdFromQuery } from '@/utils/tenantMembers';
import { readAnyCase } from '@/utils/mapProvider';

/** 成员行 */
interface MemberRow {
  /** 成员关系编号（TenantUser 主键） */
  id: number;
  /** 用户编号 */
  userId: number;
  /** 用户名 */
  userName: string;
  /** 角色名 */
  roleNames: string;
  /** 是否启用 */
  enable: boolean;
  /** 加入时间 */
  joinedAt: string;
}

/** 角色候选 */
interface RoleOption {
  id: number;
  name: string;
}

/** 后端列表信封 */
interface ListEnvelope {
  code?: number;
  message?: string;
  data?: unknown;
  page?: { totalCount?: number };
}

/** 读列表数据 */
function readRows(payload: unknown): Record<string, unknown>[] {
  const body = payload as ListEnvelope | null | undefined;
  return Array.isArray(body?.data) ? (body.data as Record<string, unknown>[]) : [];
}

/** 行归一 */
function toMemberRow(raw: Record<string, unknown>): MemberRow {
  return {
    id: Number(readAnyCase(raw, 'id') ?? 0),
    userId: Number(readAnyCase(raw, 'userId') ?? 0),
    userName: String(readAnyCase(raw, 'userName', 'name') ?? ''),
    roleNames: String(readAnyCase(raw, 'roleNames') ?? ''),
    enable: readAnyCase(raw, 'enable') !== false,
    joinedAt: String(readAnyCase(raw, 'createTime', 'joinedAt') ?? ''),
  };
}

export default function TenantMembers(): ReactNode {
  const location = useLocation();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const selfId = Number(useUserStore((state) => state.userInfo?.id) ?? 0);
  const tenantId = useMemo(() => readTenantIdFromQuery(location.search), [location.search]);

  const [tenantName, setTenantName] = useState('');
  const [managerId, setManagerId] = useState(0);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState('');
  const [userId, setUserId] = useState<number | undefined>();
  const [roleIds, setRoleIds] = useState<number[]>([]);

  /** 按页拉完全部成员（接口分页，不能只取第一页） */
  const loadAllMembers = useCallback(async (id: number): Promise<Record<string, unknown>[]> => {
    const pageSize = 200;
    const rows: Record<string, unknown>[] = [];
    for (let pageIndex = 1; pageIndex <= 50; pageIndex += 1) {
      const res = await api.client.get('/Admin/TenantUser', { params: { tenantId: id, pageIndex, pageSize } });
      const chunk = readRows(res.data);
      rows.push(...chunk);
      const total = Number((res.data as ListEnvelope)?.page?.totalCount ?? 0);
      if (!chunk.length || chunk.length < pageSize || (total > 0 && rows.length >= total)) break;
    }
    return rows;
  }, []);

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError('');
    try {
      const [tenantRes, roleRes, memberRows] = await Promise.all([
        api.client.get(`/Admin/Tenant/${tenantId}`),
        api.client.get('/Admin/Role', { params: { pageSize: 200 } }),
        loadAllMembers(tenantId),
      ]);
      const tenant = (tenantRes.data as ListEnvelope)?.data as Record<string, unknown> | undefined;
      setTenantName(String(readAnyCase(tenant, 'name') ?? ''));
      setManagerId(Number(readAnyCase(tenant, 'managerId') ?? 0) || 0);
      setMembers(memberRows.map(toMemberRow));
      // 角色按租户可用范围过滤（后端 TenantMemberRules.RoleScopeReason 同口径）
      const tenantRoleIds = readAnyCase(tenant, 'roleIds');
      const allRoles = readRows(roleRes.data).map((item) => ({
        id: Number(readAnyCase(item, 'id') ?? 0),
        name: String(readAnyCase(item, 'name') ?? ''),
        tenantId: Number(readAnyCase(item, 'tenantId') ?? 0) || 0,
      }));
      setRoles(filterTenantRoles(allRoles, tenantRoleIds, tenantId).map(({ id, name }) => ({ id, name })));
    } catch (err) {
      setError((err as Error)?.message || t('加载失败'));
      setMembers([]);
    } finally {
      setLoading(false);
    }
  }, [tenantId, loadAllMembers]);

  useEffect(() => {
    void load();
  }, [load]);

  /** 保护规则：与后端 TenantMemberRules 一致——管理员不可停用/移除，本人不可移除 */
  const guardOf = (row: MemberRow) => memberGuard(row.userId, managerId, selfId);

  const addMember = async () => {
    if (!userId) {
      setError(t('请先选择用户'));
      return;
    }
    setActing(true);
    setError('');
    try {
      await api.client.post('/Admin/TenantUser/AddMember', null, {
        params: { tenantId, userId, roleIds: roleIds.join(',') },
      });
      setUserId(undefined);
      setRoleIds([]);
      await load();
    } catch (err) {
      setError((err as Error)?.message || t('操作失败'));
    } finally {
      setActing(false);
    }
  };

  const toggleMember = async (row: MemberRow) => {
    setActing(true);
    setError('');
    try {
      await api.client.post('/Admin/TenantUser/ToggleMember', null, { params: { id: row.id, enable: !row.enable } });
      await load();
    } catch (err) {
      setError((err as Error)?.message || t('操作失败'));
    } finally {
      setActing(false);
    }
  };

  const removeMember = async (row: MemberRow) => {
    const ok = await confirm({
      title: t('移除成员'),
      content: t('确定把「{{name}}」移出该租户吗？', { name: row.userName || `#${row.userId}` }),
      okText: t('移除'),
      danger: true,
    });
    if (!ok) return;
    setActing(true);
    setError('');
    try {
      await api.client.post('/Admin/TenantUser/RemoveMember', null, { params: { id: row.id } });
      await load();
    } catch (err) {
      setError((err as Error)?.message || t('操作失败'));
    } finally {
      setActing(false);
    }
  };

  return (
    <>
      <PageHeader
        title={tenantName ? t('{{name}} - 成员管理', { name: tenantName }) : t('成员管理')}
        description={t('在租户列表中进入成员管理，按用户模糊搜索后加入。')}
        extra={
          <Button variant="outlined" size="small" startIcon={<ArrowBack />} onClick={() => navigate(-1)}>
            {t('返回')}
          </Button>
        }
      />
      <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
        {!tenantId ? (
          <Alert severity="info">{t('未指定租户，请从租户列表的「成员管理」进入。')}</Alert>
        ) : (
          <Stack spacing={2}>
            {error ? (
              <Alert severity="error" onClose={() => setError('')}>
                {error}
              </Alert>
            ) : null}

            {/* 加入成员：按用户模糊搜索后加入 */}
            <Card>
              <CardContent>
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { md: 'center' } }}>
                  <Box sx={{ minWidth: 260 }}>
                    <UserSearchSelect
                      value={userId}
                      onChange={(value) => setUserId(value === '' ? undefined : Number(value))}
                      label={t('成员')}
                      placeholder={t('搜索用户后加入')}
                    />
                  </Box>
                  <TextField
                    select
                    size="small"
                    label={t('角色')}
                    value={roleIds}
                    onChange={(event) => {
                      const value = event.target.value;
                      setRoleIds(Array.isArray(value) ? value.map(Number) : [Number(value)]);
                    }}
                    slotProps={{ select: { multiple: true } }}
                    sx={{ minWidth: 220 }}
                  >
                    {roles.map((role) => (
                      <MenuItem key={role.id} value={role.id}>
                        {role.name}
                      </MenuItem>
                    ))}
                  </TextField>
                  <Button variant="contained" disabled={acting} onClick={() => void addMember()}>
                    {t('加入成员')}
                  </Button>
                </Stack>
              </CardContent>
            </Card>

            <Card>
              {loading ? (
                <CardContent>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'center', py: 4 }}>
                    <CircularProgress size={20} />
                    <Typography variant="body2" color="text.secondary">
                      {t('加载中…')}
                    </Typography>
                  </Stack>
                </CardContent>
              ) : members.length === 0 ? (
                <CardContent>
                  <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 3 }}>
                    {t('暂无数据')}
                  </Typography>
                </CardContent>
              ) : (
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>{t('成员')}</TableCell>
                        <TableCell>{t('角色')}</TableCell>
                        <TableCell>{t('状态')}</TableCell>
                        <TableCell>{t('加入时间')}</TableCell>
                        <TableCell align="right">{t('操作')}</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {members.map((row) => {
                        const guard = guardOf(row);
                        return (
                          <TableRow key={row.id} hover>
                            <TableCell>
                              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                {row.userName || `#${row.userId}`}
                              </Typography>
                            </TableCell>
                            <TableCell>{row.roleNames || '-'}</TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                color={row.enable ? 'success' : 'default'}
                                variant={row.enable ? 'filled' : 'outlined'}
                                label={row.enable ? t('已启用') : t('已停用')}
                              />
                            </TableCell>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>{row.joinedAt}</TableCell>
                            <TableCell align="right">
                              {guard !== 'admin' || !row.enable ? (
                                <Button size="small" disabled={acting} onClick={() => void toggleMember(row)}>
                                  {row.enable ? t('停用') : t('启用')}
                                </Button>
                              ) : null}
                              {guard === null ? (
                                <Button size="small" color="error" disabled={acting} onClick={() => void removeMember(row)}>
                                  {t('移除')}
                                </Button>
                              ) : null}
                              {guard === 'admin' ? (
                                <Typography variant="caption" color="text.secondary">
                                  {t('租户管理员')}
                                </Typography>
                              ) : guard === 'self' ? (
                                <Typography variant="caption" color="text.secondary">
                                  {t('本人')}
                                </Typography>
                              ) : null}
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
