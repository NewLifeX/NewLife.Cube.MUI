/**
 * 远程用户模糊选择（MUI Autocomplete）
 *
 * 用于日志等大基数关联字段（后端 `itemType=user`）：输入用户名/昵称/手机号，
 * 调 `/Cube/UserSearch?key=` 取前 20 条建议，提交用户编号。
 * 关闭本地过滤，输入变化防抖请求；当前选中用户不在结果中时保留原选项或 `#id` 占位。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Autocomplete, TextField, type AutocompleteInputChangeReason } from '@mui/material';
import api from '@/api';
import { t } from '@/i18n';
import { toUserOption, type UserOption } from '@/utils/searchFields';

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
}

/** 外部值归一为用户编号 */
function toUserId(value: unknown): number | undefined {
  const id = Number(value);
  return Number.isFinite(id) && id > 0 ? id : undefined;
}

/** 响应信封归一：`{ data: [...] }` 或直接数组 */
function readRows(payload: unknown): Array<Record<string, unknown>> {
  const body = payload as { data?: unknown } | null | undefined;
  const list = Array.isArray(payload) ? payload : Array.isArray(body?.data) ? body.data : [];
  return list.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object');
}

export default function UserSearchSelect({
  value,
  onChange,
  label,
  placeholder,
  size = 'small',
  disabled,
}: UserSearchSelectProps): ReactNode {
  const [options, setOptions] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const selectedId = toUserId(value);
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;

  const load = async (keyword: string) => {
    const current = ++seq.current;
    setLoading(true);
    try {
      // /Cube/UserSearch 属于服务路由，api.client 会按服务前缀同源直连
      const res = await api.client.get('/Cube/UserSearch', { params: { key: keyword || undefined } });
      if (current !== seq.current) return;
      const rows = readRows(res?.data);
      setOptions((prev) => {
        const list = rows.map(toUserOption).filter((item): item is UserOption => item != null);
        // 搜索结果可能不含当前选中用户，保留原选项避免回显变成编号
        const id = selectedRef.current;
        if (id && !list.some((item) => item.value === id)) {
          const currentOption = prev.find((item) => item.value === id);
          if (currentOption) list.unshift(currentOption);
        }
        return list;
      });
    } catch {
      if (current === seq.current) {
        setOptions((prev) => {
          const id = selectedRef.current;
          const currentOption = id ? prev.find((item) => item.value === id) : undefined;
          return currentOption ? [currentOption] : [];
        });
      }
    } finally {
      if (current === seq.current) setLoading(false);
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

  // 外部回填（如 URL userId）但当前选项没有该用户时，补一个编号占位选项
  useEffect(() => {
    if (!selectedId) return;
    setOptions((prev) => (prev.some((item) => item.value === selectedId) ? prev : [{ value: selectedId, label: `#${selectedId}` }, ...prev]));
  }, [selectedId]);

  const onInputChange = (_event: unknown, input: string, reason: AutocompleteInputChangeReason) => {
    if (reason !== 'input') return;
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
      noOptionsText={t('暂无数据')}
      renderInput={(params) => (
        <TextField {...params} label={label} placeholder={placeholder || t('搜索用户')} />
      )}
    />
  );
}
