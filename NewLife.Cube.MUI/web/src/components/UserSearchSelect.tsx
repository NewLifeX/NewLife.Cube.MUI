/**
 * 远程用户模糊选择（MUI Autocomplete）
 *
 * 用于表单与搜索的大基数关联字段（后端 `itemType=user`）：输入用户名/昵称/手机号，
 * 调 `/Cube/UserSearch?key=` 取前 20 条建议，提交用户编号。
 * 关闭本地过滤，输入变化防抖请求；当前选中用户不在结果中时保留原选项或 `#id` 占位。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Autocomplete, TextField, type AutocompleteInputChangeReason } from '@mui/material';
import api from '@/api';
import { t } from '@/i18n';
import { keepSelectedUser, mergeUserOptions, toUserId, type UserOption } from '@/utils/searchFields';
import { createRequestGate } from '@/utils/requestGate';

export interface UserSearchSelectProps {
  /** 当前用户编号（外部回填可能是字符串） */
  value?: number | string | null;
  /** 选择/清空回调，清空时回传空串 */
  onChange?: (value: number | '') => void;
  /** 输入框标签 */
  label?: string;
  /** 输入框占位文案 */
  placeholder?: string;
  size?: 'small' | 'medium';
  disabled?: boolean;
  /** 是否必填，透传给输入框星号 */
  required?: boolean;
  /** 字段级错误，存在时输入框标红 */
  error?: string;
  /** 输入框下方说明，通常为字段描述 */
  helperText?: string;
  /** 当前值来自详情时的显示名称，搜索结果未命中时复用 */
  fallbackLabel?: string;
}

export default function UserSearchSelect({
  value,
  onChange,
  label,
  placeholder,
  size = 'small',
  disabled,
  required,
  error,
  helperText,
  fallbackLabel,
}: UserSearchSelectProps): ReactNode {
  const [options, setOptions] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gate = useRef<ReturnType<typeof createRequestGate> | null>(null);
  const requestGate = (gate.current ??= createRequestGate());
  const selectedId = toUserId(value);
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;

  const load = async (keyword: string) => {
    const current = requestGate.next();
    setLoading(true);
    try {
      // /Cube/UserSearch 属于服务路由，api.client 会按服务前缀同源直连
      const res = await api.client.get('/Cube/UserSearch', { params: { key: keyword || undefined } });
      if (!requestGate.isCurrent(current)) return;
      // 成功响应清除失败提示；结果可能不含当前选中用户，保留原选项避免回显退化
      setSearchError('');
      setOptions((prev) => mergeUserOptions(res?.data, prev, selectedRef.current));
    } catch {
      // 失败时保留已有选中项并明确提示，避免把网络错误伪装成无结果
      if (requestGate.isCurrent(current)) {
        setSearchError(t('用户搜索失败，请重试'));
        setOptions((prev) => keepSelectedUser(prev, selectedRef.current));
      }
    } finally {
      if (requestGate.isCurrent(current)) setLoading(false);
    }
  };

  // 首屏拉一次建议（后端只返回前 20 条，不预加载全量用户）
  useEffect(() => {
    void load('');
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // 仅在挂载时加载；后续由输入与展开触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 外部回填但当前选项没有该用户时，优先复用详情里的映射显示名，最后才回退 #编号
  useEffect(() => {
    if (!selectedId) return;
    const fallback = fallbackLabel?.trim();
    setOptions((prev) => {
      const current = prev.find((item) => item.value === selectedId);
      if (current) {
        if (!fallback || current.label !== `#${selectedId}`) return prev;
        return prev.map((item) => (item.value === selectedId ? { value: selectedId, label: fallback } : item));
      }
      return [{ value: selectedId, label: fallback || `#${selectedId}` }, ...prev];
    });
  }, [selectedId, fallbackLabel]);

  const onInputChange = (_event: unknown, input: string, reason: AutocompleteInputChangeReason) => {
    if (reason !== 'input') return;
    // 输入一变化就作废旧请求，并立即移除旧关键词建议；仅保留当前选中项用于回显
    requestGate.invalidate();
    setOptions((prev) => keepSelectedUser(prev, selectedRef.current));
    setLoading(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(input.trim()), 300);
  };

  const selected = selectedId ? options.find((item) => item.value === selectedId) ?? null : null;

  return (
    <Autocomplete<UserOption, false, false, false>
      size={size}
      fullWidth
      options={options}
      loading={loading}
      disabled={disabled}
      value={selected}
      filterOptions={(list) => list}
      isOptionEqualToValue={(option, current) => option.value === current.value}
      getOptionLabel={(option) => option.label}
      onChange={(_event, option) => onChange?.(option ? option.value : '')}
      onInputChange={onInputChange}
      onOpen={() => {
        if (!options.length && !loading) void load('');
      }}
      loadingText={t('加载中…')}
      noOptionsText={searchError || t('暂无数据')}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder={placeholder || t('搜索用户')}
          required={required}
          error={!!error || !!searchError}
          helperText={error || searchError || helperText}
        />
      )}
    />
  );
}
