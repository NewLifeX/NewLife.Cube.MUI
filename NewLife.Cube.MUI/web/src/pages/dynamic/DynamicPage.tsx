/**
 * 动态实体页（列表 + 表单 + 详情 + 图表 + 树表 + 开发操作）
 *
 * 元数据由 `/meta` 驱动；查询/权限/分页来自共享包 PageLogic。
 * 本页只负责 MUI 呈现与交互：列设置、树形表格、排序、导入导出、开发操作、AI 填表。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type MouseEvent, type ReactElement } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem as MuiMenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  Toolbar,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Add,
  ArrowDropDown,
  ChevronRight,
  Delete,
  Download,
  Edit as EditIcon,
  ExpandMore,
  Refresh,
  Restore,
  Search,
  Upload,
  Visibility,
} from '@mui/icons-material';
import * as echarts from 'echarts';
import {
  EXPORT_FORMATS,
  getFieldValue,
  normalizeChartList,
  resolveColumnAlign,
  resolveColumnWidth,
  resolveUrl,
  toggleListView,
  type FieldMapping,
  type ToolbarItem,
} from '@newlifex/cube';
import api from '@/api';
import FieldInput from '@/components/FieldInput';
import ColumnSetting from '@/components/ColumnSetting';
import ConfigPage from '@/pages/config/ConfigPage';
import { useConfirm } from '@/components/ConfirmProvider';
import { usePageStore } from '@/hooks/usePageStore';
import { useUserStore } from '@/stores/user';
import { applyColumnPrefs, filterVisibleFields, loadColumnPrefs, type ColumnPrefs } from '@/utils/columnPrefs';
import { buildTreeRows, detectTreeField, type TreeRow } from '@/utils/treeData';
import { formatFieldValue, resolveCellControl } from '@/utils/format';
import { validateFormFields } from '@/utils/form';
import { blobExt, dateStamp, downloadBlob } from '@/utils/download';
import { setAiListQuery } from '@/utils/route';
import { notify } from '@/stores/notice';
import { t } from '@/i18n';

type ViewMode = 'table' | 'chart';

/** 从 URL 读取固定筛选参数（排除分页/排序） */
function readUrlParams(search: string): Record<string, string> {
  const params: Record<string, string> = {};
  const query = search.startsWith('?') ? search.slice(1) : search;
  for (const [key, value] of new URLSearchParams(query)) {
    if (/^(pageIndex|pageSize|page|sort|desc|_)$/i.test(key)) continue;
    params[key] = value;
  }
  return params;
}

/** 把服务端返回对象按字段名归一化（大小写不敏感），用于表单回显 */
function normalizeModel(data: Record<string, unknown> | null | undefined, fields: FieldMapping[]): Record<string, unknown> {
  const model: Record<string, unknown> = {};
  if (!data) return model;
  for (const field of fields) {
    const value = getFieldValue(data, field.field.name);
    if (value !== undefined) model[field.field.name] = value;
  }
  return model;
}

/** 表头排序仅对简单字段开放 */
function isSortable(field: FieldMapping): boolean {
  return !field.field.url && !field.field.virtual && field.widget !== 'readonly';
}

const FORMAT_EXT: Record<string, string> = { Excel: '.xlsx', Csv: '.csv', Json: '.json', Xml: '.xml', Zip: '.zip' };

export default function DynamicPage() {
  const location = useLocation();
  const type = location.pathname.replace(/\/+$/, '') || '/';
  const store = usePageStore(type);
  const confirm = useConfirm();
  const userInfo = useUserStore((state) => state.userInfo);

  const listFieldsRaw = store((state) => state.listFields);
  const searchFields = store((state) => state.searchFields);
  const addFields = store((state) => state.addFields);
  const editFields = store((state) => state.editFields);
  const detailFields = store((state) => state.detailFields);
  const pkField = store((state) => state.pkField);
  const data = store((state) => state.tableData);
  const statData = store((state) => state.statData);
  const formLoading = store((state) => state.formLoading);
  const pagination = store((state) => state.pagination);
  const pageSetting = store((state) => state.pageSetting);
  const toolbar = store((state) => state.toolbar);
  const preset = store((state) => state.preset);
  const canAdd = store((state) => state.canAdd);
  const canEdit = store((state) => state.canEdit);
  const canDelete = store((state) => state.canDelete);
  const canExport = store((state) => state.canExport);
  const canImport = store((state) => state.canImport);
  const canDevelop = store((state) => state.canDevelop);
  const chartData = store((state) => state.chartList);

  const [prefs, setPrefs] = useState<ColumnPrefs | null>(null);
  const [searchForm, setSearchForm] = useState<Record<string, unknown>>({});
  const [searchParams, setSearchParams] = useState<Record<string, unknown>>({});
  const [fixedParams, setFixedParams] = useState<Record<string, unknown>>({});
  const [sortField, setSortField] = useState('');
  const [sortDesc, setSortDesc] = useState(false);
  const [view, setView] = useState<ViewMode>('table');
  const [selected, setSelected] = useState<Array<string | number>>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [advancedAnchor, setAdvancedAnchor] = useState<null | HTMLElement>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<'add' | 'edit'>('add');
  const [editId, setEditId] = useState<string | number | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [formError, setFormError] = useState('');
  const [pageError, setPageError] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState<Record<string, unknown>>({});

  const importRef = useRef<HTMLInputElement>(null);
  const chartRefs = useRef<Array<HTMLDivElement | null>>([]);
  const chartInstances = useRef<echarts.ECharts[]>([]);

  // 首次加载：字段元数据 + 列偏好 + 初始查询
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const urlParams = readUrlParams(location.search);
      setFixedParams(urlParams);
      try {
        await store.getState().loadFields();
      } catch (error) {
        setPageError((error as Error)?.message || t('页面暂不支持'));
        notify.error((error as Error)?.message || t('页面暂不支持'));
        return;
      }
      if (cancelled) return;

      const stored = await loadColumnPrefs(type);
      if (cancelled) return;
      setPrefs(stored);

      const current = store.getState();
      const initial: Record<string, unknown> = { ...urlParams };
      for (const field of current.searchFields) {
        const value = getFieldValue(urlParams, field.field.name);
        if (value !== undefined) initial[field.field.name] = value;
      }
      setSearchForm(initial);
      setSearchParams(initial);
      setAiListQuery(type, initial);

      const tree = detectTreeField(current.listFields, current.pkField);
      current.setPagination(1, tree ? 1000 : current.pagination.pageSize);
      await current.loadData(initial);
    };
    void run();
    return () => {
      cancelled = true;
    };
    // store 实例按 type 缓存，type 变化时重新加载
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, location.search]);

  // 用户信息异步到达：重新装载字段元数据，让动作权限（新增/编辑/删除）按真实角色生效
  useEffect(() => {
    if (!userInfo) return;
    if (!store.getState().listFields.length && !store.getState().searchFields.length) return;
    void store.getState().loadFields();
    // 仅在用户身份变化时重算权限
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userInfo?.id, userInfo?.isSystemAdmin, userInfo?.permission]);

  // 列偏好应用
  const allFields = useMemo(() => applyColumnPrefs(listFieldsRaw, prefs), [listFieldsRaw, prefs]);
  const visibleFields = useMemo(() => filterVisibleFields(allFields), [allFields]);
  const visibleNames = useMemo(() => visibleFields.map((field) => field.field.name), [visibleFields]);

  // 树形父字段：preset.treeBy 显式指定（false 关闭），否则按 ParentId 等命名自动识别
  const treeField = useMemo(() => {
    if (preset?.treeBy === false) return undefined;
    if (typeof preset?.treeBy === 'string' && preset.treeBy) return preset.treeBy;
    return detectTreeField(listFieldsRaw, pkField);
  }, [preset, listFieldsRaw, pkField]);

  const treeRows = useMemo(
    () => (treeField ? buildTreeRows(data, pkField, treeField) : (data as TreeRow[])),
    [treeField, data, pkField],
  );

  // 默认展开有子节点的根
  useEffect(() => {
    if (!treeField) return;
    setExpanded(new Set(treeRows.filter((row) => row.children?.length).map((row) => String(getFieldValue(row, pkField)))));
    // 仅在树/数据变化时重置展开状态
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [treeField, data]);

  // 图表初始化/释放
  useEffect(() => {
    if (view !== 'chart') return;
    const list = normalizeChartList(chartData);
    list.forEach((option, index) => {
      const element = chartRefs.current[index];
      if (!element) return;
      chartInstances.current[index]?.dispose();
      const instance = echarts.init(element);
      instance.setOption(option as echarts.EChartsOption);
      chartInstances.current[index] = instance;
    });
    const resize = () => chartInstances.current.forEach((instance) => instance?.resize());
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      chartInstances.current.forEach((instance) => instance?.dispose());
      chartInstances.current = [];
    };
  }, [chartData, view]);

  // 新增表单不展示主键与拦截器自动填充字段（与 MVC 口径一致）
  const createFields = useMemo(
    () =>
      addFields.filter(
        (field) =>
          !field.field.primaryKey &&
          !/^(CreateTime|CreateUser|UpdateTime|UpdateUser|CreateIP|UpdateIP|CreateUserId|UpdateUserId)$/i.test(
            field.field.name,
          ),
      ),
    [addFields],
  );

  // AI 填表：cube:ai-fill-form
  useEffect(() => {
    const onFill = (event: Event) => {
      const detail = (event as CustomEvent<{ values?: Record<string, unknown> }>).detail;
      if (!detail?.values) return;
      const targetFields = dialogOpen ? (dialogMode === 'edit' ? editFields : createFields) : createFields;
      const next: Record<string, unknown> = {};
      let count = 0;
      for (const field of targetFields) {
        const value = getFieldValue(detail.values, field.field.name);
        if (value !== undefined && value !== null && value !== '') {
          next[field.field.name] = value === 'true' ? true : value === 'false' ? false : value;
          count += 1;
        }
      }
      if (!count) {
        notify.warning(t('AI 未返回可填充的字段'));
        return;
      }
      if (!dialogOpen) {
        setDialogMode('add');
        setEditId(null);
        setForm(next);
        setFormError('');
        setDialogOpen(true);
      } else {
        setForm((prev) => ({ ...prev, ...next }));
      }
      notify.success(t('AI 已预填 {{count}} 个字段，请检查后保存', { count }));
    };
    window.addEventListener('cube:ai-fill-form', onFill);
    return () => window.removeEventListener('cube:ai-fill-form', onFill);
  }, [createFields, dialogMode, dialogOpen, editFields]);

  /** 带排序/固定条件的查询参数 */
  const withSort = useCallback(
    (params: Record<string, unknown>) => ({
      ...fixedParams,
      ...params,
      ...(sortField ? { sort: sortField, desc: sortDesc } : {}),
    }),
    [fixedParams, sortField, sortDesc],
  );

  const reload = useCallback(async () => {
    await store.getState().loadData(withSort(searchParams));
  }, [searchParams, store, withSort]);

  const applySearch = useCallback(() => {
    setSearchParams(searchForm);
    setAiListQuery(type, searchForm);
    store.getState().setPagination(1);
    void store.getState().loadData(withSort(searchForm));
  }, [searchForm, store, type, withSort]);

  const resetSearch = useCallback(() => {
    setSearchForm({});
    setSearchParams({});
    setAiListQuery(type, {});
    store.getState().setPagination(1);
    void store.getState().loadData(withSort({}));
  }, [store, type, withSort]);

  const changeSort = (field: FieldMapping) => {
    const name = field.field.name;
    const desc = sortField === name ? !sortDesc : false;
    setSortField(name);
    setSortDesc(desc);
    store.getState().setPagination(1);
    void store.getState().loadData({ ...fixedParams, ...searchParams, sort: name, desc });
  };

  const changePage = (page: number, pageSize: number) => {
    store.getState().setPagination(page + 1, pageSize);
    void store.getState().loadData(withSort(searchParams));
  };

  // 导出：axios 携带令牌获取文件流；携带当前搜索与排序，后端据此全量导出
  const handleExport = async (format: string) => {
    try {
      const response = await api.client.get(`${type}/export`, {
        params: { format, ...withSort(searchParams) },
        responseType: 'blob',
      });
      const blob = response.data as Blob;
      const name = type.split('/').filter(Boolean).pop() || 'export';
      downloadBlob(blob, `${name}_${dateStamp()}${blobExt(blob.type) || FORMAT_EXT[format] || '.dat'}`);
      notify.success(t('导出成功'));
    } catch (error) {
      notify.error((error as Error)?.message || t('导出失败'));
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      await store.getState().importFile(file);
      notify.success(t('导入成功'));
      void reload();
    } catch (error) {
      notify.error((error as Error)?.message || t('导入失败'));
    }
  };

  const handleDeleteAll = async () => {
    if (!Object.keys(searchParams).length) {
      notify.warning(t('请先设置查询条件，避免误删全部数据'));
      return;
    }
    const ok = await confirm({
      title: t('删除全部'),
      content: t('确定删除当前查询条件下的所有数据吗？此操作不可恢复！'),
      okText: t('删除'),
      danger: true,
    });
    if (!ok) return;
    try {
      await store.getState().deleteAll(searchParams);
      notify.success(t('删除成功'));
      setSelected([]);
      void reload();
    } catch (error) {
      notify.error((error as Error)?.message || t('删除失败'));
    }
  };

  const handleDevelop = async (act: string) => {
    setAdvancedAnchor(null);
    if (act === 'Clear') {
      const ok = await confirm({
        title: t('清空数据表'),
        content: t('确定删除数据表所有数据并不可恢复？确认清空？'),
        okText: t('清空'),
        danger: true,
      });
      if (!ok) return;
    }
    try {
      const response = await api.client.get(`${type}/Develop`, {
        params: { act },
        ...(act === 'BackupAndExport' ? { responseType: 'blob' as const } : {}),
      });
      if (act === 'BackupAndExport') {
        const blob = response.data as Blob;
        const name = type.split('/').filter(Boolean).pop() || 'export';
        downloadBlob(blob, `${name}_${dateStamp()}.gz`);
        notify.success(t('备份导出成功'));
        return;
      }
      const message = (response.data as { message?: string })?.message;
      notify.success(message || t('操作成功'));
      if (act === 'Restore' || act === 'Clear') void reload();
    } catch (error) {
      notify.error((error as Error)?.message || t('操作失败'));
    }
  };

  const handleMetaAction = async (item: ToolbarItem, file?: File) => {
    const url = item.url || (item.action ? `${type}/${item.action}` : '');
    if (!url) return;
    if (item.confirm) {
      const ok = await confirm({ title: item.confirm, okText: t('确定'), danger: true });
      if (!ok) return;
    }
    const payload: Record<string, string> = {};
    for (const field of item.include ?? []) {
      if (field.toLowerCase() === 'keys') payload.keys = selected.join(',');
      else if (field in searchParams) payload[field] = String(searchParams[field]);
    }
    try {
      let response: { data: unknown };
      if (file) {
        const body = new FormData();
        body.append('file', file);
        Object.entries(payload).forEach(([key, value]) => body.append(key, value));
        response = await api.client.post(url, body);
      } else if ((item.method || 'GET').toUpperCase() === 'GET') {
        response = await api.client.get(url, { params: payload });
      } else {
        response = await api.client.post(url, new URLSearchParams(payload));
      }
      const envelope = (response.data ?? {}) as { message?: string; data?: Record<string, unknown> };
      if (envelope.message) notify.success(envelope.message);
      const body = envelope.data ?? {};
      if (body.refresh === true || body.url === '[refresh]') void reload();
      else if (body.url) window.location.href = String(body.url);
    } catch (error) {
      notify.error((error as Error)?.message || t('操作失败'));
    }
  };

  // 新增/编辑
  const openAdd = () => {
    setDialogMode('add');
    setEditId(null);
    setForm({});
    setFormError('');
    setDialogOpen(true);
  };

  const openEdit = async (row: Record<string, unknown>) => {
    const fields = editFields.length ? editFields : createFields;
    const id = getFieldValue(row, pkField) as string | number;
    setDialogMode('edit');
    setEditId(id);
    setFormError('');
    try {
      const detail = await store.getState().getDetail<Record<string, unknown>>(id);
      setForm(normalizeModel(detail, fields));
    } catch {
      setForm(normalizeModel(row, fields));
    }
    setDialogOpen(true);
  };

  const openDetail = async (row: Record<string, unknown>) => {
    const fields = detailFields.length ? detailFields : visibleFields;
    const id = getFieldValue(row, pkField) as string | number;
    setDetailData(normalizeModel(row, fields));
    setDetailOpen(true);
    try {
      const detail = await store.getState().getDetail<Record<string, unknown>>(id);
      setDetailData(normalizeModel(detail, fields));
    } catch {
      /* 详情接口失败时保留行数据 */
    }
  };

  const submitForm = async () => {
    const fields = dialogMode === 'edit' ? (editFields.length ? editFields : createFields) : createFields;
    const errors = validateFormFields(fields, form);
    if (errors.length) {
      setFormError(errors.map((item) => item.message).join('；'));
      return;
    }
    setFormError('');
    try {
      const payload = { ...form } as Record<string, unknown>;
      if (dialogMode === 'edit' && editId !== null) payload[pkField] = editId;
      if (dialogMode === 'edit') await store.getState().update(payload);
      else await store.getState().add(payload);
      notify.success(dialogMode === 'edit' ? t('更新成功') : t('新增成功'));
      setDialogOpen(false);
      void reload();
    } catch (error) {
      const fieldErrors = (error as { fieldErrors?: Array<{ message: string }> })?.fieldErrors;
      setFormError(
        fieldErrors?.length ? fieldErrors.map((item) => item.message).join('；') : (error as Error)?.message || t('保存失败'),
      );
    }
  };

  const deleteRow = async (row: Record<string, unknown>) => {
    const id = getFieldValue(row, pkField) as string | number;
    const ok = await confirm({ title: t('确定删除该记录吗？'), okText: t('删除'), danger: true });
    if (!ok) return;
    try {
      await store.getState().remove(id);
      notify.success(t('删除成功'));
      void reload();
    } catch (error) {
      notify.error((error as Error)?.message || t('删除失败'));
    }
  };

  const restoreRow = async (row: Record<string, unknown>) => {
    const id = getFieldValue(row, pkField) as string | number;
    try {
      await store.getState().restore(id);
      notify.success(t('已恢复'));
      void reload();
    } catch (error) {
      notify.error((error as Error)?.message || t('操作失败'));
    }
  };

  const deleteSelected = async () => {
    if (!selected.length) return;
    const ok = await confirm({
      title: t('确定删除选中的 {{count}} 条数据吗？', { count: selected.length }),
      okText: t('删除'),
      danger: true,
    });
    if (!ok) return;
    try {
      await store.getState().deleteSelect(selected);
      notify.success(t('删除成功'));
      setSelected([]);
      void reload();
    } catch (error) {
      notify.error((error as Error)?.message || t('删除失败'));
    }
  };

  const changeView = (next: ViewMode) => {
    setView(next);
    if (next === 'chart') void store.getState().loadChart();
  };

  const refreshPrefs = async () => setPrefs(await loadColumnPrefs(type));

  // 软删除字段（恢复按钮）
  const softDeleteField = useMemo(
    () => listFieldsRaw.find((field) => /^(deleted|isdeleted)$/i.test(field.field.name))?.field.name,
    [listFieldsRaw],
  );

  // 配置页：无列表字段但有编辑表单时按 ConfigController 渲染
  const isConfigPage = !listFieldsRaw.length && (editFields.length > 0 || addFields.length > 0);
  if (isConfigPage) return <ConfigPage type={type} />;

  if (pageError && !listFieldsRaw.length) {
    return (
      <Alert severity="warning" action={<Button onClick={() => window.location.reload()}>{t('重试')}</Button>}>
        {`${t('该页面暂不支持当前皮肤，请返回工作台。')}${pageError ? `（${pageError}）` : ''}`}
      </Alert>
    );
  }

  const selectionEnabled = pageSetting?.enableSelect !== false && (canDelete || canEdit);
  const selectableIds = data.map((row) => getFieldValue(row, pkField) as string | number).filter((id) => id !== undefined);
  const allSelected = selectableIds.length > 0 && selected.length === selectableIds.length;

  const renderCell = (row: Record<string, unknown>, mapping: FieldMapping) => {
    const field = mapping.field;
    const value = field.valueField
      ? (getFieldValue(row, field.valueField) ?? getFieldValue(row, field.name))
      : getFieldValue(row, field.name);

    if (field.dataSource && Object.keys(field.dataSource).length) {
      return String(field.dataSource[String(value ?? '')] ?? value ?? '');
    }
    if (mapping.widget === 'switch') {
      return <Chip size="small" label={value ? t('是') : t('否')} color={value ? 'success' : 'default'} />;
    }
    if (field.url) {
      const href = resolveUrl(field.url, row);
      const text = field.text
        ? field.text.replace(/\{(\w+)\}/g, (_, key: string) => String(getFieldValue(row, key) ?? ''))
        : String(value ?? '');
      return (
        <Box
          component="a"
          href={href}
          target={field.target || '_self'}
          sx={{ color: 'primary.main' }}
          onClick={(event: MouseEvent) => {
            if (field.dataAction === 'action') {
              event.preventDefault();
              void api.client.get(href).then(() => {
                notify.success(t('操作成功'));
                void reload();
              });
            }
          }}
        >
          {text}
        </Box>
      );
    }

    const control = resolveCellControl(field);
    if (control === 'boolean') {
      const yes = value === true || value === 'true' || value === 1;
      return <Chip size="small" label={yes ? t('是') : t('否')} color={yes ? 'success' : 'default'} />;
    }
    if (control === 'image' && value) {
      return <Avatar src={String(value)} variant="rounded" sx={{ width: 28, height: 28 }} />;
    }
    if (control === 'color' && value) {
      return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <Box sx={{ width: 16, height: 16, borderRadius: 0.5, bgcolor: String(value), border: 1, borderColor: 'divider' }} />
          <Typography variant="body2">{String(value)}</Typography>
        </Box>
      );
    }
    const text = formatFieldValue(value, field);
    if (field.maxWidth && text.length > field.maxWidth) {
      return (
        <Tooltip title={text}>
          <span>{`${text.slice(0, field.maxWidth)}…`}</span>
        </Tooltip>
      );
    }
    return text;
  };

  const actionCell = (row: Record<string, unknown>, deleted: boolean) => (
    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
      <Tooltip title={t('详情')}>
        <IconButton size="small" onClick={() => void openDetail(row)}>
          <Visibility fontSize="small" />
        </IconButton>
      </Tooltip>
      {canEdit ? (
        <Tooltip title={t('编辑')}>
          <IconButton size="small" onClick={() => void openEdit(row)}>
            <EditIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      ) : null}
      {canDelete && deleted ? (
        <Tooltip title={t('恢复')}>
          <IconButton size="small" color="success" onClick={() => void restoreRow(row)}>
            <Restore fontSize="small" />
          </IconButton>
        </Tooltip>
      ) : null}
      {canDelete ? (
        <Tooltip title={t('删除')}>
          <IconButton size="small" color="error" onClick={() => void deleteRow(row)}>
            <Delete fontSize="small" />
          </IconButton>
        </Tooltip>
      ) : null}
    </TableCell>
  );

  const renderTreeRows = (rows: TreeRow[], level = 0): ReactElement[] =>
    rows.flatMap((row) => {
      const id = getFieldValue(row, pkField) as string | number;
      const key = String(id);
      const children = row.children ?? [];
      const isExpanded = expanded.has(key);
      const deleted = softDeleteField
        ? getFieldValue(row, softDeleteField) === true || getFieldValue(row, softDeleteField) === 'true'
        : false;

      const main = (
        <TableRow
          key={key}
          hover
          selected={selected.includes(id)}
          onDoubleClick={() => pageSetting?.enableTableDoubleClick !== false && void openEdit(row)}
        >
          {selectionEnabled ? (
            <TableCell padding="checkbox">
              <Checkbox
                checked={selected.includes(id)}
                onChange={() =>
                  setSelected((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
                }
              />
            </TableCell>
          ) : null}
          {visibleFields.map((mapping, index) => (
            <TableCell
              key={mapping.field.name}
              align={resolveColumnAlign(mapping.field)}
              sx={{ width: resolveColumnWidth(mapping.field), minWidth: resolveColumnWidth(mapping.field) }}
            >
              {index === 0 ? (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, pl: level * 2 }}>
                  {children.length ? (
                    <IconButton
                      size="small"
                      sx={{ p: 0.25 }}
                      aria-label={isExpanded ? t('收起') : t('展开')}
                      onClick={() =>
                        setExpanded((prev) => {
                          const next = new Set(prev);
                          if (next.has(key)) next.delete(key);
                          else next.add(key);
                          return next;
                        })
                      }
                    >
                      {isExpanded ? <ExpandMore fontSize="small" /> : <ChevronRight fontSize="small" />}
                    </IconButton>
                  ) : (
                    <Box sx={{ width: 22 }} />
                  )}
                  {renderCell(row, mapping)}
                </Box>
              ) : (
                renderCell(row, mapping)
              )}
            </TableCell>
          ))}
          {actionCell(row, deleted)}
        </TableRow>
      );

      return isExpanded && children.length ? [main, ...renderTreeRows(children, level + 1)] : [main];
    });

  return (
    <Box>
      {/* 搜索区 */}
      {searchFields.length ? (
        <Card sx={{ mb: 2 }}>
          <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
            <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap alignItems="center">
              {searchFields.map((mapping) => {
                const field = mapping.field;
                const values = [field.name, ...(field.kind === 'range' && field.end ? [field.end] : [])];
                return values.map((name, index) => (
                  <Box key={name} sx={{ minWidth: 180 }}>
                    <FieldInput
                      mapping={mapping}
                      value={searchForm[name] ?? ''}
                      onChange={(value) => setSearchForm((prev) => ({ ...prev, [name]: value }))}
                      label={`${field.displayName || field.name}${
                        values.length > 1 ? (index === 0 ? '（起）' : '（止）') : ''
                      }`}
                      size="small"
                    />
                  </Box>
                ));
              })}
              <Button variant="contained" startIcon={<Search />} onClick={applySearch}>
                {t('搜索')}
              </Button>
              <Button onClick={resetSearch}>{t('重置')}</Button>
            </Stack>
          </CardContent>
        </Card>
      ) : null}

      {/* 工具栏 */}
      <Toolbar disableGutters sx={{ gap: 1, mb: 1, flexWrap: 'wrap' }}>
        {canAdd ? (
          <Button variant="contained" startIcon={<Add />} onClick={openAdd}>
            {t('新增')}
          </Button>
        ) : null}
        {canDelete && selected.length ? (
          <Button color="error" startIcon={<Delete />} onClick={() => void deleteSelected()}>
            {t('删除选中')} ({selected.length})
          </Button>
        ) : null}
        <Tooltip title={t('刷新')}>
          <IconButton onClick={() => void reload()} aria-label={t('刷新')}>
            <Refresh />
          </IconButton>
        </Tooltip>

        {(toolbar ?? []).map((item) => {
          const needKeys = item.requiresSelection || (item.include ?? []).some((key) => key.toLowerCase() === 'keys');
          const disabled = needKeys && !selected.length;
          if (item.kind === 'link') {
            return (
              <Button key={item.name} href={item.url || '#'} target={item.target || '_self'} disabled={disabled}>
                {item.displayName || item.name}
              </Button>
            );
          }
          if (item.kind === 'upload') {
            return (
              <Button key={item.name} component="label" disabled={disabled}>
                {item.displayName || item.name}
                <input
                  type="file"
                  hidden
                  accept={item.accept}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void handleMetaAction(item, file);
                  }}
                />
              </Button>
            );
          }
          return (
            <Button key={item.name} disabled={disabled} onClick={() => void handleMetaAction(item)}>
              {item.displayName || item.name}
            </Button>
          );
        })}

        <Box sx={{ flexGrow: 1 }} />
        <ColumnSetting
          type={type}
          allFields={allFields}
          visibleFields={visibleNames}
          onSaved={() => void refreshPrefs()}
        />
        <Button variant="outlined" size="small" onClick={() => changeView(toggleListView(view) as ViewMode)}>
          {view === 'table' ? t('图表') : t('表格')}
        </Button>
        <Button size="small" endIcon={<ArrowDropDown />} onClick={(event) => setAdvancedAnchor(event.currentTarget)}>
          {t('高级')}
        </Button>
        <Menu anchorEl={advancedAnchor} open={!!advancedAnchor} onClose={() => setAdvancedAnchor(null)}>
          {canExport
            ? EXPORT_FORMATS.map((format) => (
                <MuiMenuItem key={format.key} onClick={() => void handleExport(format.key)}>
                  <ListItemIcon sx={{ minWidth: 32 }}>
                    <Download fontSize="small" />
                  </ListItemIcon>
                  <ListItemText>{format.label}</ListItemText>
                </MuiMenuItem>
              ))
            : null}
          {/* 图标导出入口（兼容旧的导出下拉锚点） */}
          {canImport ? (
            <MuiMenuItem
              onClick={() => {
                setAdvancedAnchor(null);
                importRef.current?.click();
              }}
            >
              <ListItemIcon sx={{ minWidth: 32 }}>
                <Upload fontSize="small" />
              </ListItemIcon>
              <ListItemText>{t('导入文件')}</ListItemText>
            </MuiMenuItem>
          ) : null}
          {canDelete ? (
            <>
              <Divider />
              <MuiMenuItem
                onClick={() => {
                  setAdvancedAnchor(null);
                  void handleDeleteAll();
                }}
              >
                <ListItemIcon sx={{ minWidth: 32 }}>
                  <Delete fontSize="small" color="error" />
                </ListItemIcon>
                <ListItemText sx={{ color: 'error.main' }}>{t('删除全部')}</ListItemText>
              </MuiMenuItem>
            </>
          ) : null}
          {canDevelop ? (
            <>
              <Divider />
              <MuiMenuItem onClick={() => void handleDevelop('Backup')}>{t('备份')}</MuiMenuItem>
              <MuiMenuItem onClick={() => void handleDevelop('Restore')}>{t('还原')}</MuiMenuItem>
              <MuiMenuItem onClick={() => void handleDevelop('BackupAndExport')}>{t('备份导出')}</MuiMenuItem>
              <MuiMenuItem onClick={() => void handleDevelop('Clear')} sx={{ color: 'error.main' }}>
                {t('清空数据表')}
              </MuiMenuItem>
            </>
          ) : null}
        </Menu>
        <input ref={importRef} type="file" hidden accept=".xls,.xlsx,.csv,.json,.zip" onChange={handleImportFile} />
      </Toolbar>

      {view === 'chart' ? (
        <Card>
          <CardContent>
            {normalizeChartList(chartData).length ? (
              normalizeChartList(chartData).map((_, index) => (
                <div
                  key={index}
                  ref={(element) => {
                    chartRefs.current[index] = element;
                  }}
                  style={{ width: '100%', height: 400 }}
                />
              ))
            ) : (
              <Typography color="text.secondary" sx={{ py: 6, textAlign: 'center' }}>
                {t('暂无图表')}
              </Typography>
            )}
          </CardContent>
        </Card>
      ) : (
        <TableContainer component={Paper}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                {selectionEnabled ? (
                  <TableCell padding="checkbox">
                    <Checkbox
                      checked={allSelected}
                      indeterminate={selected.length > 0 && !allSelected}
                      onChange={(event) =>
                        setSelected(event.target.checked ? (selectableIds as Array<string | number>) : [])
                      }
                    />
                  </TableCell>
                ) : null}
                {visibleFields.map((mapping) => {
                  const field = mapping.field;
                  return (
                    <TableCell
                      key={field.name}
                      align={resolveColumnAlign(field)}
                      sx={{ width: resolveColumnWidth(field), minWidth: resolveColumnWidth(field), whiteSpace: 'nowrap' }}
                    >
                      {isSortable(mapping) ? (
                        <TableSortLabel
                          active={sortField === field.name}
                          direction={sortField === field.name && sortDesc ? 'desc' : 'asc'}
                          onClick={() => changeSort(mapping)}
                        >
                          {field.header || field.displayName || field.name}
                        </TableSortLabel>
                      ) : (
                        field.header || field.displayName || field.name
                      )}
                    </TableCell>
                  );
                })}
                <TableCell align="right">{t('操作')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {treeField
                ? renderTreeRows(treeRows)
                : data.map((row) => {
                    const id = getFieldValue(row, pkField) as string | number;
                    const deleted = softDeleteField
                      ? getFieldValue(row, softDeleteField) === true || getFieldValue(row, softDeleteField) === 'true'
                      : false;
                    return (
                      <TableRow
                        key={id}
                        hover
                        selected={selected.includes(id)}
                        onDoubleClick={() => pageSetting?.enableTableDoubleClick !== false && void openEdit(row)}
                      >
                        {selectionEnabled ? (
                          <TableCell padding="checkbox">
                            <Checkbox
                              checked={selected.includes(id)}
                              onChange={() =>
                                setSelected((prev) =>
                                  prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
                                )
                              }
                            />
                          </TableCell>
                        ) : null}
                        {visibleFields.map((mapping) => (
                          <TableCell
                            key={mapping.field.name}
                            align={resolveColumnAlign(mapping.field)}
                            sx={{ width: resolveColumnWidth(mapping.field), minWidth: resolveColumnWidth(mapping.field) }}
                          >
                            {renderCell(row, mapping)}
                          </TableCell>
                        ))}
                        {actionCell(row, deleted)}
                      </TableRow>
                    );
                  })}
              {!data.length ? (
                <TableRow>
                  <TableCell
                    colSpan={visibleFields.length + (selectionEnabled ? 1 : 0) + 1}
                    align="center"
                    sx={{ py: 6, color: 'text.secondary' }}
                  >
                    {t('暂无数据')}
                  </TableCell>
                </TableRow>
              ) : null}
              {statData ? (
                <TableRow sx={{ bgcolor: 'action.hover' }}>
                  {selectionEnabled ? <TableCell /> : null}
                  {visibleFields.map((mapping) => (
                    <TableCell key={mapping.field.name} sx={{ fontWeight: 600 }}>
                      {mapping.field.primaryKey
                        ? t('合计')
                        : formatFieldValue(getFieldValue(statData, mapping.field.name), mapping.field)}
                    </TableCell>
                  ))}
                  <TableCell />
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {!treeField ? (
        <TablePagination
          component="div"
          count={pagination.totalCount}
          page={Math.max(pagination.pageIndex - 1, 0)}
          rowsPerPage={pagination.pageSize}
          rowsPerPageOptions={[10, 20, 50, 100]}
          onPageChange={(_, page) => changePage(page, pagination.pageSize)}
          onRowsPerPageChange={(event) => changePage(0, Number(event.target.value))}
          labelRowsPerPage={t('每页行数')}
        />
      ) : null}

      {/* 新增/编辑弹窗 */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{dialogMode === 'edit' ? t('编辑') : t('新增')}</DialogTitle>
        <DialogContent>
          {formError ? (
            <Alert severity="error" sx={{ mt: 1, mb: 1 }}>
              {formError}
            </Alert>
          ) : null}
          <Stack spacing={2} sx={{ mt: 1 }}>
            {(dialogMode === 'edit' ? (editFields.length ? editFields : createFields) : createFields).map((mapping) => (
              <FieldInput
                key={mapping.field.name}
                mapping={mapping}
                value={form[mapping.field.name] ?? ''}
                onChange={(value) => setForm((prev) => ({ ...prev, [mapping.field.name]: value }))}
                label={mapping.field.displayName || mapping.field.name}
              />
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>{t('取消')}</Button>
          <Button variant="contained" disabled={formLoading} onClick={() => void submitForm()}>
            {t('保存')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* 详情弹窗 */}
      <Dialog open={detailOpen} onClose={() => setDetailOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{t('详情')}</DialogTitle>
        <DialogContent>
          <Table size="small">
            <TableBody>
              {(detailFields.length ? detailFields : visibleFields).map((mapping) => (
                <TableRow key={mapping.field.name}>
                  <TableCell sx={{ fontWeight: 600, width: 160 }}>{mapping.field.displayName || mapping.field.name}</TableCell>
                  <TableCell sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {formatFieldValue(getFieldValue(detailData, mapping.field.name), mapping.field)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetailOpen(false)}>{t('关闭')}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
