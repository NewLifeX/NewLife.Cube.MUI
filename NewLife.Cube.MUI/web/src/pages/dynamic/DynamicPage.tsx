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
  Grid,
  IconButton,
  LinearProgress,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem as MuiMenuItem,
  Paper,
  Skeleton,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  type SxProps,
  type Theme,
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
import { BarChart, BoxplotChart, CandlestickChart, LineChart, MapChart, PieChart, ScatterChart } from 'echarts/charts';
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  TitleComponent,
  ToolboxComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components';
import { LabelLayout } from 'echarts/features';
import { CanvasRenderer } from 'echarts/renderers';
import {
  EXPORT_FORMATS,
  getFieldValue,
  mapValueKey,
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
import UserSearchSelect from '@/components/UserSearchSelect';
import PageHeader, { type PagePermissionHint } from '@/components/PageHeader';
import ColumnSetting from '@/components/ColumnSetting';
import { findMenuItem, findMenuRemark, flattenMenus } from '@/utils/menuSearch';
import ConfigPage from '@/pages/config/ConfigPage';
import ErrorPage from '@/pages/error/ErrorPage';
import { useConfirm } from '@/components/ConfirmProvider';
import { usePageStore } from '@/hooks/usePageStore';
import { useUserStore } from '@/stores/user';
import { applyColumnPrefs, filterVisibleFields, loadColumnPrefs, type ColumnPrefs } from '@/utils/columnPrefs';
import { buildTreeRows, detectTreeField, type TreeRow } from '@/utils/treeData';
import { isUserSearchField, normalizeSearchParams, planSearchField, searchParamName, splitSearchFields } from '@/utils/searchFields';
import { columnCellStyle, planColumnWidth, shouldShowFullText } from '@/utils/columnWidth';
import { chartsNeedMap, probeCharts } from '@/utils/chartGate';
import { CHINA_MAP_NAME, ensureChinaMap, normalizeMapChartOption } from '@/utils/chinaMap';
import { isAuditList, classifyFieldPurpose as classifyPurpose, isDetailColumn, orderAuditFields, toDetailText } from '@/utils/logView';
import { formatFieldValue, formatJsonText, linkTemplateHasValue, resolveCellControl } from '@/utils/format';
import { coerceFormValues, groupFieldsByCategory, normalizeFormModel, validateFormFields } from '@/utils/form';
import { blobExt, dateStamp, downloadBlob } from '@/utils/download';
import { downloadImportErrorCsv, readApiEnvelope, readImportReport, type ImportReport } from '@/utils/importReport';
import { attachmentUrl, isImagePath } from '@/utils/upload';
import { getFieldRenderer } from '@/utils/fieldRenderers';
import { resolveMenuIcon } from '@/utils/icon';
import { renderMarkdown } from '@/utils/markdown';
import { entityBasePath, setAiListQuery } from '@/utils/route';
import { notify } from '@/stores/notice';
import { t } from '@/i18n';

type ViewMode = 'table' | 'chart';

// 后端 charts 用到的图型与组件全部注册（用 `* as echarts` 时 default 不含图表，须显式 use）
echarts.use([
  TitleComponent,
  TooltipComponent,
  LegendComponent,
  GridComponent,
  DataZoomComponent,
  ToolboxComponent,
  MarkLineComponent,
  MarkPointComponent,
  MarkAreaComponent,
  VisualMapComponent,
  BarChart,
  BoxplotChart,
  CandlestickChart,
  LineChart,
  PieChart,
  ScatterChart,
  MapChart,
  LabelLayout,
  CanvasRenderer,
]);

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

/** 审计详情单元格：单行省略 + 悬浮看全文（内容可能很长，不挂载富文本） */
function AuditDetailCell({ text, plan }: { text: string; plan: ReturnType<typeof planColumnWidth> }) {
  if (!text) return <>—</>;
  const body = (
    <Box component="span" sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
      {text}
    </Box>
  );
  return plan.ellipsis ? <Tooltip title={text}>{body}</Tooltip> : body;
}
export default function DynamicPage() {
  const location = useLocation();
  // /Edit、/Detail/:id 等动作后缀仍归到实体路径，元数据与列表接口按基础路径读取
  const type = entityBasePath(location.pathname);
  const store = usePageStore(type);
  const confirm = useConfirm();
  const userInfo = useUserStore((state) => state.userInfo);
  const menus = useUserStore((state) => state.menus);

  const listFieldsRaw = store((state) => state.listFields);
  const searchFields = store((state) => state.searchFields);
  const addFields = store((state) => state.addFields);
  const editFields = store((state) => state.editFields);
  const detailFields = store((state) => state.detailFields);
  const pkField = store((state) => state.pkField);
  const data = store((state) => state.tableData);
  const statData = store((state) => state.statData);
  const loading = store((state) => state.loading);
  const formLoading = store((state) => state.formLoading);
  const pagination = store((state) => state.pagination);
  const pageSetting = store((state) => state.pageSetting);
  // 当前菜单：优先按地址匹配，地址不一致时回退到 /meta 下发的菜单编号
  const flatMenus = useMemo(() => flattenMenus(menus), [menus]);
  const pageMenu = useMemo(
    () => findMenuItem(flatMenus, location.pathname, pageSetting?.menuId),
    [flatMenus, location.pathname, pageSetting?.menuId],
  );
  const pageTitle = useMemo(
    () => pageMenu?.title || location.pathname.split('/').filter(Boolean).pop() || '',
    [pageMenu, location.pathname],
  );
  const menuRemark = useMemo(
    () => findMenuRemark(flatMenus, location.pathname, pageSetting?.menuId),
    [flatMenus, location.pathname, pageSetting?.menuId],
  );
  const toolbar = store((state) => state.toolbar);
  const preset = store((state) => state.preset);
  const canAdd = store((state) => state.canAdd);
  const canEdit = store((state) => state.canEdit);
  const canDelete = store((state) => state.canDelete);
  const canExport = store((state) => state.canExport);
  const canImport = store((state) => state.canImport);
  const canDevelop = store((state) => state.canDevelop);
  const chartData = store((state) => state.chartList);
  // 页面只读：无编辑权限或后端标记只读，此时行内启停不可点
  const readOnly = !canEdit || pageSetting?.isReadOnly === true;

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
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formDirty, setFormDirty] = useState(false);
  const [pageError, setPageError] = useState('');
  const [listError, setListError] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState<Record<string, unknown>>({});
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [importResult, setImportResult] = useState<{ ok: boolean; message: string; report: ImportReport | null } | null>(null);
  // 图表入口：挂载时探测 /charts，无数据不显示按钮（SPA-30r）
  const [chartReady, setChartReady] = useState(false);

  const importRef = useRef<HTMLInputElement>(null);
  const chartRefs = useRef<Array<HTMLDivElement | null>>([]);
  const chartInstances = useRef<echarts.ECharts[]>([]);

  // 首次加载：字段元数据 + 列偏好 + 初始查询
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const urlParams = readUrlParams(location.search);
      setFixedParams(urlParams);
      // 先等当前用户信息就绪，再按真实权限装载字段，避免菜单短暂只显示开发操作/缺导出入口
      if (!useUserStore.getState().userInfo) {
        try {
          await useUserStore.getState().fetchUserInfo();
        } catch {
          /* 用户信息失败时由页面权限降级与后续 401 处理兜底 */
        }
      }
      try {
        await store.getState().loadFields();
      } catch (error) {
        const status = (error as { response?: { status?: number } })?.response?.status;
        const message = status === 404 ? t('无可用元数据') : (error as Error)?.message || t('页面暂不支持');
        setPageError(message);
        if (status !== 404) notify.error(message);
        return;
      }
      if (cancelled) return;
      {
        const loaded = store.getState();
        if (!loaded.listFields.length && !loaded.editFields.length && !loaded.addFields.length) {
          setPageError(t('无可用元数据'));
          return;
        }
      }

      const stored = await loadColumnPrefs(type);
      if (cancelled) return;
      setPrefs(stored);

      const current = store.getState();
      const initial: Record<string, unknown> = { ...urlParams };
      for (const field of current.searchFields) {
        const name = searchParamName(field);
        const value = getFieldValue(urlParams, name) ?? getFieldValue(urlParams, field.field.name);
        if (value !== undefined) initial[name] = value;
      }
      const normalizedInitial = normalizeSearchParams(initial, current.searchFields);
      setSearchForm(initial);
      setSearchParams(normalizedInitial);
      setAiListQuery(type, normalizedInitial);

      const tree = detectTreeField(current.listFields, current.pkField);
      current.setPagination(1, tree ? 1000 : current.pagination.pageSize);
      try {
        await current.loadData(normalizedInitial);
      } catch (error) {
        if (!cancelled) setListError((error as Error)?.message || t('加载失败'));
      }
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

  // 标签页刷新：重新拉取当前列表
  useEffect(() => {
    const onRefresh = () => {
      void store.getState().loadData(withSort(searchParams));
    };
    window.addEventListener('cube:refresh', onRefresh);
    return () => window.removeEventListener('cube:refresh', onRefresh);
    // withSort/searchParams 变化时重新绑定
  }, [store, searchParams, fixedParams, sortField, sortDesc]);

  // 列偏好应用
  const allFields = useMemo(() => applyColumnPrefs(listFieldsRaw, prefs), [listFieldsRaw, prefs]);
  const visibleFields = useMemo(() => filterVisibleFields(allFields), [allFields]);
  const visibleNames = useMemo(() => visibleFields.map((field) => field.field.name), [visibleFields]);

  // 审计型列表（同时具备结论列与详情列）按结论优先重排（SPA-66r）
  const auditList = useMemo(() => isAuditList(listFieldsRaw), [listFieldsRaw]);
  const displayFields = useMemo(
    () => (auditList ? orderAuditFields(visibleFields) : visibleFields),
    [auditList, visibleFields]);

  // 列宽策略：声明 minWidth/maxWidth 的列按内容自适应，未声明的保持定宽（SPA-21s）
  const columnPlans = useMemo(() => {
    const map = new Map<string, ReturnType<typeof planColumnWidth>>();
    for (const mapping of displayFields) {
      map.set(mapping.field.name, planColumnWidth(mapping.field, resolveColumnWidth(mapping.field)));
    }
    return map;
  }, [displayFields]);
  const planOf = (mapping: FieldMapping) =>
    columnPlans.get(mapping.field.name) ?? planColumnWidth(mapping.field, resolveColumnWidth(mapping.field));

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
    const options = normalizeChartList(chartData);
    if (!options.length) return;
    let disposed = false;
    // 含地图图表时先注册离线中国地图，再渲染（不引用任何在线地图服务）
    const prepare = chartsNeedMap(options)
      ? ensureChinaMap((name, geo) => echarts.registerMap(name, geo as Parameters<typeof echarts.registerMap>[1]))
      : Promise.resolve(true);
    void prepare.then(() => {
      if (disposed) return;
      options.forEach((option, index) => {
        const element = chartRefs.current[index];
        if (!element) return;
        chartInstances.current[index]?.dispose();
        const instance = echarts.init(element);
        instance.setOption(normalizeMapChartOption(option) as echarts.EChartsOption);
        chartInstances.current[index] = instance;
      });
    });
    const resize = () => chartInstances.current.forEach((instance) => instance?.resize());
    window.addEventListener('resize', resize);
    return () => {
      disposed = true;
      window.removeEventListener('resize', resize);
      chartInstances.current.forEach((instance) => instance?.dispose());
      chartInstances.current = [];
    };
  }, [chartData, view]);

  // 图表入口按数据出现：探测 `{prefix}/charts`，无数据不显示图表按钮
  useEffect(() => {
    let cancelled = false;
    // 新版共享包 getChartData 返回 ApiResponse 信封，探测前先取 data 数组
    void probeCharts(() => api.page.getChartData(type).then((res) => res?.data ?? [])).then((ready) => {
      if (!cancelled) setChartReady(ready);
    });
    return () => {
      cancelled = true;
    };
  }, [type]);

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

  const activeFormFields = dialogMode === 'edit' ? (editFields.length ? editFields : createFields) : createFields;

  // 表单按 Category 分组；preset 可指定 columns 与 groupBy
  const formColumns = preset?.form?.columns ?? 2;
  // 弹窗栅格：≥1200 三列、960~1200 两列、<960 单列
  const threeColumns = useMediaQuery('(min-width:1200px)');
  const twoColumns = useMediaQuery('(min-width:960px)');
  const formGroups = useMemo(() => groupFieldsByCategory(activeFormFields, t('常规')), [activeFormFields]);
  // 全部无分类（仅一组）时平铺，不显示分组标题
  const showFormGroupTitle = formGroups.length > 1;
  const detailGroups = useMemo(
    () => groupFieldsByCategory(detailFields.length ? detailFields : visibleFields, t('常规')),
    [detailFields, visibleFields],
  );

  const isWideWidget = (mapping: FieldMapping) =>
    ['textarea', 'code', 'html', 'markdown', 'json', 'image', 'file', 'area', 'timeSpan'].includes(mapping.widget);

  // 关键字项（kind=keyword）固定在查询按钮左侧，不参与条件折叠
  const searchGroups = useMemo(() => splitSearchFields(searchFields), [searchFields]);
  const keywordField = searchGroups.keyword;
  const keywordName = keywordField ? searchParamName(keywordField) : '';
  const conditionFields = searchGroups.conditions;
  // 搜索条件过多时折叠（C-02）
  const visibleSearchFields = searchExpanded ? conditionFields : conditionFields.slice(0, 6);

  // 批量化自定义操作：需要选中行的 toolbar 项
  const batchItems = (toolbar ?? []).filter(
    (item) => item.requiresSelection || (item.include ?? []).some((key) => key.toLowerCase() === 'keys'),
  );
  const toolbarItems = (toolbar ?? []).filter((item) => !batchItems.includes(item));

  // AI 填表：cube:ai-fill-form
  useEffect(() => {
    const onFill = (event: Event) => {
      const detail = (event as CustomEvent<{ values?: Record<string, unknown> }>).detail;
      if (!detail?.values) return;
      const targetFields = dialogOpen ? (dialogMode === 'edit' ? editFields : createFields) : createFields;
      const next: Record<string, unknown> = {};
      let count = 0;
      for (const mapping of targetFields) {
        const key = mapValueKey(mapping.field);
        const value = getFieldValue(detail.values, key);
        if (value !== undefined && value !== null && value !== '') {
          next[key] = value === 'true' ? true : value === 'false' ? false : value;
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
    setListError('');
    try {
      await store.getState().loadData(withSort(searchParams));
    } catch (error) {
      setListError((error as Error)?.message || t('加载失败'));
    }
  }, [searchParams, store, withSort]);

  const applySearch = useCallback(() => {
    const normalized = normalizeSearchParams(searchForm, searchFields);
    setSearchParams(normalized);
    setAiListQuery(type, normalized);
    store.getState().setPagination(1);
    void store.getState().loadData(withSort(normalized));
  }, [searchForm, searchFields, store, type, withSort]);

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
    // 关闭高级菜单，否则 MUI Popover 会把页面其余节点标记 aria-hidden，后续交互不可达
    setAdvancedAnchor(null);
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
      const res = await store.getState().importFile(file);
      const envelope = readApiEnvelope(res);
      const report = readImportReport(res);
      const message = envelope?.message || (res as { message?: string }).message || t('导入成功');
      setImportResult({ ok: true, message, report });
      if (report && report.failed > 0) notify.warning(message);
      else notify.success(message);
      void reload();
    } catch (error) {
      const envelope = readApiEnvelope((error as { response?: unknown })?.response) ?? readApiEnvelope(error);
      const message = envelope?.message || (error as Error)?.message || t('导入文件解析失败');
      notify.error(message);
      setImportResult({ ok: false, message, report: readImportReport((error as { response?: unknown })?.response) });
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
    if (act === 'Clear' || act === 'Restore') {
      const ok = await confirm({
        title: act === 'Clear' ? t('清空数据表') : t('还原备份'),
        content:
          act === 'Clear'
            ? t('确定删除数据表所有数据并不可恢复？确认清空？')
            : t('确定从最近备份还原数据吗？当前数据会被覆盖。'),
        okText: act === 'Clear' ? t('清空') : t('还原'),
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
    setFieldErrors({});
    setFormDirty(false);
    setDialogOpen(true);
  };

  const openEdit = async (row: Record<string, unknown>) => {
    const fields = editFields.length ? editFields : createFields;
    const id = getFieldValue(row, pkField) as string | number;
    setDialogMode('edit');
    setEditId(id);
    setFormError('');
    setFieldErrors({});
    setFormDirty(false);
    try {
      const detail = await store.getState().getDetail<Record<string, unknown>>(id);
      setForm(normalizeFormModel(detail, fields));
    } catch {
      setForm(normalizeFormModel(row, fields));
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
      const map: Record<string, string> = {};
      for (const item of errors) {
        const name = (item as { field?: string }).field;
        if (name) map[name] = item.message;
      }
      setFieldErrors(map);
      setFormError(errors.map((item) => item.message).join('；'));
      return;
    }
    setFormError('');
    setFieldErrors({});
    try {
      const payload = coerceFormValues(fields, form) as Record<string, unknown>;
      if (dialogMode === 'edit' && editId !== null) payload[pkField] = editId;
      if (dialogMode === 'edit') await store.getState().update(payload);
      else await store.getState().add(payload);
      notify.success(dialogMode === 'edit' ? t('更新成功') : t('新增成功'));
      setFormDirty(false);
      setDialogOpen(false);
      void reload();
    } catch (error) {
      const fieldErrors = (error as { fieldErrors?: Array<{ field: string; message: string }> })?.fieldErrors;
      if (fieldErrors?.length) {
        const map: Record<string, string> = {};
        for (const item of fieldErrors) map[item.field] = item.message;
        setFieldErrors(map);
      }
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

  /** 批量启用/停用：POST {type}/enableSelect|disableSelect，主键放 keys */
  const batchEnable = async (enable: boolean) => {
    if (!selected.length) return;
    const ok = await confirm({
      title: enable
        ? t('确认启用选中的 {{count}} 条数据吗？', { count: selected.length })
        : t('确认停用选中的 {{count}} 条数据吗？', { count: selected.length }),
      okText: t('确定'),
      danger: !enable,
    });
    if (!ok) return;
    try {
      const res = await api.client.post(`${type}/${enable ? 'enableSelect' : 'disableSelect'}`, null, {
        params: { keys: selected.join(',') },
      });
      const message = (res.data as { message?: string })?.message;
      notify.success(message || (enable ? t('批量启用成功') : t('批量停用成功')));
      setSelected([]);
      void reload();
    } catch (error) {
      notify.error((error as Error)?.message || (enable ? t('批量启用失败') : t('批量停用失败')));
    }
  };

  /** 行内启用/停用：PUT {type}/{id}，仅提交主键与 Enable，避免整行回写覆盖他人修改 */
  const toggleEnable = async (row: Record<string, unknown>, next: boolean) => {
    const id = getFieldValue(row, pkField) as string | number;
    if (id === undefined || id === null) return;
    try {
      await api.client.put(`${type}/${id}`, { [pkField]: id, Enable: next });
      notify.success(next ? t('已启用') : t('已停用'));
      void reload();
    } catch (error) {
      notify.error((error as Error)?.message || (next ? t('启用失败') : t('停用失败')));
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

  /** 批量启用/停用入口：实体含布尔 Enable 字段、有修改权限且非只读页 */
  const canBatchEnable = useMemo(
    () =>
      canEdit &&
      !readOnly &&
      listFieldsRaw.some(
        (field) => field.field.name.toLowerCase() === 'enable' && /^(boolean|bool)$/i.test(field.field.typeName || ''),
      ),
    [canEdit, readOnly, listFieldsRaw],
  );

  // 配置页：无列表字段但有编辑表单时按 ConfigController 渲染
  const isConfigPage = !listFieldsRaw.length && (editFields.length > 0 || addFields.length > 0);
  if (isConfigPage) return <ConfigPage type={type} />;

  if (pageError && !listFieldsRaw.length) {
    return (
      <ErrorPage
        status="meta"
        page={type}
        message={`${pageError === t('无可用元数据') ? '' : `${pageError} · `}GET ${type}/meta`}
        onRetry={() => window.location.reload()}
      />
    );
  }

  if (!listFieldsRaw.length && !searchFields.length && !addFields.length && !editFields.length) {
    return (
      <Box>
        <Skeleton variant="rounded" height={56} sx={{ mb: 2 }} />
        <Skeleton variant="rounded" height={360} />
      </Box>
    );
  }

  const selectionEnabled = pageSetting?.enableSelect !== false && (canDelete || canEdit);
  const selectableIds = data.map((row) => getFieldValue(row, pkField) as string | number).filter((id) => id !== undefined);
  const allSelected = selectableIds.length > 0 && selected.length === selectableIds.length;

  const pinnedSx = (name: string): SxProps<Theme> => {
    const side = prefs?.pinned?.[name];
    if (!side) return {};
    return {
      position: 'sticky',
      [side]: 0,
      zIndex: 3,
      bgcolor: 'background.paper',
    } as SxProps<Theme>;
  };

  const classColor = (name?: string) => {
    const text = (name || '').toLowerCase();
    if (text.includes('danger') || text.includes('error')) return 'error.main';
    if (text.includes('success') || text.includes('green')) return 'success.main';
    if (text.includes('warning') || text.includes('orange')) return 'warning.main';
    if (text.includes('info') || text.includes('blue')) return 'info.main';
    if (text.includes('muted') || text.includes('gray') || text.includes('grey')) return 'text.secondary';
    return undefined;
  };

  const renderCell = (row: Record<string, unknown>, mapping: FieldMapping) => {
    const field = mapping.field;
    const value = field.valueField
      ? (getFieldValue(row, field.valueField) ?? getFieldValue(row, field.name))
      : getFieldValue(row, field.name);
    const plan = planOf(mapping);

    // 审计型列表的结论列：成功/失败做成醒目标签，比文字更先被看到（SPA-66r）
    if (auditList && classifyPurpose(field) === 'verdict') {
      return renderVerdict(value);
    }

    const custom = getFieldRenderer(field.view);
    if (custom) return custom(value, field, row);

    // 审计详情列（Remark, itemType=html）：压成纯文本，避免 HTML 判空后整列空白（SPA-66r）
    if (auditList && classifyPurpose(field) === 'detail') {
      const detail = toDetailText(value);
      return <AuditDetailCell text={detail} plan={plan} />;
    }

    if (field.dataSource && Object.keys(field.dataSource).length) {
      return String(field.dataSource[String(value ?? '')] ?? value ?? '');
    }
    if (mapping.widget === 'switch') {
      return <Chip size="small" label={value ? t('是') : t('否')} color={value ? 'success' : 'default'} />;
    }
    if (field.url && linkTemplateHasValue(field.url, row)) {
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
      // 启用列渲染为行内开关；其它布尔列保持 Chip
      if (field.name.toLowerCase() === 'enable') {
        return (
          <Switch
            size="small"
            checked={yes}
            disabled={readOnly || !!field.readOnly}
            onChange={(event) => void toggleEnable(row, event.target.checked)}
            slotProps={{ input: { 'aria-label': field.header || field.displayName || field.name } }}
          />
        );
      }
      return <Chip size="small" label={yes ? t('是') : t('否')} color={yes ? 'success' : 'default'} />;
    }
    if (control === 'image' && value) {
      return (
        <Avatar
          src={attachmentUrl(String(value))}
          variant="rounded"
          sx={{ width: 28, height: 28, cursor: 'zoom-in' }}
          onClick={() => window.open(attachmentUrl(String(value)), '_blank', 'noopener')}
        />
      );
    }
    if (control === 'file' && value) {
      return (
        <Box component="a" href={attachmentUrl(String(value))} target="_blank" rel="noopener noreferrer" sx={{ color: 'primary.main' }}>
          {String(value).split('/').pop()}
        </Box>
      );
    }
    if (control === 'icon' && value) {
      const Icon = resolveMenuIcon(String(value));
      return (
        <Tooltip title={String(value)}>
          <Icon fontSize="small" />
        </Tooltip>
      );
    }
    if (control === 'color' && value) {
      return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <Box sx={{ width: 16, height: 16, borderRadius: 0.5, bgcolor: String(value), border: 1, borderColor: 'divider' }} />
          <Typography variant="body2">{String(value)}</Typography>
        </Box>
      );
    }
    const rawText = formatFieldValue(value, field);
    const text = field.maxWidth && rawText.length > field.maxWidth ? `${rawText.slice(0, field.maxWidth)}…` : rawText;
    const color = classColor(field.class);
    // 声明区间的列超长内容由 CSS 省略，悬浮给出全文（SPA-21s）
    if (shouldShowFullText(plan, rawText)) {
      return (
        <Tooltip title={rawText} placement="top">
          <Box component="span" sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {text || '—'}
          </Box>
        </Tooltip>
      );
    }
    const content =
      mapping.widget === 'html' || mapping.widget === 'markdown' ? (
        <Tooltip title={rawText}>
          <span>{text || '—'}</span>
        </Tooltip>
      ) : field.maxWidth && rawText.length > field.maxWidth ? (
        <Tooltip title={rawText}>
          <span>{text}</span>
        </Tooltip>
      ) : (
        text
      );
    return color ? <Box component="span" sx={{ color }}>{content}</Box> : content;
  };

  /** 审计结论标签：成功绿 / 失败红，其它值原样展示（SPA-66r） */
  const renderVerdict = (value: unknown) => {
    const yes = value === true || value === 'true' || value === 1 || value === '1';
    const no = value === false || value === 'false' || value === 0 || value === '0';
    if (!yes && !no) return String(value ?? '—');
    return (
      <Chip
        size="small"
        color={yes ? 'success' : 'error'}
        variant="filled"
        label={
          <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <Box component="span" aria-hidden="true" sx={{ fontSize: 11, lineHeight: 1 }}>{yes ? '✓' : '✕'}</Box>
            <span>{yes ? t('成功') : t('失败')}</span>
          </Box>
        }
        sx={{
          fontWeight: 600,
          minWidth: 68,
          height: 26,
          borderRadius: '999px',
          color: yes ? '#047857' : '#b91c1c',
          border: `1px solid ${yes ? '#a7f3d0' : '#fecaca'}`,
          background: yes
            ? 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)'
            : 'linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)',
          boxShadow: '0 1px 2px rgba(15, 23, 42, 0.05)',
          '& .MuiChip-label': { px: 1.25, fontSize: 12 },
        }}
      />
    );
  };

  const rowStyle = (row: Record<string, unknown>) => {
    const key = Object.keys(row).find((name) => /^(rowcolor|rowbg|rowstyle)$/i.test(name));
    const value = key ? String(row[key] ?? '') : '';
    if (!value) return {};
    if (/^#|^rgb|^hsl/i.test(value)) return { bgcolor: value };
    const color = classColor(value);
    return color ? { bgcolor: color, color: 'common.white' } : {};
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
          sx={rowStyle(row)}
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
          {displayFields.map((mapping, index) => {
            const plan = planOf(mapping);
            return (
              <TableCell
                key={mapping.field.name}
                align={resolveColumnAlign(mapping.field)}
                style={columnCellStyle(plan)}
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
            );
          })}
          {actionCell(row, deleted)}
        </TableRow>
      );

      return isExpanded && children.length ? [main, ...renderTreeRows(children, level + 1)] : [main];
    });

  const requestCloseDialog = async () => {
    if (formDirty) {
      const ok = await confirm({
        title: t('未保存的修改'),
        content: t('确定关闭并放弃未保存的修改吗？'),
        okText: t('放弃修改'),
        cancelText: t('继续编辑'),
        danger: true,
      });
      if (!ok) return;
    }
    setDialogOpen(false);
  };

  const renderFormField = (mapping: FieldMapping) => {
    const field = mapping.field;
    const valueKey = mapValueKey(field);
    return (
      <FieldInput
        key={field.name}
        mapping={mapping}
        value={form[valueKey] ?? ''}
        onChange={(value) => {
          setFormDirty(true);
          setFieldErrors((prev) => (prev[field.name] ? { ...prev, [field.name]: '' } : prev));
          setForm((prev) => {
            const next = { ...prev, [valueKey]: value };
            if (valueKey !== field.name) delete next[field.name];
            return next;
          });
        }}
        label={field.displayName || field.name}
        context={{ type, recordId: dialogMode === 'edit' ? editId : null }}
        error={fieldErrors[field.name]}
        fallbackLabel={valueKey !== field.name ? String(form[field.name] ?? '') : undefined}
      />
    );
  };

  const permissionHints: PagePermissionHint[] = [
    { label: t('查看'), code: '0x01', granted: !canEdit || !!pageSetting?.isReadOnly },
    { label: t('新增'), code: '0x02', granted: canAdd },
    { label: t('编辑'), code: '0x04', granted: canEdit },
    { label: t('删除'), code: '0x08', granted: canDelete },
    { label: t('导出'), code: '0x20', granted: canExport },
  ];

  return (
    <Box>
      <PageHeader
        title={pageTitle}
        remark={menuRemark || undefined}
        description={pagination.totalCount > 0 ? t('共 {{count}} 条', { count: pagination.totalCount }) : undefined}
        permissions={permissionHints}
        extra={
          canAdd ? (
            <Button variant="contained" startIcon={<Add />} onClick={openAdd}>
              {t('新增')}
            </Button>
          ) : undefined
        }
      />
      {/* 搜索区 */}
      {searchFields.length ? (
        <Card sx={{ mb: 2 }}>
          <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
            <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
              {visibleSearchFields.map((mapping) => {
                const field = mapping.field;
                const paramName = searchParamName(mapping);
                if (isUserSearchField(mapping)) {
                  return (
                    <Box key={field.name} sx={{ minWidth: 180 }}>
                      <UserSearchSelect
                        value={searchForm[paramName] as number | string | null | undefined}
                        onChange={(value) => setSearchForm((prev) => ({ ...prev, [paramName]: value }))}
                        label={field.displayName || field.name}
                        size="small"
                      />
                    </Box>
                  );
                }
                const values = [paramName, ...(field.kind === 'range' && field.end ? [field.end] : [])];
                return values.map((name, index) => (
                  <Box key={name} sx={{ minWidth: 180 }}>
                    <FieldInput
                      mapping={mapping}
                      value={searchForm[name] ?? ''}
                      onChange={(value) => setSearchForm((prev) => ({ ...prev, [name]: value }))}
                      label={`${field.displayName || field.name}${
                        values.length > 1 ? (index === 0 ? `（${t('起')}）` : `（${t('止')}）`) : ''
                      }`}
                      size="small"
                      mode="search"
                    />
                  </Box>
                ));
              })}
              {keywordField ? (
                <Box sx={{ minWidth: 180 }}>
                  <TextField
                    size="small"
                    fullWidth
                    placeholder={t('请输入{{name}}', { name: keywordField.field.displayName || t('关键字') })}
                    value={searchForm[keywordName] == null ? '' : String(searchForm[keywordName])}
                    onChange={(e) => setSearchForm((prev) => ({ ...prev, [keywordName]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        applySearch();
                      }
                    }}
                    slotProps={{ htmlInput: { 'aria-label': keywordField.field.displayName || t('关键字') } }}
                  />
                </Box>
              ) : null}
              <Button variant="contained" startIcon={<Search />} onClick={applySearch}>
                {t('搜索')}
              </Button>
              <Button onClick={resetSearch}>{t('重置')}</Button>
              {conditionFields.length > 6 ? (
                <Button size="small" onClick={() => setSearchExpanded((value) => !value)}>
                  {searchExpanded ? t('收起条件') : `${t('更多条件')} (${conditionFields.length - 6})`}
                </Button>
              ) : null}
            </Stack>
          </CardContent>
        </Card>
      ) : null}

      {listError ? (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button size="small" onClick={() => void reload()}>{t('重试')}</Button>}>
          {listError}
        </Alert>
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

        {(toolbarItems ?? []).map((item) => {
          if (item.kind === 'link') {
            return (
              <Button key={item.name} href={item.url || '#'} target={item.target || '_self'}>
                {item.displayName || item.name}
              </Button>
            );
          }
          if (item.kind === 'upload') {
            return (
              <Button key={item.name} component="label">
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
            <Button key={item.name} onClick={() => void handleMetaAction(item)}>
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
        {chartReady ? (
          <Button variant="outlined" size="small" onClick={() => changeView(toggleListView(view) as ViewMode)}>
            {view === 'table' ? t('图表') : t('表格')}
          </Button>
        ) : null}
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

      {/* 批量操作条（C-10） */}
      {selected.length ? (
        <Paper sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 0.75, mb: 1, flexWrap: 'wrap' }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {t('已选择 {{count}} 项', { count: selected.length })}
          </Typography>
          {canDelete ? (
            <Button size="small" color="error" startIcon={<Delete />} onClick={() => void deleteSelected()}>
              {t('删除选中')}
            </Button>
          ) : null}
          {canBatchEnable ? (
            <>
              <Button size="small" onClick={() => void batchEnable(true)}>
                {t('批量启用')}
              </Button>
              <Button size="small" color="warning" onClick={() => void batchEnable(false)}>
                {t('批量停用')}
              </Button>
            </>
          ) : null}
          {batchItems.map((item) => (
            <Button key={item.name} size="small" onClick={() => void handleMetaAction(item)}>
              {item.displayName || item.name}
            </Button>
          ))}
          <Box sx={{ flexGrow: 1 }} />
          <Button size="small" onClick={() => setSelected([])}>
            {t('取消选择')}
          </Button>
        </Paper>
      ) : null}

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
                {displayFields.map((mapping) => {
                  const field = mapping.field;
                  const plan = planOf(mapping);
                  return (
                    <TableCell
                      key={field.name}
                      align={resolveColumnAlign(field)}
                      style={columnCellStyle(plan)}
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
                        sx={rowStyle(row)}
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
                        {displayFields.map((mapping) => (
                          <TableCell
                            key={mapping.field.name}
                            align={resolveColumnAlign(mapping.field)}
                            style={columnCellStyle(planOf(mapping))}
                          >
                            {renderCell(row, mapping)}
                          </TableCell>
                        ))}
                        {actionCell(row, deleted)}
                      </TableRow>
                    );
                  })}
              {loading ? (
                <TableRow>
                  <TableCell colSpan={visibleFields.length + (selectionEnabled ? 1 : 0) + 1} sx={{ py: 0 }}>
                    <LinearProgress />
                  </TableCell>
                </TableRow>
              ) : null}
              {!data.length && !loading ? (
                <TableRow>
                  <TableCell colSpan={visibleFields.length + (selectionEnabled ? 1 : 0) + 1} align="center" sx={{ py: 6 }}>
                    <Stack spacing={1} sx={{ alignItems: 'center' }}>
                      <Typography color="text.secondary">
                        {Object.keys(searchParams).length ? t('没有匹配的数据') : t('没有数据，点击新增创建第一条记录')}
                      </Typography>
                      {Object.keys(searchParams).length ? (
                        <Button size="small" onClick={resetSearch}>
                          {t('清除条件')}
                        </Button>
                      ) : canAdd ? (
                        <Button size="small" variant="outlined" startIcon={<Add />} onClick={openAdd}>
                          {t('新增')}
                        </Button>
                      ) : null}
                    </Stack>
                  </TableCell>
                </TableRow>
              ) : null}
              {statData ? (
                <TableRow sx={{ bgcolor: 'action.hover' }}>
                  {selectionEnabled ? <TableCell /> : null}
                  {displayFields.map((mapping) => (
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

      {/* 新增/编辑弹窗：宽屏三列 + 固定底部保存栏 */}
      <Dialog
        open={dialogOpen}
        onClose={() => void requestCloseDialog()}
        maxWidth={false}
        fullWidth
        slotProps={{
          paper: {
            sx: {
              width: threeColumns
                ? 'min(1040px, 92vw)'
                : twoColumns
                  ? 'min(880px, 94vw)'
                  : 'calc(100vw - 16px)',
              maxWidth: 'none',
              maxHeight: 'calc(100vh - 48px)',
              m: 1,
            },
          },
        }}
      >
        <DialogTitle>{dialogMode === 'edit' ? t('编辑') : t('新增')}</DialogTitle>
        <DialogContent dividers sx={{ px: { xs: 2, md: 3 }, py: 2 }}>
          {formError ? (
            <Alert severity="error" sx={{ mb: 2 }}>
              {formError}
            </Alert>
          ) : null}
          {formGroups.map(([category, fields]) => (
            <Box key={category} sx={{ mb: 2 }}>
              {showFormGroupTitle ? (
                <Typography
                  variant="subtitle2"
                  sx={{
                    mb: 1.5,
                    pb: 0.75,
                    fontWeight: 600,
                    color: 'text.primary',
                    borderBottom: 1,
                    borderColor: 'divider',
                  }}
                >
                  {category}
                </Typography>
              ) : null}
              <Grid container spacing={2}>
                {fields.map((mapping) => (
                  <Grid
                    key={mapping.field.name}
                    size={
                      isWideWidget(mapping)
                        ? 12
                        : threeColumns
                          ? Math.max(4, Math.floor(12 / Math.max(formColumns, 3)))
                          : twoColumns
                            ? Math.max(6, Math.floor(12 / Math.max(formColumns, 2)))
                            : 12
                    }
                  >
                    {renderFormField(mapping)}
                  </Grid>
                ))}
              </Grid>
            </Box>
          ))}
        </DialogContent>
        <DialogActions
          sx={{
            position: 'sticky',
            bottom: 0,
            gap: 1,
            px: 3,
            py: 1.5,
            borderTop: 1,
            borderColor: 'divider',
            bgcolor: 'background.paper',
          }}
        >
          <Typography variant="caption" color="text.secondary" sx={{ mr: 'auto' }}>
            {t('* 为必填')}
          </Typography>
          <Button onClick={() => void requestCloseDialog()}>{t('取消')}</Button>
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
              {detailGroups.map(([category, fields]) => [
                detailGroups.length > 1 ? (
                  <TableRow key={`group-${category}`}>
                    <TableCell colSpan={2} sx={{ fontWeight: 600, color: 'text.primary', bgcolor: 'action.hover' }}>
                      {category}
                    </TableCell>
                  </TableRow>
                ) : null,
                ...fields.map((mapping) => {
                  const field = mapping.field;
                  const value = getFieldValue(detailData, field.name);
                  return (
                    <TableRow key={field.name}>
                      <TableCell sx={{ fontWeight: 600, width: 180, verticalAlign: 'top' }}>
                        {field.displayName || field.name}
                        {field.description ? (
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 400 }}>
                            {field.description}
                          </Typography>
                        ) : null}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                        {mapping.widget === 'image' || mapping.widget === 'file' ? (
                          value ? (
                            <Box component="a" href={attachmentUrl(String(value))} target="_blank" rel="noopener noreferrer" sx={{ color: 'primary.main' }}>
                              {/* 服务端头像地址是 /Sso/Avatar?id=…，没有图片扩展名，按 avatar 关键字识别 */}
                              {isImagePath(String(value)) || /avatar/i.test(String(value)) ? (
                                <Box
                                  component="img"
                                  src={attachmentUrl(String(value))}
                                  alt={String(value)}
                                  sx={{ maxHeight: 96, maxWidth: 96, borderRadius: '50%', objectFit: 'cover', display: 'block' }}
                                />
                              ) : (
                                String(value).split('/').pop()
                              )}
                            </Box>
                          ) : (
                            '—'
                          )
                        ) : mapping.widget === 'markdown' ? (
                          <Box dangerouslySetInnerHTML={{ __html: renderMarkdown(String(value ?? '')) }} />
                        ) : mapping.widget === 'json' ? (
                          <Box
                            component="pre"
                            sx={{
                              maxHeight: 320,
                              overflow: 'auto',
                              m: 0,
                              p: 1,
                              bgcolor: 'action.hover',
                              borderRadius: 1,
                              fontFamily: 'monospace',
                              fontSize: 12,
                              whiteSpace: 'pre-wrap',
                              wordBreak: 'break-all',
                            }}
                          >
                            {formatJsonText(value)}
                          </Box>
                        ) : (
                          formatFieldValue(value, field)
                        )}
                      </TableCell>
                    </TableRow>
                  );
                  }),
              ])}
            </TableBody>
          </Table>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetailOpen(false)}>{t('关闭')}</Button>
        </DialogActions>
      </Dialog>

      {/* 导入结果（C-07）：汇总 + 可滚动失败明细 + 失败行 CSV */}
      <Dialog open={!!importResult} onClose={() => setImportResult(null)} maxWidth="md" fullWidth>
        <DialogTitle>{t('导入结果')}</DialogTitle>
        <DialogContent dividers>
          {importResult ? (
            <Stack spacing={2}>
              <Alert
                severity={!importResult.ok ? 'error' : importResult.report && importResult.report.failed > 0 ? 'warning' : 'success'}
              >
                {importResult.message}
              </Alert>
              {importResult.report ? (
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' },
                    gap: 1,
                  }}
                >
                  {[
                    { label: t('总计'), value: importResult.report.total, color: 'text.primary' },
                    { label: t('成功'), value: importResult.report.success, color: 'success.main' },
                    { label: t('无效'), value: importResult.report.invalid, color: 'warning.main' },
                    { label: t('失败'), value: importResult.report.failed, color: 'error.main' },
                  ].map((item) => (
                    <Paper key={item.label} variant="outlined" sx={{ px: 1.5, py: 1 }}>
                      <Typography variant="caption" color="text.secondary">
                        {item.label}
                      </Typography>
                      <Typography variant="h6" sx={{ color: item.color, lineHeight: 1.3 }}>
                        {item.value}
                      </Typography>
                    </Paper>
                  ))}
                </Box>
              ) : null}
              {importResult.report && importResult.report.errors.length ? (
                <>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography variant="subtitle2">{t('失败明细')}</Typography>
                    <Button
                      size="small"
                      startIcon={<Download />}
                      onClick={() =>
                        downloadImportErrorCsv(importResult.report!.errors, [t('行号'), t('来源'), t('原因')], t('批次'))
                      }
                    >
                      {t('下载失败行 CSV')}
                    </Button>
                  </Stack>
                  <TableContainer sx={{ maxHeight: 280, border: 1, borderColor: 'divider', borderRadius: 1 }}>
                    <Table size="small" stickyHeader>
                      <TableHead>
                        <TableRow>
                          <TableCell width={90}>{t('行号')}</TableCell>
                          <TableCell width={160}>{t('来源')}</TableCell>
                          <TableCell>{t('原因')}</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {importResult.report.errors.map((item, index) => (
                          <TableRow key={`${item.row}-${index}`}>
                            <TableCell>{item.row > 0 ? item.row : t('批次')}</TableCell>
                            <TableCell>{item.sheet || '—'}</TableCell>
                            <TableCell sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                              {item.message || '—'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </>
              ) : importResult.report ? (
                <Typography variant="body2" color="text.secondary">
                  {t('没有失败行')}
                </Typography>
              ) : null}
              <Typography variant="caption" color="text.secondary">
                {t('导入')}：Excel / Csv / Json / Zip
              </Typography>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setImportResult(null)}>{t('关闭')}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
