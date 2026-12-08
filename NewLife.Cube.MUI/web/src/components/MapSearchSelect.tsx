/**
 * 关联字段远程模糊选择（SPA-20r）
 *
 * 外键搜索项（`mapField` + `mapProvider`，无 `dataSource`）不得退化成「最小值/最大值」数字区间：
 * - 用户实体走 `/Cube/UserSearch?key=` 专用模糊检索；
 * - 其它实体走 `/api/{entity}?q=`（取前 20 条），显示 `mapProvider.display`；
 * - 提交关联键，支持清空与回显。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Autocomplete, TextField, type AutocompleteInputChangeReason } from '@mui/material';
import api from '@/api';
import { t } from '@/i18n';
import { createRequestGate } from '@/utils/requestGate';
import {
  isUserProvider,
  mapProviderApiPath,
  mapProviderQuery,
  mapProviderUserPath,
  mapProviderUserQuery,
  mergeMapOptions,
  resolveMapProviderArea,
  toMapKeyValue,
  toMapOptions,
  type MapOption,
  type MapProviderMeta,
} from '@/utils/mapProvider';

/** 远程关联选择属性 */
export interface MapSearchSelectProps {
  /** 当前关联键（外部回填可能是字符串） */
  value?: number | string | null;
  /** 选择/清空回调，清空时回传空串 */
  onChange?: (value: number | string | '') => void;
  /** 关联表信息（来自 `/meta.search` 的 `mapProvider`） */
  provider: MapProviderMeta;
  /** 输入框标签 */
  label?: string;
  /** 输入框占位文案 */
  placeholder?: string;
  size?: 'small' | 'medium';
  disabled?: boolean;
  /** 字段级错误 */
  error?: string;
  /** 当前值的显示名（详情回显，搜索结果未命中时复用） */
  fallbackLabel?: string;
}

export default function MapSearchSelect({
  value,
  onChange,
  provider,
  label,
  placeholder,
  size = 'small',
  disabled,
  error,
  fallbackLabel,
}: MapSearchSelectProps): ReactNode {
  const [options, setOptions] = useState<MapOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gate = useRef<ReturnType<typeof createRequestGate> | null>(null);
  const requestGate = (gate.current ??= createRequestGate());
  const selectedKey = toMapKeyValue(value);
  const selectedRef = useRef(selectedKey);
  selectedRef.current = selectedKey;
  const optionsRef = useRef<MapOption[]>(options);
  optionsRef.current = options;

  /** 是否「有输入但零命中」：必须显式提示，不能静默空列表 */
  const [emptyHint, setEmptyHint] = useState('');

  const load = async (keyword: string) => {
    const current = requestGate.next();
    const text = (keyword ?? '').trim();
    setLoading(true);
    try {
      // 用户走服务接口 `/Cube/UserSearch`（服务前缀不带 /api，实测 /api/Cube/UserSearch 404）；
      // 其它实体走实体列表 `/api/{area}/{controller}`，`Area` 等在 Cube 区。
      const res = isUserProvider(provider)
        ? await api.client.get(mapProviderUserPath(provider), { params: mapProviderUserQuery(text) })
        : await api.page.getList<Record<string, unknown>>(mapProviderApiPath(provider), mapProviderQuery(provider, text));
      if (!requestGate.isCurrent(current)) return;
      setSearchError('');
      const rows = res && typeof res === 'object' && 'data' in res ? (res as { data?: unknown }).data : res;
      const next = mergeMapOptions(toMapOptions(rows, provider), optionsRef.current, selectedRef.current);
      setOptions(next);
      // 有输入但没有任何候选（且不是当前选中项）→ 明确提示「未找到匹配项」
      const matched = next.some((item) => (item.label || '').toLowerCase().includes(text.toLowerCase()) || String(item.value) === String(selectedRef.current));
      setEmptyHint(text && !matched ? t('未找到匹配项，请换个关键字') : '');
    } catch {
      // 失败时保留已有选中项并明确提示，避免把网络错误伪装成「无匹配」
      if (requestGate.isCurrent(current)) {
        setSearchError(t('关联搜索失败请重试'));
        setEmptyHint('');
        setOptions((prev) => mergeMapOptions([], prev, selectedRef.current));
      }
    } finally {
      if (requestGate.isCurrent(current)) setLoading(false);
    }
  };

  // 首屏拉一次建议（后端只返回前 20 条，不预加载全量关联表）
  useEffect(() => {
    void load('');
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // 仅在挂载时加载；实体变化由下方 effect 处理
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 同一组件复用于不同字段（实体变化）时清空并按新实体重拉
  useEffect(() => {
    setOptions([]);
    void load('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider.entity, provider.key]);

  // 外部回填但当前选项没有该键时，优先复用详情里的映射显示名，最后才回退 #键
  useEffect(() => {
    if (selectedKey === undefined) return;
    const fallback = fallbackLabel?.trim();
    setOptions((prev) => {
      const current = prev.find((item) => String(item.value) === String(selectedKey));
      if (current) {
        if (!fallback || current.label !== `#${selectedKey}`) return prev;
        return prev.map((item) => (String(item.value) === String(selectedKey) ? { value: item.value, label: fallback } : item));
      }
      return [{ value: selectedKey, label: fallback || `#${selectedKey}` }, ...prev];
    });
  }, [selectedKey, fallbackLabel]);

  const onInputChange = (_event: unknown, input: string, reason: AutocompleteInputChangeReason) => {
    if (reason !== 'input') return;
    // 输入一变化就作废旧请求，并立即移除旧关键词建议；仅保留当前选中项用于回显
    requestGate.invalidate();
    setLoading(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(input.trim()), 300);
  };

  const selected = selectedKey === undefined ? null : options.find((item) => String(item.value) === String(selectedKey)) ?? null;

  return (
    <Autocomplete<MapOption, false, false, false>
      size={size}
      fullWidth
      options={options}
      loading={loading}
      disabled={disabled}
      value={selected}
      filterOptions={(list) => list}
      isOptionEqualToValue={(option, current) => String(option.value) === String(current.value)}
      getOptionLabel={(option) => option.label}
      onChange={(_event, option) => onChange?.(option ? option.value : '')}
      onInputChange={onInputChange}
      onOpen={() => {
        if (!options.length && !loading) void load('');
      }}
      loadingText={t('加载中…')}
      noOptionsText={searchError || emptyHint || t('未找到匹配项，请换个关键字')}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder={placeholder || t('输入关键字搜索')}
          error={!!error || !!searchError}
          helperText={error || searchError || emptyHint || undefined}
        />
      )}
    />
  );
}
