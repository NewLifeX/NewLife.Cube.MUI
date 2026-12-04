/**
 * 角色权限树（H-02）
 *
 * 左侧角色列表，右侧菜单树 × 权限位；保存格式 `资源Id#权限位`（逗号分隔），
 * 仅渲染后端下发的可用权限位（租户管理员受限模式已由后端过滤）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Collapse,
  Divider,
  FormControlLabel,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import SaveIcon from '@mui/icons-material/Save';
import api from '@/api';
import { t } from '@/i18n';
import { notify } from '@/stores/notice';
import { buildPermissionString } from '@/utils/permissions';
import PageHeader from '@/components/PageHeader';

interface PermissionFlag {
  value: number;
  name: string;
}

interface PermissionNode {
  id: number;
  name: string;
  displayName: string;
  flags: PermissionFlag[];
  granted: number;
  children: PermissionNode[];
}

interface RoleItem {
  id: number;
  name: string;
  displayName?: string;
  enable?: boolean;
  isSystem?: boolean;
}

/** 从多种大小写读取 */
function readAny(source: Record<string, unknown> | null | undefined, ...names: string[]): unknown {
  if (!source) return undefined;
  const map = new Map(Object.keys(source).map((key) => [key.toLowerCase(), key]));
  for (const name of names) {
    const key = map.get(name.toLowerCase());
    if (key !== undefined) return source[key];
  }
  return undefined;
}

/** 归一化权限树 */
function normalizeNode(raw: Record<string, unknown>): PermissionNode {
  const flags = (readAny(raw, 'flags') as Record<string, unknown>[]) ?? [];
  const children = (readAny(raw, 'children') as Record<string, unknown>[]) ?? [];
  return {
    id: Number(readAny(raw, 'id') ?? 0),
    name: String(readAny(raw, 'name') ?? ''),
    displayName: String(readAny(raw, 'displayName') ?? readAny(raw, 'name') ?? ''),
    flags: flags.map((item) => ({ value: Number(readAny(item, 'value') ?? 0), name: String(readAny(item, 'name') ?? '') })),
    granted: Number(readAny(raw, 'granted') ?? 0) || 0,
    children: children.map(normalizeNode),
  };
}

/** 收集树节点 */
function flattenNodes(nodes: PermissionNode[]): PermissionNode[] {
  return nodes.flatMap((node) => [node, ...flattenNodes(node.children)]);
}

export default function RolePermission() {
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [roleId, setRoleId] = useState<number | null>(null);
  const [tree, setTree] = useState<PermissionNode[]>([]);
  const [granted, setGranted] = useState<Record<number, number>>({});
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [loadingTree, setLoadingTree] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadRoles = useCallback(async () => {
    setLoadingRoles(true);
    try {
      const res = await api.page.getList<Record<string, unknown>>('/Admin/Role', { pageIndex: 1, pageSize: 1000 });
      const list = (res.data ?? []).map((item) => ({
        id: Number(readAny(item, 'id') ?? 0),
        name: String(readAny(item, 'name') ?? ''),
        displayName: String(readAny(item, 'displayName') ?? ''),
        enable: readAny(item, 'enable') !== false,
        isSystem: readAny(item, 'isSystem') === true,
      }));
      setRoles(list);
      if (!roleId && list.length) setRoleId(list[0].id);
    } catch (err) {
      setError((err as Error)?.message || t('加载失败'));
    } finally {
      setLoadingRoles(false);
    }
    // 只在首次加载时自动选中第一个角色
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadTree = useCallback(async (id: number) => {
    setLoadingTree(true);
    setError('');
    try {
      const response = await api.client.get('/Admin/Role/PermissionTree', { params: { roleId: id } });
      const envelope = response.data as { code?: number; message?: string; data?: Record<string, unknown> };
      if (envelope.code && envelope.code !== 0) throw new Error(envelope.message || t('加载失败'));
      const rawTree = (readAny(envelope.data, 'tree') as Record<string, unknown>[]) ?? [];
      const nodes = rawTree.map(normalizeNode);
      setTree(nodes);
      const map: Record<number, number> = {};
      for (const node of flattenNodes(nodes)) map[node.id] = node.granted;
      setGranted(map);
      setExpanded(new Set(flattenNodes(nodes).map((node) => node.id)));
    } catch (err) {
      setError((err as Error)?.message || t('加载失败'));
      setTree([]);
    } finally {
      setLoadingTree(false);
    }
  }, []);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  useEffect(() => {
    if (roleId) void loadTree(roleId);
  }, [roleId, loadTree]);

  const toggleFlag = (node: PermissionNode, flag: number) => {
    setGranted((prev) => {
      const current = prev[node.id] ?? 0;
      const next = current & flag ? current & ~flag : current | flag;
      return { ...prev, [node.id]: next };
    });
  };

  const toggleAll = (node: PermissionNode, checked: boolean) => {
    setGranted((prev) => ({
      ...prev,
      [node.id]: checked ? node.flags.reduce((sum, item) => sum | item.value, 0) : 0,
    }));
  };

  const save = async () => {
    if (!roleId) return;
    setSaving(true);
    try {
      const permission = buildPermissionString(granted);
      const response = await api.client.post('/Admin/Role/SavePermission', { roleId, permission });
      const envelope = response.data as { code?: number; message?: string };
      if (envelope.code && envelope.code !== 0) throw new Error(envelope.message || t('保存失败'));
      notify.success(t('权限已保存'));
      await loadTree(roleId);
    } catch (err) {
      notify.error((err as Error)?.message || t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const allExpanded = useMemo(() => {
    const all = flattenNodes(tree);
    return all.length > 0 && all.every((node) => expanded.has(node.id));
  }, [tree, expanded]);

  const renderNode = (node: PermissionNode, depth = 0) => {
    const hasChildren = node.children.length > 0;
    const open = expanded.has(node.id);
    const value = granted[node.id] ?? 0;
    return (
      <Box key={node.id}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            py: 0.5,
            pl: depth * 2,
            borderBottom: 1,
            borderColor: 'divider',
            '&:hover': { bgcolor: 'action.hover' },
          }}
        >
          {hasChildren ? (
            <IconButton
              size="small"
              aria-label={open ? t('收起') : t('展开')}
              onClick={() =>
                setExpanded((prev) => {
                  const next = new Set(prev);
                  if (next.has(node.id)) next.delete(node.id);
                  else next.add(node.id);
                  return next;
                })
              }
            >
              {open ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
            </IconButton>
          ) : (
            <Box sx={{ width: 30 }} />
          )}
          <Typography variant="body2" sx={{ width: 160, fontWeight: hasChildren ? 600 : 400 }} noWrap title={node.name}>
            {node.displayName || node.name}
          </Typography>
          <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap' }}>
            {node.flags.map((flag) => (
              <FormControlLabel
                key={flag.value}
                sx={{ mr: 0.5 }}
                control={
                  <Checkbox
                    size="small"
                    checked={(value & flag.value) === flag.value}
                    onChange={() => toggleFlag(node, flag.value)}
                  />
                }
                label={<Typography variant="caption">{flag.name}</Typography>}
              />
            ))}
            {node.flags.length ? (
              <Tooltip title={t('全选')}>
                <Checkbox
                  size="small"
                  checked={node.flags.every((flag) => (value & flag.value) === flag.value)}
                  indeterminate={node.flags.some((flag) => value & flag.value) && !node.flags.every((flag) => (value & flag.value) === flag.value)}
                  onChange={(event) => toggleAll(node, event.target.checked)}
                />
              </Tooltip>
            ) : null}
          </Stack>
        </Box>
        {hasChildren ? (
          <Collapse in={open} timeout="auto" unmountOnExit>
            {node.children.map((child) => renderNode(child, depth + 1))}
          </Collapse>
        ) : null}
      </Box>
    );
  };

  const currentRole = roles.find((role) => role.id === roleId);

  return (
    <>
      <PageHeader title={t('角色权限')} />
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '260px 1fr' }, gap: 2 }}>
      <Card>
        <CardContent sx={{ p: 0, '&:last-child': { pb: 0 } }}>
          <Box sx={{ px: 2, py: 1.25, display: 'flex', alignItems: 'center' }}>
            <Typography variant="subtitle2" sx={{ flex: 1 }}>
              {t('角色列表')}
            </Typography>
            {loadingRoles ? <CircularProgress size={16} /> : null}
          </Box>
          <Divider />
          {roles.length ? (
            <List dense disablePadding sx={{ maxHeight: 560, overflowY: 'auto' }}>
              {roles.map((role) => (
                <ListItemButton
                  key={role.id}
                  selected={role.id === roleId}
                  onClick={() => setRoleId(role.id)}
                >
                  <ListItemText
                    primary={role.displayName || role.name}
                    slotProps={{ secondary: { component: 'div' } }}
                    secondary={
                      <Box component="span" sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}>
                        <Typography variant="caption" color="text.secondary" component="span">
                          {role.name}
                        </Typography>
                        {role.isSystem ? <Chip component="span" size="small" label={t('系统')} sx={{ height: 16, fontSize: 10 }} /> : null}
                        {role.enable === false ? <Chip component="span" size="small" label={t('禁用')} sx={{ height: 16, fontSize: 10 }} /> : null}
                      </Box>
                    }
                  />
                </ListItemButton>
              ))}
            </List>
          ) : (
            <Box sx={{ p: 2, color: 'text.secondary' }}>{t('暂无数据')}</Box>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1 }}>
            <Typography variant="subtitle1" sx={{ flex: 1 }}>
              {t('权限树')}
              {currentRole ? ` · ${currentRole.displayName || currentRole.name}` : ''}
            </Typography>
            <Button size="small" onClick={() => setExpanded(new Set(allExpanded ? [] : flattenNodes(tree).map((node) => node.id)))}>
              {allExpanded ? t('收起全部') : t('展开全部')}
            </Button>
            <Button size="small" variant="contained" startIcon={<SaveIcon />} disabled={saving || !roleId} onClick={() => void save()}>
              {t('保存权限')}
            </Button>
          </Box>
          {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
          {loadingTree ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
              <CircularProgress />
            </Box>
          ) : tree.length ? (
            <Box sx={{ maxHeight: 620, overflow: 'auto' }}>{tree.map((node) => renderNode(node))}</Box>
          ) : (
            <Alert severity="info">{t('选择角色以配置权限')}</Alert>
          )}
        </CardContent>
      </Card>
      </Box>
    </>
  );
}
