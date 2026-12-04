/**
 * 列设置偏好（用户级持久化）
 *
 * 呈现架构规则：`/meta` 的 `list` 是全部可用列，`visible:false` 仅表示默认不显示；
 * 用户在表格设置里的勾选与排序**优先于默认值**，新字段（未参与过配置）沿用 `/meta` 的默认可见性。
 *
 * 存储分两层：
 * - 服务端：`/Cube/GetPageConfig|SetPageConfig`（kind=MUI），按登录用户隔离，换设备仍生效；
 * - 浏览器：localStorage 兜底，服务端不可用时保证本机可用。
 */
import type { FieldMapping } from '@newlifex/cube';
import api from '@/api';

/** 列偏好：列序、隐藏列与固定列 */
export interface ColumnPrefs {
  /** 列序；未列出的字段按元数据原序排在后面 */
  order: string[];
  /** 隐藏列 */
  hidden: string[];
  /** 固定列：字段名 → left/right */
  pinned?: Record<string, 'left' | 'right'>;
}

/** 服务端页面配置的 kind，与皮肤文档约定一致 */
const PAGE_KIND = 'MUI';

const PREFIX = 'cube-columns:';

/**
 * 列偏好本地存储键：按页面路径分桶
 *
 * @param type 实体路径前缀（如 `/Admin/User`）
 * @returns localStorage 键名
 */
export function columnPrefsKey(type: string): string {
  return `${PREFIX}${(type || '/').toLowerCase()}`;
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** 本地读取 */
export function loadLocalColumnPrefs(type: string): ColumnPrefs | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(columnPrefsKey(type));
    if (!raw) return null;
    return normalizePrefs(JSON.parse(raw));
  } catch {
    return null;
  }
}

function saveLocalColumnPrefs(type: string, prefs: ColumnPrefs): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(columnPrefsKey(type), JSON.stringify({ order: prefs.order ?? [], hidden: prefs.hidden ?? [], pinned: prefs.pinned ?? {} }));
  } catch {
    /* 配额不足/隐私模式：仅本次生效，不打断页面 */
  }
}

function clearLocalColumnPrefs(type: string): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(columnPrefsKey(type));
  } catch {
    /* 忽略 */
  }
}

/** 归一化偏好对象；非对象/坏数据返回 null */
function normalizePrefs(raw: unknown): ColumnPrefs | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<ColumnPrefs>;
  if (!Array.isArray(obj.order) && !Array.isArray(obj.hidden)) return null;
  const pinned: Record<string, 'left' | 'right'> = {};
  if (obj.pinned && typeof obj.pinned === 'object') {
    for (const [key, value] of Object.entries(obj.pinned)) {
      if (value === 'left' || value === 'right') pinned[key] = value;
    }
  }
  return {
    order: Array.isArray(obj.order) ? obj.order.map(String) : [],
    hidden: Array.isArray(obj.hidden) ? obj.hidden.map(String) : [],
    pinned,
  };
}

/**
 * 读取列偏好：服务端优先，失败回退本地
 *
 * @param type 实体路径前缀
 * @returns 偏好；未配置返回 null
 */
export async function loadColumnPrefs(type: string): Promise<ColumnPrefs | null> {
  try {
    const res = await api.config.getPageSetting(PAGE_KIND, type);
    const prefs = normalizePrefs(res.data);
    if (prefs) {
      saveLocalColumnPrefs(type, prefs);
      return prefs;
    }
  } catch {
    /* 未登录/服务端不可用：回退本地 */
  }
  return loadLocalColumnPrefs(type);
}

/**
 * 保存列偏好：先写本地保证即时生效，再写服务端做跨设备同步
 *
 * @param type 实体路径前缀
 * @param prefs 列序与隐藏列
 * @returns 服务端保存是否成功
 */
export async function saveColumnPrefs(type: string, prefs: ColumnPrefs): Promise<boolean> {
  saveLocalColumnPrefs(type, prefs);
  try {
    await api.config.savePageSetting(PAGE_KIND, type, { order: prefs.order ?? [], hidden: prefs.hidden ?? [], pinned: prefs.pinned ?? {} });
    return true;
  } catch {
    return false;
  }
}

/**
 * 清除列偏好（恢复默认）；服务端写入空偏好使两端一致
 *
 * @param type 实体路径前缀
 */
export async function resetColumnPrefs(type: string): Promise<boolean> {
  clearLocalColumnPrefs(type);
  try {
    await api.config.savePageSetting(PAGE_KIND, type, { order: [], hidden: [], pinned: {} });
    return true;
  } catch {
    return false;
  }
}

/** 字段名（大小写不敏感） */
function fieldName(field: FieldMapping): string {
  return field.field.name;
}

function withVisible(field: FieldMapping, visible: boolean): FieldMapping {
  if (field.field.visible === visible) return field;
  return { ...field, field: { ...field.field, visible } };
}

/**
 * 应用列偏好：按用户列序重排，并覆盖显隐
 *
 * - 用户隐藏的列 → `visible=false`；
 * - 用户在 order 中保留的列 → `visible=true`，即用户偏好覆盖 `visible=false`；
 * - 未参与过配置的新字段 → 沿用元数据默认可见性。
 *
 * @param fields 全部列表字段
 * @param prefs 列偏好；为空时原样返回
 * @returns 应用偏好后的字段（新数组，不修改入参）
 */
export function applyColumnPrefs(fields: FieldMapping[], prefs: ColumnPrefs | null): FieldMapping[] {
  if (!prefs) return fields;

  const lower = (s: string) => s.toLowerCase();
  const hidden = new Set(prefs.hidden.map(lower));
  const order = prefs.order.map(lower);
  const known = new Set(order);
  const byName = new Map(fields.map((f) => [lower(fieldName(f)), f]));
  const ordered: FieldMapping[] = [];

  for (const name of order) {
    const field = byName.get(name);
    if (field) {
      ordered.push(field);
      byName.delete(name);
    }
  }
  for (const field of fields) {
    if (byName.has(lower(fieldName(field)))) ordered.push(field);
  }

  return ordered.map((field) => {
    const name = lower(fieldName(field));
    if (hidden.has(name)) return withVisible(field, false);
    if (known.has(name)) return withVisible(field, true);
    return field;
  });
}

/**
 * 过滤可见列
 *
 * @param fields 应用偏好后的字段
 * @returns `visible !== false` 的字段
 */
export function filterVisibleFields(fields: FieldMapping[]): FieldMapping[] {
  return fields.filter((f) => f.field.visible !== false);
}
