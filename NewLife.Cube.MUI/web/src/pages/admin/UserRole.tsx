/**
 * 用户角色分配（H-03）
 *
 * 用户列表 + 主角色（单选）+ 角色组（多选）。保存走
 * `PUT /api/Admin/User/{id}`，body `{ roleId, roleIds }`。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import SaveIcon from '@mui/icons-material/Save';
import api from '@/api';
import { t } from '@/i18n';
import { notify } from '@/stores/notice';

interface RoleOption {
  id: number;
  name: string;
}

interface UserRow {
  id: number;
  name: string;
  displayName: string;
  roleId: number;
  roleName: string;
  roleIds: string;
  enable: boolean;
}

function readAny(source: Record<string, unknown> | null | undefined, ...names: string[]): unknown {
  if (!source) return undefined;
  const map = new Map(Object.keys(source).map((key) => [key.toLowerCase(), key]));
  for (const name of names) {
    const key = map.get(name.toLowerCase());
    if (key !== undefined) return source[key];
  }
  return undefined;
}

export default function UserRole() {
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [keyword, setKeyword] = useState('');
  const [rows, setRows] = useState<UserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<UserRow | null>(null);
  const [roleId, setRoleId] = useState<number>(0);
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const roleMap = useMemo(() => new Map(roles.map((role) => [role.id, role.name])), [roles]);

  const loadRoles = useCallback(async () => {
    try {
      const res = await api.page.getList<Record<string, unknown>>('/Admin/Role', { pageIndex: 1, pageSize: 1000 });
      setRoles(
        (res.data ?? []).map((item) => ({
          id: Number(readAny(item, 'id') ?? 0),
          name: String(readAny(item, 'displayName') || readAny(item, 'name') || ''),
        })),
      );
    } catch {
      /* 角色列表不可用时仍可编辑角色组文本 */
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.page.getList<Record<string, unknown>>('/Admin/User', {
        pageIndex: page + 1,
        pageSize,
        ...(keyword.trim() ? { q: keyword.trim() } : {}),
      });
      const list = (res.data ?? []).map((item) => ({
        id: Number(readAny(item, 'id') ?? 0),
        name: String(readAny(item, 'name') ?? ''),
        displayName: String(readAny(item, 'displayName') ?? ''),
        roleId: Number(readAny(item, 'roleId') ?? 0) || 0,
        roleName: String(readAny(item, 'roleName') ?? ''),
        roleIds: String(readAny(item, 'roleIds') ?? ''),
        enable: readAny(item, 'enable') !== false,
      }));
      setRows(list);
      setTotal(Number(res.page?.totalCount ?? list.length) || list.length);
    } catch (err) {
      setError((err as Error)?.message || t('加载失败'));
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, keyword]);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const pick = (row: UserRow) => {
    setSelected(row);
    setRoleId(row.roleId);
    setRoleIds(row.roleIds ? row.roleIds.split(',').map((item) => item.trim()).filter(Boolean) : []);
  };

  const save = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await api.page.update('/Admin/User', { roleId, roleIds: roleIds.join(',') }, selected.id);
      notify.success(t('角色已分配'));
      setSelected(null);
      await loadUsers();
    } catch (err) {
      notify.error((err as Error)?.message || t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const selectedRoleNames = roleIds.map((id) => roleMap.get(Number(id)) || id);

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 380px' }, gap: 2 }}>
      <Card>
        <CardContent>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
            <Typography variant="subtitle1" sx={{ flex: 1 }}>
              {t('用户角色')}
            </Typography>
            <TextField
              size="small"
              label={t('搜索用户')}
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  setPage(0);
                  void loadUsers();
                }
              }}
            />
            <Button
              variant="outlined"
              onClick={() => {
                setPage(0);
                void loadUsers();
              }}
            >
              {t('搜索')}
            </Button>
          </Box>
          {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
          <TableContainer sx={{ maxHeight: 560 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell>{t('用户名')}</TableCell>
                  <TableCell>{t('昵称')}</TableCell>
                  <TableCell>{t('主角色')}</TableCell>
                  <TableCell>{t('角色组')}</TableCell>
                  <TableCell>{t('状态')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ py: 6 }}>
                      <CircularProgress size={24} />
                    </TableCell>
                  </TableRow>
                ) : rows.length ? (
                  rows.map((row) => (
                    <TableRow key={row.id} hover selected={selected?.id === row.id} onClick={() => pick(row)} sx={{ cursor: 'pointer' }}>
                      <TableCell>{row.name}</TableCell>
                      <TableCell>{row.displayName || '—'}</TableCell>
                      <TableCell>{row.roleName || roleMap.get(row.roleId) || '—'}</TableCell>
                      <TableCell>
                        <Typography variant="caption" noWrap title={row.roleIds}>
                          {row.roleIds
                            ? row.roleIds.split(',').map((id) => roleMap.get(Number(id)) || id).join(', ')
                            : '—'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Chip size="small" color={row.enable ? 'success' : 'default'} label={row.enable ? t('启用') : t('禁用')} />
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ py: 6, color: 'text.secondary' }}>
                      {t('暂无数据')}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination
            component="div"
            count={total}
            page={page}
            rowsPerPage={pageSize}
            rowsPerPageOptions={[10, 20, 50]}
            onPageChange={(_, value) => setPage(value)}
            onRowsPerPageChange={(event) => {
              setPageSize(Number(event.target.value));
              setPage(0);
            }}
            labelRowsPerPage={t('每页行数')}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="subtitle1" sx={{ mb: 1 }}>
            {t('分配角色')}
          </Typography>
          {!selected ? (
            <Alert severity="info">{t('请选择用户')}</Alert>
          ) : (
            <Stack spacing={2}>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {selected.displayName || selected.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {selected.name} · #{selected.id}
                </Typography>
              </Box>
              <Divider />
              <FormControl fullWidth size="small">
                <InputLabel>{t('主角色')}</InputLabel>
                <Select value={roleId} label={t('主角色')} onChange={(event) => setRoleId(Number(event.target.value))}>
                  <MenuItem value={0}>—</MenuItem>
                  {roles.map((role) => (
                    <MenuItem key={role.id} value={role.id}>
                      {role.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Autocomplete
                multiple
                options={roles.map((role) => String(role.id))}
                value={roleIds}
                onChange={(_, value) => setRoleIds(value as string[])}
                getOptionLabel={(option) => roleMap.get(Number(option)) || String(option)}
                renderInput={(params) => <TextField {...params} label={t('角色组')} size="small" />}
              />
              <Alert severity="info">
                {t('生效权限预览')}：{selectedRoleNames.length ? selectedRoleNames.join('、') : '—'}
              </Alert>
              <Stack direction="row" spacing={1}>
                <Button variant="contained" startIcon={<SaveIcon />} disabled={saving} onClick={() => void save()}>
                  {t('保存')}
                </Button>
                <Button onClick={() => setSelected(null)}>{t('取消')}</Button>
              </Stack>
            </Stack>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}
