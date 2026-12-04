/**
 * 菜单图标映射
 *
 * 后端菜单图标为 FontAwesome 名称（如 fa-table / fa-user），MUI 皮肤按关键字映射到 @mui/icons-material，
 * 未识别的名称回退通用图标，避免整列空白。
 */
import type { SvgIconComponent } from '@mui/icons-material';
import {
  AccountTree,
  AdminPanelSettings,
  Apps,
  Assignment,
  AttachFile,
  BarChart,
  Build,
  Business,
  CalendarMonth,
  Chat,
  Dashboard,
  Description,
  Folder,
  Groups,
  History,
  Home,
  Hub,
  Key,
  Lock,
  Map,
  MenuBook,
  Monitor,
  Notifications,
  People,
  Person,
  Public,
  Schedule,
  Security,
  Settings,
  Shield,
  Speed,
  Star,
  Storage,
  TableChart,
  Timeline,
  Tune,
  ViewList,
  Widgets,
} from '@mui/icons-material';

/**
 * 精确别名：后端菜单 Icon 字段（Element Plus 组件名或实体语义名）→ MUI 图标。
 *
 * 键为小写、去前缀、去分隔符后的紧凑写法。
 */
const ICON_ALIASES: Record<string, SvgIconComponent> = {
  // Element Plus 组件名（数据库当前主流）
  monitor: Monitor,
  user: Person,
  // 部门与用户必须区分：用户单人、部门多人
  userfilled: Groups,
  circleplus: AdminPanelSettings,
  operation: Tune,
  menu: AccountTree,
  timer: History,
  tools: Build,
  databoard: Storage,
  odometer: Speed,
  dataline: Map,
  star: Star,
  document: Description,
  clock: Schedule,
  homefilled: Home,
  files: Folder,
  // 实体语义名（后端可直接下发实体名作图标名）
  role: AdminPanelSettings,
  log: History,
  db: Storage,
  lov: Tune,
  area: Map,
  app: Apps,
  attachment: AttachFile,
  cron: Schedule,
  cronjob: Schedule,
  widget: Widgets,
  tenant: Business,
};

/** 关键字 → 图标。按顺序匹配，命中即返回（覆盖 FontAwesome 等历史写法） */
const ICON_RULES: Array<{ keys: string[]; icon: SvgIconComponent }> = [
  { keys: ['dashboard', 'home', 'index', 'gauge', 'tachometer'], icon: Home },
  { keys: ['table', 'grid', 'list', 'columns'], icon: TableChart },
  { keys: ['user', 'person', 'member', 'people', 'team', 'group'], icon: People },
  { keys: ['role', 'permission', 'auth', 'shield'], icon: Shield },
  { keys: ['menu', 'tree', 'sitemap', 'hierarchy'], icon: Hub },
  { keys: ['setting', 'config', 'gear', 'cog', 'sliders'], icon: Settings },
  { keys: ['chart', 'graph', 'statistic', 'analytics', 'trend'], icon: BarChart },
  { keys: ['timeline', 'history', 'trace'], icon: Timeline },
  { keys: ['calendar', 'schedule', 'date'], icon: CalendarMonth },
  { keys: ['file', 'document', 'page', 'article', 'book', 'log'], icon: Description },
  { keys: ['folder', 'directory', 'category'], icon: Folder },
  { keys: ['lock', 'password', 'secret'], icon: Lock },
  { keys: ['key', 'token'], icon: Key },
  { keys: ['bell', 'notice', 'notification', 'message', 'mail'], icon: Notifications },
  { keys: ['chat', 'comment'], icon: Chat },
  { keys: ['database', 'db', 'storage', 'server'], icon: Storage },
  { keys: ['build', 'tool', 'wrench', 'task', 'job', 'cron'], icon: Build },
  { keys: ['business', 'company', 'tenant', 'org'], icon: Business },
  { keys: ['globe', 'public', 'area', 'region', 'map'], icon: Public },
  { keys: ['book', 'guide', 'docs'], icon: MenuBook },
  { keys: ['security', 'safety'], icon: Security },
  { keys: ['assignment', 'form', 'order'], icon: Assignment },
  { keys: ['view', 'detail'], icon: ViewList },
];

/**
 * 解析菜单图标
 *
 * @param name 后端图标名（可带 fa- 前缀）
 * @param alias 备用名称（通常是菜单实体名），`name` 未命中时继续用它解析
 * @returns MUI 图标组件
 */
export function resolveMenuIcon(name?: string, alias?: string): SvgIconComponent {
  return lookupIcon(name) ?? lookupIcon(alias) ?? Apps;
}

/** 单次图标查找；未命中返回 undefined */
function lookupIcon(name?: string): SvgIconComponent | undefined {
  if (!name) return undefined;
  const text = String(name)
    .trim()
    .toLowerCase()
    .replace(/^fa[srlbd]?-?/, '')
    .replace(/^fa-/, '');
  if (!text) return undefined;
  const compact = text.replace(/[\s_-]+/g, '');
  const exact = ICON_ALIASES[text] ?? ICON_ALIASES[compact];
  if (exact) return exact;
  for (const rule of ICON_RULES) {
    if (rule.keys.some((key) => text.includes(key))) return rule.icon;
  }
  return undefined;
}

/** 缩放/仪表盘等菜单分组默认图标 */
export const DefaultMenuIcon = Apps;
