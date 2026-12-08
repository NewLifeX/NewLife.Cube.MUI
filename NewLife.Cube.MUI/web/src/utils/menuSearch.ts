/**
 * 菜单模糊搜索
 *
 * 数据来自 /Cube/MenuTree：后端按库中源文计算并下发 `pinYin`/`initials`。
 * 隐藏菜单未标记时也参与搜索（隐藏页可由链接打开，同样应能搜到）；无路径的分类节点与
 * 显式 `searchable=false` 的菜单不参与搜索，但仍保留在平铺结果中，用于页头菜单匹配与路由。
 */
import type { MenuItem } from '@newlifex/cube';

/**
 * 菜单树节点（补充后端下发的菜单描述）
 *
 * 后端 `MenuTree` 模型已提供 `Remark`，但默认依赖包 6.17.2026.1202 尚未下发该字段；
 * 这里先兼容读取，字段缺失时页面右侧留空。共享包 0.2.0 的 `MenuItem` 也未声明该字段，
 * 升级后可直接改用 `MenuItem.remark`。
 *
 * 阻塞：需后端包升级到实际下发 `remark` 的版本后才能完成真实联调。
 */
export type MenuItemWithRemark = Omit<MenuItem, 'children'> & {
  /** 菜单描述 */
  remark?: string;
  /** 后端 `MenuAttribute.Searchable`；缺省表示参与搜索，仅显式 false 排除（共享包 0.2.0 未声明该字段） */
  searchable?: boolean;
  children: MenuItemWithRemark[];
};

/** 平铺菜单项（保留父级编号，便于回溯显示名路径） */
export interface FlatMenuItem {
  id: number;
  name: string;
  title: string;
  path: string;
  icon?: string;
  visible: boolean;
  parentId?: number;
  pinYin?: string;
  initials?: string;
  /** 菜单描述（`/Cube/MenuTree` 的 `remark`） */
  remark?: string;
  /** 是否参与菜单搜索：仅显式 `searchable=false` 为 false，未标记沿用原行为 */
  searchable: boolean;
}

/** 菜单搜索结果 */
export interface MenuSearchResult {
  menu: FlatMenuItem;
  /** 从顶层到当前菜单的显示名路径 */
  path: string;
}

/**
 * 递归平铺菜单树
 *
 * @param menus 菜单树
 * @param parentId 父级编号（可选，用于回溯路径）
 * @returns 平铺菜单（保持原顺序）
 */
export function flattenMenus(menus: MenuItem[] | MenuItemWithRemark[] | undefined, parentId?: number): FlatMenuItem[] {
  const result: FlatMenuItem[] = [];
  if (!menus?.length) return result;

  for (const menu of menus) {
    const item: FlatMenuItem = {
      id: menu.id,
      name: menu.name || '',
      title: menu.displayName || menu.name || '',
      path: menu.url || '',
      icon: menu.icon,
      visible: menu.visible !== false,
      parentId,
      pinYin: menu.pinYin,
      initials: menu.initials,
      remark: (menu as MenuItemWithRemark).remark,
      searchable: (menu as MenuItemWithRemark).searchable !== false,
    };
    result.push(item);
    if (menu.children?.length) result.push(...flattenMenus(menu.children, menu.id));
  }
  return result;
}

/**
 * 获取菜单完整层级路径
 *
 * @param menus 平铺菜单
 * @param menu 当前菜单
 * @returns 层级路径，如 `系统管理 › 用户`
 */
export function getMenuPath(menus: FlatMenuItem[], menu: FlatMenuItem): string {
  const map = new Map(menus.map((item) => [String(item.id), item]));
  const names: string[] = [];
  const visited = new Set<string>();
  let current: FlatMenuItem | undefined = menu;

  while (current && !visited.has(String(current.id))) {
    visited.add(String(current.id));
    if (current.title) names.unshift(current.title);
    current = current.parentId != null ? map.get(String(current.parentId)) : undefined;
  }
  return names.join(' › ');
}

/** 关键词切分：忽略大小写，空白分隔 */
export function getSearchTokens(keyword?: string): string[] {
  return (keyword ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);
}

/**
 * 是否参与搜索
 *
 * 未标记的隐藏菜单同样参与；显式 `searchable=false`、后端区域根菜单（~）与无路径的分类节点不参与。
 * 父节点禁搜不株连子菜单；排除只影响搜索，不影响页头菜单匹配与路由。
 *
 * @param menu 平铺菜单
 * @returns 可搜索返回 true
 */
export function isSearchableMenu(menu: Pick<FlatMenuItem, 'path'> & { searchable?: boolean }): boolean {
  const path = menu.path;
  return !!path && path !== '~' && !path.startsWith('~/') && menu.searchable !== false;
}

interface MenuPathInfo {
  path: string;
  pinYin: string;
  initials: string;
}

/** 沿 parentId 回溯，拼接显示名路径与拼音。父链断裂或成环时安全退出 */
function getMenuPathInfo(map: Map<string, FlatMenuItem>, menu: FlatMenuItem): MenuPathInfo {
  const names: string[] = [];
  const pinyins: string[] = [];
  const initials: string[] = [];
  const visited = new Set<string>();
  let current: FlatMenuItem | undefined = menu;

  while (current && !visited.has(String(current.id))) {
    visited.add(String(current.id));
    const name = current.title || current.name;
    if (name) names.unshift(name);
    if (current.pinYin) pinyins.unshift(current.pinYin);
    if (current.initials) initials.unshift(current.initials);
    current = current.parentId != null ? map.get(String(current.parentId)) : undefined;
  }

  return { path: names.join(' › '), pinYin: pinyins.join(' '), initials: initials.join(' ') };
}

/**
 * 显示名匹配优先级：0 完全相同，1 显示名前缀，2 首字母前缀，3 全拼前缀，
 * 4 名称前缀，5 显示名包含，6 名称包含，7 路径拼音前缀，8 地址包含，9 其它
 */
function scoreMenu(menu: FlatMenuItem, keyword: string, pathInfo: MenuPathInfo): number {
  const title = (menu.title || '').toLowerCase();
  const name = (menu.name || '').toLowerCase();
  const path = (menu.path || '').toLowerCase();
  const initials = (menu.initials || '').toLowerCase();
  const pinyin = (menu.pinYin || '').toLowerCase();
  const pathPy = pathInfo.pinYin.toLowerCase();
  const pathIni = pathInfo.initials.toLowerCase();

  if (title === keyword) return 0;
  if (title.startsWith(keyword)) return 1;
  if (initials.startsWith(keyword)) return 2;
  if (pinyin.startsWith(keyword)) return 3;
  if (name.startsWith(keyword)) return 4;
  if (title.includes(keyword)) return 5;
  if (name.includes(keyword)) return 6;
  if (pathIni.startsWith(keyword) || pathPy.startsWith(keyword)) return 7;
  if (path.includes(keyword)) return 8;
  return 9;
}

/**
 * 菜单模糊搜索
 *
 * 空格分隔多关键字时要求全部命中；显示名、菜单名、地址、拼音与父级路径任一命中即可。
 * 结果按匹配优先级排序，同优先级按路径长度升序。
 *
 * @param menus 平铺菜单
 * @param keyword 搜索关键字
 * @param limit 最大返回条数
 * @returns 搜索结果，未命中返回空数组
 */
export function searchMenus(menus: FlatMenuItem[] | undefined, keyword: string, limit = 10): MenuSearchResult[] {
  const tokens = getSearchTokens(keyword);
  if (tokens.length === 0 || !menus?.length) return [];

  const pathMap = new Map(menus.map((item) => [String(item.id), item]));
  const candidates: Array<{ menu: FlatMenuItem; info: MenuPathInfo }> = [];
  for (const menu of menus) {
    if (!isSearchableMenu(menu)) continue;

    // 父级显示名/拼音也参与匹配：输入“系统 用户”或“xitong yh”可命中“系统管理 › 用户”
    const info = getMenuPathInfo(pathMap, menu);
    const haystack = [menu.title, menu.name, menu.path, menu.pinYin, menu.initials, info.path, info.pinYin, info.initials]
      .join(' ')
      .toLowerCase();
    if (!tokens.every((token) => haystack.includes(token))) continue;

    candidates.push({ menu, info });
  }

  const first = tokens[0];
  candidates.sort((a, b) => {
    const scoreA = scoreMenu(a.menu, first, a.info);
    const scoreB = scoreMenu(b.menu, first, b.info);
    return scoreA !== scoreB ? scoreA - scoreB : a.info.path.length - b.info.path.length;
  });

  return candidates.slice(0, limit).map(({ menu, info }) => ({ menu, path: info.path }));
}

/** 去掉末尾斜杠、补齐前导斜杠后返回小写路径用于比较 */
function normalizePath(pathname: string): string {
  let path = (pathname || '').trim().replace(/\/+$/, '');
  if (path && !path.startsWith('/')) path = `/${path}`;
  return path.toLowerCase();
}

/** 去掉菜单地址的 ~ 别名前缀后归一化 */
function normalizeAliasPath(pathname: string): string {
  return normalizePath((pathname || '').replace(/^~/, ''));
}

/**
 * 按当前路径查找菜单项
 *
 * 匹配顺序与旧实现保持一致，避免归一化改变既有优先级：
 * 1. 按原样完整匹配（保留尾部斜杠与根路径 `/` 的差异）；
 * 2. 旧实现中的 `~` 别名兜底（去掉 `~` 后原样比较）；
 * 3. 再做归一化扩展（容忍末尾斜杠、缺失前导斜杠等）；
 * 4. 最后用 `/meta` 下发的菜单编号兜底。
 *
 * @param menus 平铺菜单
 * @param pathname 当前路径
 * @param menuId 菜单编号（可选，路径未命中时使用）
 * @returns 命中的菜单项；未找到返回 undefined
 */
export function findMenuItem(
  menus: FlatMenuItem[] | undefined,
  pathname: string,
  menuId?: number | null,
): FlatMenuItem | undefined {
  const original = (pathname || '/').toLowerCase();

  // 1. 旧实现：按原样完整匹配。不能先去末尾斜杠，否则 `/Admin/User/` 会抢占 `/Admin/User`
  const exact = menus?.find((menu) => menu.path && menu.path.toLowerCase() === original);
  if (exact) return exact;

  // 2. 旧实现：去掉 ~ 前缀后原样匹配
  const legacyAlias = menus?.find((menu) => {
    const path = (menu.path || '').toLowerCase().replace(/^~/, '');
    return path && path === original;
  });
  if (legacyAlias) return legacyAlias;

  // 3. 归一化扩展：兼容末尾斜杠、缺失前导斜杠、`~` 后缺少斜杠等写法
  const target = normalizePath(pathname);
  if (target) {
    const normalizedExact = menus?.find((menu) => menu.path && normalizePath(menu.path) === target);
    if (normalizedExact) return normalizedExact;

    const normalizedAlias = menus?.find(
      (menu) => menu.path?.startsWith('~') && normalizeAliasPath(menu.path) === target,
    );
    if (normalizedAlias) return normalizedAlias;
  }

  // 4. 菜单编号兜底
  return menuId ? menus?.find((menu) => menu.id === menuId) : undefined;
}

/**
 * 查找当前路径的菜单显示名（用于标签页标题）
 *
 * @param menus 平铺菜单
 * @param pathname 当前路径
 * @param menuId 菜单编号（可选，路径未命中时使用）
 * @returns 菜单显示名；未找到返回空串
 */
export function findMenuTitle(menus: FlatMenuItem[], pathname: string, menuId?: number | null): string {
  return findMenuItem(menus, pathname, menuId)?.title ?? '';
}

/**
 * 查找当前路径的菜单描述
 *
 * @param menus 平铺菜单
 * @param pathname 当前路径
 * @param menuId 菜单编号（可选，路径未命中时使用）
 * @returns 去掉首尾空白的菜单描述；未找到或未配置返回空串
 */
export function findMenuRemark(menus: FlatMenuItem[], pathname: string, menuId?: number | null): string {
  return (findMenuItem(menus, pathname, menuId)?.remark ?? '').trim();
}
