/**
 * 关联字段映射信息（`/meta.search` 的 `mapProvider`）
 *
 * 外键列（如在线用户的 UserId/TenantId）在元数据里带 `mapField` + `mapProvider`，
 * 关联表很大时后端不下发 `dataSource`，前端据此渲染远程模糊搜索，绝不能把它当成数字区间。
 *
 * 字段元数据可能来自 PascalCase（C# 序列化原样）或 camelCase（JSON 选项），
 * 这里统一按大小写不敏感读取，避免上游一次改名就让整列退化。
 */
import type { DataField } from '@newlifex/cube';

/** 关联表信息（后端 `DataField.MapProvider` 的 JSON 形态） */
export interface MapProviderMeta {
  /** 实体名，如 User / Tenant / Department */
  entity: string;
  /** 关联键字段名，缺省时按实体主键 */
  key: string;
  /** 关联表主显示字段名 */
  display?: string;
  /** 关联表名，用于兜底接口地址 */
  table?: string;
}

/** 元素为 `{ [key]: value }` 的普通对象 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 大小写不敏感读取属性（PascalCase / camelCase 均可）
 *
 * @param source 来源对象
 * @param names 候选属性名，按顺序返回第一个命中的非空值
 * @returns 命中的属性值
 */
export function readAnyCase(source: object | null | undefined, ...names: string[]): unknown {
  if (!source) return undefined;
  const record = source as Record<string, unknown>;
  const map = new Map<string, string>();
  for (const key of Object.keys(record)) map.set(key.toLowerCase(), key);
  for (const name of names) {
    const key = map.get(name.toLowerCase());
    if (key === undefined) continue;
    const value = record[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

/**
 * 解析元数据里的 `mapProvider`
 *
 * @param field 字段元数据（可能为 PascalCase）
 * @returns 关联表信息；无映射或缺少实体名时返回 null
 */
export function readMapProvider(field: DataField | null | undefined): MapProviderMeta | null {
  if (!field) return null;
  const raw = readAnyCase(field as unknown as Record<string, unknown>, 'mapProvider');
  if (!isRecord(raw)) return null;
  const entity = String(readAnyCase(raw, 'entity') ?? '').trim();
  if (!entity) return null;
  const key = String(readAnyCase(raw, 'key') ?? '').trim();
  const display = String(readAnyCase(raw, 'display') ?? '').trim();
  const table = String(readAnyCase(raw, 'table') ?? '').trim();
  return { entity, key: key || 'Id', display: display || undefined, table: table || undefined };
}

/**
 * 关联表是否为用户
 *
 * 用户走 `/Cube/UserSearch` 专用模糊检索（用户名/昵称/手机号）。
 *
 * @param provider 关联表信息
 * @returns 用户实体返回 true
 */
export function isUserProvider(provider: MapProviderMeta | null | undefined): boolean {
  return (provider?.entity ?? '').trim().toLowerCase() === 'user';
}

/** 关联表候选所在区域（默认 Admin，可用 `mapProvider.table` 内的 `Area.Controller` 覆盖） */
export interface MapProviderArea {
  /** 区域名，如 Admin */
  area: string;
  /** 控制器名，如 Tenant */
  controller: string;
}

/**
 * 已知不在 Admin 区域的实体（区域 → 控制器）
 *
 * 实测：`/api/Admin/Area` → 404，`/api/Cube/Area` → 200。`Area` 与 `CronJob` 等同属 Cube 区。
 */
const CUBE_AREA_ENTITIES = new Set(['area', 'cronjob', 'widget', 'app']);

/**
 * 解析关联表的区域与控制器
 *
 * 实体列表真实路由是 `/api/{area}/{controller}`。`mapProvider` 只给实体名，
 * 默认落在 Admin 区域（实测 `/api/Admin/Tenant` 可用，`/api/Tenant` 与
 * `/api/Admin/Tenant/Index` 分别 404 与 500）。`table` 形如 `Area.Controller` 时以其为准；
 * `Area`/`CronJob` 等已知实体落 Cube 区，避免跨区域 404。
 *
 * 返回的是**不带 `/api` 前缀**的路径：服务客户端（`/Cube/*`）与实体客户端
 * （自动补 `/api`）都能直接使用。
 *
 * @param provider 关联表信息
 * @returns 区域与控制器；无实体名或用户实体时返回 null
 */
export function resolveMapProviderArea(provider: MapProviderMeta | null | undefined): MapProviderArea | null {
  const entity = (provider?.entity ?? '').trim();
  if (!entity) return null;
  // 用户不在实体列表路由上，走 /Cube/UserSearch
  if (isUserProvider(provider)) return null;
  const table = (provider?.table ?? '').trim();
  // 形如 Area.Controller（点号分隔）或 Area/Controller
  const match = /^([\w]+)[./]([\w]+)$/.exec(table);
  if (match) return { area: match[1], controller: match[2] };
  // 已知 Cube 区实体（Area/CronJob/Widget/App）走 /api/Cube/{entity}
  if (CUBE_AREA_ENTITIES.has(entity.toLowerCase())) return { area: 'Cube', controller: entity };
  return { area: 'Admin', controller: entity };
}

/**
 * 用户候选检索的服务端路径（不带 `/api`，服务接口层同源直连）
 *
 * @param _provider 关联表信息（保留参数以便与其它函数同签名）
 * @returns `/Cube/UserSearch`
 */
export function mapProviderUserPath(_provider?: MapProviderMeta | null): string {
  return '/Cube/UserSearch';
}

/**
 * 用户候选查询参数
 *
 * @param keyword 用户输入的关键字
 * @returns `key` 检索词；空关键字不提交
 */
export function mapProviderUserQuery(keyword: string): Record<string, unknown> {
  const text = (keyword ?? '').trim();
  return { key: text || undefined };
}

/**
 * 关联表是否为用户（走 `/Cube/UserSearch` 专用模糊检索）
 *
 * @param provider 关联表信息
 * @returns 用户实体返回 true
 */
export function mapProviderApiPath(provider: MapProviderMeta | null | undefined): string {
  if (!provider) return '';
  if (isUserProvider(provider)) return '/Cube/UserSearch';
  const area = resolveMapProviderArea(provider);
  return area ? `/${area.area}/${area.controller}` : '';
}

/**
 * 关联表候选查询参数（实体列表）
 *
 * 关键字参数必须用 **`key`**：实测（带 token，同一后端）`?q=admin` 在 Department/Role/Tenant
 * 上 `totalCount=0` 且不报错，`?key=admin` 才有数据——`q` 只在 User/Area 这类自定义
 * `Search` 的控制器上生效。这里同时带 `q`，让自定义 `Search` 的实体（如 `Area`）也能命中；
 * 多余参数会被忽略。非空输入时两者都填，避免出现“静默空列表”。
 *
 * @param provider 关联表信息
 * @param keyword 用户输入的关键字
 * @returns `q` 与 `key` 双写并限制 20 条
 */
export function mapProviderQuery(provider: MapProviderMeta | null | undefined, keyword: string): Record<string, unknown> {
  if (isUserProvider(provider)) return mapProviderUserQuery(keyword);
  const text = (keyword ?? '').trim();
  return { q: text || undefined, key: text || undefined, pageSize: 20 };
}

/** 关联候选项（值为提交给后端的关联键） */
export interface MapOption {
  /** 关联键；纯数字转 number，其余保留字符串 */
  value: string | number;
  /** 展示文本（优先 `mapProvider.display`） */
  label: string;
}

/**
 * 关联键提交值归一
 *
 * @param value 原始值
 * @returns 纯数字转 number，其余保留字符串；空值返回 undefined
 */
export function toMapKeyValue(value: unknown): string | number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  const text = String(value).trim();
  if (!text) return undefined;
  // 只把纯数字转 number，避免 "0001" 之类编码被误转
  if (/^\d+$/.test(text)) {
    const num = Number(text);
    return Number.isSafeInteger(num) ? num : text;
  }
  return text;
}

/**
 * 把后端列表行映射为下拉选项
 *
 * 显示字段缺失时依次回退 `displayName`/`name`，最后才显示关联键本身。
 *
 * @param rows 后端返回的行（兼容 `{ data: [...] }` 信封）
 * @param provider 关联表信息
 * @returns 有效的候选项列表
 */
export function toMapOptions(rows: unknown, provider: MapProviderMeta | null | undefined): MapOption[] {
  const envelope = rows as { data?: unknown } | null | undefined;
  const list = Array.isArray(rows) ? rows : Array.isArray(envelope?.data) ? envelope.data : [];
  const keyName = provider?.key || 'Id';
  const displayName = provider?.display;
  const options: MapOption[] = [];
  for (const item of list) {
    if (!isRecord(item)) continue;
    const value = toMapKeyValue(readAnyCase(item, keyName, 'id'));
    if (value === undefined) continue;
    const candidates = [
      displayName ? readAnyCase(item, displayName) : undefined,
      readAnyCase(item, 'displayName'),
      readAnyCase(item, 'name'),
    ];
    const label = candidates
      .map((text) => (text === undefined || text === null ? '' : String(text).trim()))
      .find((text) => !!text);
    options.push({ value, label: label || String(value) });
  }
  return options;
}

/**
 * 合并远程候选并保留当前已选值
 *
 * 当前关联键可能不在前 20 条建议中，此时沿用已有选项，避免回显退化成空白。
 *
 * @param next 本次远程结果
 * @param previous 上一次的选项
 * @param selected 当前选中的关联键
 * @returns 合并后的选项
 */
export function mergeMapOptions(next: MapOption[], previous: MapOption[], selected?: string | number): MapOption[] {
  if (selected === undefined) return next;
  if (next.some((item) => String(item.value) === String(selected))) return next;
  const current = previous.find((item) => String(item.value) === String(selected));
  return current ? [current, ...next] : next;
}
