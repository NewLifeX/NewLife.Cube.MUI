/**
 * 菜单图标映射
 *
 * 后端菜单图标为 FontAwesome 名称（如 fa-table / fa-user），MUI 皮肤按关键字映射到 @mui/icons-material，
 * 未识别的名称回退通用图标，避免整列空白。
 */
import type { SvgIconComponent } from '@mui/icons-material';
import {
  Apps,
  Assignment,
  BarChart,
  Build,
  Business,
  CalendarMonth,
  Chat,
  Dashboard,
  Description,
  Folder,
  Group,
  Home,
  Hub,
  Key,
  Lock,
  MenuBook,
  Notifications,
  People,
  Public,
  Security,
  Settings,
  Shield,
  Storage,
  TableChart,
  Timeline,
  ViewList,
} from '@mui/icons-material';

/** 关键字 → 图标。按顺序匹配，命中即返回 */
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
 * @returns MUI 图标组件
 */
export function resolveMenuIcon(name?: string): SvgIconComponent {
  const text = (name || '').toLowerCase().replace(/^fa[srlbd]?-?/, '').replace(/^fa-/, '');
  if (!text) return Apps;
  for (const rule of ICON_RULES) {
    if (rule.keys.some((key) => text.includes(key))) return rule.icon;
  }
  return Apps;
}

/** 缩放/仪表盘等菜单分组默认图标 */
export const DefaultMenuIcon = Apps;
