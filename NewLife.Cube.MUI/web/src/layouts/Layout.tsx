/**
 * 主布局：侧边菜单、菜单搜索、多标签页、面包屑、主题/语言/租户、用户菜单、AI 助手
 */
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AppBar,
  Avatar,
  Box,
  Breadcrumbs,
  Button,
  Collapse,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  AccountCircle,
  AdminPanelSettings,
  Business,
  ClearAllRounded,
  CloseRounded,
  ExpandLess,
  ExpandMore,
  Folder as FolderIcon,
  LayersClearOutlined,
  Logout,
  Menu as MenuIcon,
  Notifications,
  Person,
  RefreshRounded,
  Search,
  Security,
  Settings,
  SpaceDashboard,
  Tune as TabsIcon,
  ViewInAr,
} from '@mui/icons-material';
import type { MenuItem as CubeMenuItem } from '@newlifex/cube';
import { isHomePath } from '@newlifex/cube';
import api from '@/api';
import { isTenantSwitchBusy, switchTenant } from '@/api/tenants';
import { notify } from '@/stores/notice';
import { useAppStore } from '@/stores/app';
import { useUserStore, logoutAndRedirect } from '@/stores/user';
import { useTabsStore } from '@/stores/tabs';
import { resolveMenuIcon } from '@/utils/icon';
import { findMenuTitle, flattenMenus, getMenuPath } from '@/utils/menuSearch';
import MenuSearch from '@/components/MenuSearch';
import AppearanceMenu from '@/components/AppearanceMenu';
import NotificationBell from '@/components/NotificationBell';
import UserNav from '@/components/UserNav';
import AiAssistant from '@/components/ai/AiAssistant';
import useNotifyStream from '@/hooks/useNotifyStream';
import { useNotifyStore } from '@/stores/notifications';
import { t } from '@/i18n';
import { tenantErrorMessage, resolveTenantSwitcher } from '@/utils/tenant';
import { normalizeAppPath, trimTrailingSlash } from '@/utils/route';
import { useTenantSwitchStore } from '@/stores/tenantSwitch';
import { clampTabMenuPosition, getTabMenuState, type TabMenuAction } from '@/utils/tabMenu';

const DRAWER_WIDTH = 248;
const COLLAPSED_WIDTH = 64;
const MOBILE_DRAWER_WIDTH = 280;

/** 用户相关管理员页面的内置标题（菜单树中通常没有这些路径） */
function localizedUserContextTitle(pathname: string): string {
  const path = trimTrailingSlash(pathname).toLowerCase();
  if (/^\/admin\/user\/(detail|edit)(\/\d+)?$/.test(path)) return t('资料详情');
  switch (path) {
    case '/admin/userconnect':
      return t('关联账号');
    case '/admin/usertoken':
      return t('令牌');
    case '/admin/oauthlog':
      return t('OAuth 日志');
    case '/admin/log':
      return t('操作日志');
    case '/admin/notificationrecord':
      return t('通知记录');
    default:
      return '';
  }
}

/** 内置路由标题（不在菜单树中的页面） */
function localizedPageTitle(path: string): string {
  const userContextTitle = localizedUserContextTitle(path);
  if (userContextTitle) return userContextTitle;
  switch (trimTrailingSlash(path)) {
    case '/profile':
      return t('个人资料');
    case '/profile/security':
      return t('安全设置');
    case '/profile/tenants':
      return t('我的租户');
    case '/notify':
      return t('消息通知');
    case '/admin/roles':
      return t('角色权限');
    case '/admin/users/roles':
      return t('用户角色');
    case '/admin/files':
      return t('文件管理');
    case '/admin/settings':
      return t('设置中心');
    case '/admin/special':
      return t('特殊功能');
    case '/403':
      return t('没有访问权限');
    case '/404':
      return t('页面不存在');
    case '/401':
      return t('登录已失效，请重新登录');
    case '/429':
      return t('请求过于频繁');
    default:
      return '';
  }
}

/** 内部菜单地址归一化：去掉 ~ 前缀，站内地址补前导 / */
function normalizeMenuPath(url: string): string {
  return normalizeAppPath(url);
}

/** 递归菜单 */
function SidebarMenus({
  menus,
  depth = 0,
  collapsed,
  currentPath,
  expanded,
  onToggle,
  onNavigate,
}: {
  menus: CubeMenuItem[];
  depth?: number;
  collapsed: boolean;
  currentPath: string;
  expanded: Set<number>;
  onToggle: (id: number) => void;
  onNavigate: (path: string, newWindow?: boolean) => void;
}) {
  return (
    <>
      {menus
        .filter((menu) => menu.visible !== false)
        .map((menu) => {
          const children = (menu.children ?? []).filter((child) => child.visible !== false);
          const hasChildren = children.length > 0;
          const path = normalizeMenuPath(menu.url);
          const selected = !!path && currentPath.toLowerCase() === path.toLowerCase();
          const Icon = resolveMenuIcon(menu.icon, menu.name);

          return (
            <Box key={menu.id}>
              <Tooltip title={collapsed ? menu.displayName : ''} placement="right">
                <ListItemButton
                  selected={selected}
                  sx={{ pl: collapsed ? 2 : 2 + depth * 2, minHeight: 44 }}
                  onClick={() => {
                    if (hasChildren) onToggle(menu.id);
                    else if (path) onNavigate(path, menu.newWindow);
                  }}
                >
                  <ListItemIcon sx={{ minWidth: collapsed ? 0 : 36, justifyContent: 'center' }}>
                    <Icon fontSize="small" />
                  </ListItemIcon>
                  {!collapsed ? (
                    <>
                      <ListItemText primary={menu.displayName} slotProps={{ primary: { noWrap: true, sx: { fontSize: 14 } } }} />
                      {hasChildren ? expanded.has(menu.id) ? <ExpandLess fontSize="small" /> : <ExpandMore fontSize="small" /> : null}
                    </>
                  ) : null}
                </ListItemButton>
              </Tooltip>
              {hasChildren && !collapsed ? (
                <Collapse in={expanded.has(menu.id)} timeout="auto" unmountOnExit>
                  <SidebarMenus
                    menus={children}
                    depth={depth + 1}
                    collapsed={collapsed}
                    currentPath={currentPath}
                    expanded={expanded}
                    onToggle={onToggle}
                    onNavigate={onNavigate}
                  />
                </Collapse>
              ) : null}
            </Box>
          );
        })}
    </>
  );
}

/** 顶部布局的一级菜单（含下拉） */
function TopMenus({
  menus,
  currentPath,
  onNavigate,
}: {
  menus: CubeMenuItem[];
  currentPath: string;
  onNavigate: (path: string, newWindow?: boolean) => void;
}) {
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const [active, setActive] = useState<CubeMenuItem | null>(null);
  const visible = menus.filter((menu) => menu.visible !== false);

  const renderChildren = (nodes: CubeMenuItem[], depth = 0) =>
    nodes.map((node) => {
      const children = (node.children ?? []).filter((child) => child.visible !== false);
      const path = normalizeMenuPath(node.url);
      const Icon = resolveMenuIcon(node.icon, node.name);
      if (children.length) {
        return (
          <Box key={node.id}>
            <MenuItem disabled sx={{ pl: 2 + depth * 2, py: 0.5 }}>
              <ListItemIcon sx={{ minWidth: 28 }}>
                <Icon fontSize="small" />
              </ListItemIcon>
              <Typography variant="caption" color="text.secondary">
                {node.displayName}
              </Typography>
            </MenuItem>
            {renderChildren(children, depth + 1)}
          </Box>
        );
      }
      return (
        <MenuItem
          key={node.id}
          selected={!!path && currentPath.toLowerCase() === path.toLowerCase()}
          sx={{ pl: 2 + depth * 2 }}
          onClick={() => {
            setAnchor(null);
            if (path) onNavigate(path, node.newWindow);
          }}
        >
          <ListItemIcon sx={{ minWidth: 28 }}>
            <Icon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary={node.displayName} slotProps={{ primary: { sx: { fontSize: 14 } } }} />
        </MenuItem>
      );
    });

  return (
    <>
      {visible.map((menu) => {
        const children = (menu.children ?? []).filter((child) => child.visible !== false);
        const path = normalizeMenuPath(menu.url);
        const selected = !!path && currentPath.toLowerCase() === path.toLowerCase();
        return (
          <Button
            key={menu.id}
            color={selected ? 'primary' : 'inherit'}
            onClick={(event) => {
              if (children.length) {
                setActive(menu);
                setAnchor(event.currentTarget);
              } else if (path) onNavigate(path, menu.newWindow);
            }}
            sx={{ whiteSpace: 'nowrap', fontWeight: selected ? 600 : 400 }}
          >
            {menu.displayName}
          </Button>
        );
      })}
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        {active ? renderChildren((active.children ?? []).filter((child) => child.visible !== false)) : null}
      </Menu>
    </>
  );
}

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down('md'));
  const app = useAppStore();
  const { userInfo, menus, fetchMenus, fetchUserInfo, isLoggedIn } = useUserStore();
  const tabs = useTabsStore((state) => state.tabs);
  const activeTabId = useTabsStore((state) => state.activeId);
  const addTab = useTabsStore((state) => state.add);
  const closeTab = useTabsStore((state) => state.close);
  const closeOtherTabs = useTabsStore((state) => state.closeOthers);
  const closeAllTabs = useTabsStore((state) => state.closeAll);
  const setActiveTab = useTabsStore((state) => state.setActive);
  const syncTabTitles = useTabsStore((state) => state.syncTitles);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [userAnchor, setUserAnchor] = useState<null | HTMLElement>(null);
  const [tenantAnchor, setTenantAnchor] = useState<null | HTMLElement>(null);
  const [tabsAnchor, setTabsAnchor] = useState<null | HTMLElement>(null);
  const [tabMenu, setTabMenu] = useState<null | { tabId: string; x: number; y: number }>(null);
  const [adminAnchor, setAdminAnchor] = useState<null | HTMLElement>(null);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const flatMenus = useMemo(() => flattenMenus(menus), [menus]);
  const isTop = app.layout === 'top' && !narrow;
  const collapsed = !narrow && (app.collapsed || app.layout === 'mix');
  const drawerWidth = collapsed ? COLLAPSED_WIDTH : DRAWER_WIDTH;
  const isAdmin = userInfo?.isSystemAdmin === true;
  const loggedIn = isLoggedIn();

  // 通知实时流：SSE + 断线轮询兜底
  const receiveNotify = useNotifyStore((state) => state.receive);
  const setNotifyCount = useNotifyStore((state) => state.setCount);
  const setStreamState = useNotifyStore((state) => state.setStreamState);
  useNotifyStream({
    enabled: loggedIn,
    onItem: receiveNotify,
    onCount: setNotifyCount,
    onState: setStreamState,
  });

  // 登录守卫 + 首屏数据
  useEffect(() => {
    if (!isLoggedIn()) {
      navigate(`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
      return;
    }
    void fetchMenus().catch(() => {});
    void fetchUserInfo().catch(() => {});
    void app.fetchSkinSetting();
    api.site
      .getSite()
      .then((res) => {
        if (res.data) app.setSiteInfo(res.data);
      })
      .catch(() => {});
    // 站点/用户只需在挂载时加载一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 窄屏自动折叠；宽屏恢复
  useEffect(() => {
    if (narrow) {
      if (!app.collapsed) app.toggleCollapse();
      setMobileOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [narrow]);

  // Ctrl/Cmd+K 打开菜单搜索
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 自动展开当前菜单的父级分组
  useEffect(() => {
    if (!menus.length) return;
    const chain: number[] = [];
    const walk = (nodes: CubeMenuItem[], parents: number[]): boolean => {
      for (const node of nodes) {
        const path = normalizeMenuPath(node.url);
        if (path && path.toLowerCase() === location.pathname.toLowerCase()) {
          chain.push(...parents);
          return true;
        }
        if (node.children?.length && walk(node.children, [...parents, node.id])) return true;
      }
      return false;
    };
    walk(menus, []);
    if (chain.length) setExpanded((prev) => new Set([...prev, ...chain]));
  }, [menus, location.pathname]);

  // 路由变化：打开标签
  useEffect(() => {
    if (location.pathname === '/') return;
    const specialTitle = localizedPageTitle(location.pathname);
    const title = isHomePath(location.pathname)
      ? t('工作台')
      : specialTitle || findMenuTitle(flatMenus, location.pathname) || location.pathname.split('/').filter(Boolean).pop() || t('页面');
    addTab({
      id: location.pathname + location.search,
      path: location.pathname,
      fullPath: location.pathname + location.search,
      title,
      closable: !isHomePath(location.pathname),
    });
    setMobileOpen(false);
    // addTab 稳定（zustand store 方法），不放入依赖避免重复触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search, flatMenus]);

  // 菜单/语言更新后同步所有页签标题（含旧会话恢复的非当前标签）
  useEffect(() => {
    syncTabTitles(
      (tab) =>
        (isHomePath(tab.path)
          ? t('工作台')
          : localizedPageTitle(tab.path) || findMenuTitle(flatMenus, tab.path) || tab.title || tab.path),
    );
  }, [flatMenus, syncTabTitles]);

  const toggleMenu = useCallback((id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const go = (path: string, newWindow?: boolean) => {
    if (!path) return;
    if (/^https?:\/\//i.test(path) || newWindow) {
      window.open(path, '_blank', 'noopener');
      return;
    }
    navigate(path);
  };

  const refreshCurrent = () => {
    window.dispatchEvent(new CustomEvent('cube:refresh'));
    // 页面自行监听并重新取数；同时触发一次路由状态更新，保证非监听页也能感知
    navigate(location.pathname + location.search, { replace: true });
  };

  const handleTabMenuAction = (action: TabMenuAction) => {
    const target = tabs.find((item) => item.id === tabMenu?.tabId);
    setTabMenu(null);
    if (!target) return;
    const wasActive = useTabsStore.getState().activeId === target.id;
    if (action === 'refresh') {
      if (wasActive) refreshCurrent();
      else navigate(target.fullPath);
      return;
    }
    if (action === 'close') {
      if (wasActive) handleCloseTab(target.id);
      else closeTab(target.id);
      return;
    }
    if (action === 'closeOthers') {
      closeOtherTabs(target.id);
      if (!wasActive) navigate(target.fullPath);
      return;
    }
    const { nextActiveId } = closeAllTabs();
    const next = useTabsStore.getState().tabs.find((item) => item.id === nextActiveId);
    navigate(next?.fullPath || '/home');
  };

  const handleCloseTab = (id: string) => {
    const { nextActiveId } = closeTab(id);
    if (nextActiveId) {
      const next = useTabsStore.getState().tabs.find((item) => item.id === nextActiveId);
      if (next) navigate(next.fullPath);
    } else if (tabs.length <= 1) {
      navigate('/home');
    }
  };

  const breadcrumb = useMemo(() => {
    if (isHomePath(location.pathname)) return [t('工作台')];
    const path = trimTrailingSlash(location.pathname).toLowerCase();
    // 账号中心与内置管理页不在菜单树中，按固定路由给出可读名称
    if (path === '/profile') return [t('首页'), t('个人资料')];
    if (path === '/profile/security') return [t('首页'), t('个人资料'), t('安全设置')];
    if (path === '/profile/tenants') return [t('首页'), t('个人资料'), t('我的租户')];
    if (path === '/notify') return [t('首页'), t('消息通知')];
    const userContextTitle = localizedUserContextTitle(path);
    if (userContextTitle) return [t('首页'), t('系统管理'), userContextTitle];
    // 仅内置管理页走固定名称；/Admin/User 等实体页也以 /admin/ 开头，必须继续按菜单树解析
    const builtinAdminLabel: Record<string, string> = {
      '/admin/roles': t('角色权限'),
      '/admin/users/roles': t('用户角色'),
      '/admin/files': t('文件管理'),
      '/admin/settings': t('设置中心'),
      '/admin/special': t('特殊功能'),
    };
    if (builtinAdminLabel[path]) return [t('首页'), t('系统管理'), builtinAdminLabel[path]];
    const normalizedPath = path.replace(/\/+$/, '');
    const hit = flatMenus.find(
      (menu) => normalizeMenuPath(menu.path).replace(/\/+$/, '').toLowerCase() === normalizedPath,
    );
    if (!hit) return [t('首页'), findMenuTitle(flatMenus, location.pathname) || location.pathname.split('/').filter(Boolean).pop() || ''];
    return getMenuPath(flatMenus, hit).split(' › ').filter(Boolean);
  }, [flatMenus, location.pathname]);

  const siteName = app.siteName;
  const tenant = userInfo?.tenants?.find((item) => item.id === userInfo?.tenantId);
  const tenantSwitcher = resolveTenantSwitcher(userInfo);
  const showTenant = tenantSwitcher.visible;
  const tenantSwitching = useTenantSwitchStore((state) => state.target !== null);
  const tabMenuState = getTabMenuState(tabs, tabMenu?.tabId ?? '');
  const tabMenuPoint = tabMenu && typeof window !== 'undefined'
    ? clampTabMenuPosition(tabMenu.x, tabMenu.y, 184, 176, window.innerWidth, window.innerHeight)
    : null;

  /** 顶栏切换：与“我的租户”页共用切换锁；错误由这里统一提示一次 */
  const switchTenantFromTopbar = async (tenantId: number) => {
    setTenantAnchor(null);
    if (tenantSwitching) return;
    try {
      await switchTenant(tenantId);
      window.location.reload();
    } catch (error) {
      if (isTenantSwitchBusy(error)) return;
      // 租户接口使用静默客户端，这里统一提示一次，避免与全局拦截提示重复
      notify.error(tenantErrorMessage(error, t('切换租户失败')));
    }
  };

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <Drawer
        variant={narrow ? 'temporary' : 'permanent'}
        open={narrow ? mobileOpen : true}
        onClose={() => setMobileOpen(false)}
        sx={{
          display: isTop ? 'none' : undefined,
          width: narrow ? MOBILE_DRAWER_WIDTH : drawerWidth,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: narrow ? MOBILE_DRAWER_WIDTH : drawerWidth,
            transition: 'width .2s',
            overflowX: 'hidden',
            boxSizing: 'border-box',
          },
        }}
      >
        <Toolbar sx={{ gap: 1, justifyContent: collapsed ? 'center' : 'flex-start', px: 2 }}>
          {app.logo ? (
            <Avatar src={app.logo} variant="square" sx={{ width: 30, height: 30 }} />
          ) : (
            <ViewInAr color="primary" />
          )}
          {!collapsed ? (
            <Typography
              variant="subtitle1"
              sx={{ fontWeight: 600, fontSize: 15, lineHeight: 1.25, wordBreak: 'break-word', textWrap: 'balance' }}
            >
              {siteName}
            </Typography>
          ) : null}
        </Toolbar>
        <Divider />
        <List dense component="nav" sx={{ px: 0.5, py: 1 }}>
          <SidebarMenus
            menus={menus}
            collapsed={collapsed}
            currentPath={location.pathname}
            expanded={expanded}
            onToggle={toggleMenu}
            onNavigate={go}
          />
        </List>
      </Drawer>

      <Box sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <AppBar position="sticky" color="inherit" elevation={1}>
          <Toolbar variant="dense" sx={{ gap: 0.5 }}>
            {isTop ? (
              <>
                {app.logo ? (
                  <Avatar src={app.logo} variant="square" sx={{ width: 28, height: 28, mr: 1 }} />
                ) : (
                  <ViewInAr color="primary" sx={{ mr: 1 }} />
                )}
                <Typography variant="subtitle1" noWrap sx={{ fontWeight: 600, fontSize: 15, mr: 1 }}>
                  {siteName}
                </Typography>
                <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', overflowX: 'auto' }}>
                  <TopMenus menus={menus} currentPath={location.pathname} onNavigate={go} />
                </Box>
              </>
            ) : (
              <>
                <IconButton
                  edge="start"
                  aria-label="toggle sidebar"
                  onClick={() => (narrow ? setMobileOpen(true) : app.toggleCollapse())}
                >
                  <MenuIcon />
                </IconButton>

                <Breadcrumbs sx={{ flexGrow: 1, minWidth: 0 }} separator="›">
                  {breadcrumb.map((item, index) => (
                    <Typography
                      key={`${item}-${index}`}
                      variant="body2"
                      color={index === breadcrumb.length - 1 ? 'text.primary' : 'text.secondary'}
                      noWrap
                    >
                      {item}
                    </Typography>
                  ))}
                </Breadcrumbs>
              </>
            )}

            <Tooltip title={t('搜索菜单（Ctrl+K）')}>
              <IconButton aria-label={t('搜索菜单')} onClick={() => setSearchOpen(true)}>
                <Search fontSize="small" />
              </IconButton>
            </Tooltip>

            <AppearanceMenu />

            {isAdmin ? (
              <>
                <Tooltip title={t('系统管理')}>
                  <IconButton aria-label={t('系统管理')} onClick={(event) => setAdminAnchor(event.currentTarget)}>
                    <AdminPanelSettings fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Menu anchorEl={adminAnchor} open={!!adminAnchor} onClose={() => setAdminAnchor(null)}>
                  <MenuItem
                    onClick={() => {
                      setAdminAnchor(null);
                      navigate('/admin/roles');
                    }}
                  >
                    <Security fontSize="small" sx={{ mr: 1 }} />
                    {t('角色权限')}
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      setAdminAnchor(null);
                      navigate('/admin/users/roles');
                    }}
                  >
                    <Person fontSize="small" sx={{ mr: 1 }} />
                    {t('用户角色')}
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      setAdminAnchor(null);
                      navigate('/admin/files');
                    }}
                  >
                    <FolderIcon fontSize="small" sx={{ mr: 1 }} />
                    {t('文件管理')}
                  </MenuItem>
                  <Divider />
                  <MenuItem
                    onClick={() => {
                      setAdminAnchor(null);
                      navigate('/admin/settings');
                    }}
                  >
                    <Settings fontSize="small" sx={{ mr: 1 }} />
                    {t('设置中心')}
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      setAdminAnchor(null);
                      navigate('/admin/special');
                    }}
                  >
                    <SpaceDashboard fontSize="small" sx={{ mr: 1 }} />
                    {t('特殊功能')}
                  </MenuItem>
                </Menu>
              </>
            ) : null}

            <NotificationBell />

            {showTenant ? (
              <>
                <Tooltip title={t('切换租户')}>
                  <IconButton
                    aria-label={t('切换租户')}
                    data-testid="tenant-switch"
                    onClick={(e) => setTenantAnchor(e.currentTarget)}
                  >
                    <Business fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Menu anchorEl={tenantAnchor} open={!!tenantAnchor} onClose={() => setTenantAnchor(null)}>
                  <MenuItem disabled>{tenant?.name || userInfo?.tenantName || t('系统管理后台')}</MenuItem>
                  <Divider />
                  {tenantSwitcher.options.map((item) => (
                    <MenuItem
                      key={item.id}
                      selected={item.id === userInfo?.tenantId}
                      disabled={tenantSwitching}
                      data-testid={`tenant-option-${item.id}`}
                      onClick={() => {
                        if (item.id === userInfo?.tenantId) setTenantAnchor(null);
                        else void switchTenantFromTopbar(item.id);
                      }}
                    >
                      {item.name || item.code || item.id}
                    </MenuItem>
                  ))}
                  {tenantSwitcher.showConsole ? <Divider /> : null}
                  {tenantSwitcher.showConsole ? (
                    <MenuItem
                      disabled={tenantSwitching}
                      data-testid="tenant-admin-option"
                      onClick={() => void switchTenantFromTopbar(0)}
                    >
                      {t('返回管理后台')}
                    </MenuItem>
                  ) : null}
                </Menu>
              </>
            ) : null}

            <IconButton aria-label={t('用户')} onClick={(e) => setUserAnchor(e.currentTarget)}>
              {userInfo?.avatar ? (
                <Avatar src={userInfo.avatar} sx={{ width: 28, height: 28 }} />
              ) : (
                <AccountCircle />
              )}
            </IconButton>
            <Menu anchorEl={userAnchor} open={!!userAnchor} onClose={() => setUserAnchor(null)}>
              <MenuItem disabled>
                <Typography variant="body2">
                  {userInfo?.displayName || userInfo?.name || t('用户')}
                  {userInfo?.roleName ? ` · ${userInfo.roleName}` : ''}
                </Typography>
              </MenuItem>
              <Divider />
              <MenuItem
                onClick={() => {
                  setUserAnchor(null);
                  navigate('/home');
                }}
              >
                <SpaceDashboard fontSize="small" sx={{ mr: 1 }} />
                {t('工作台')}
              </MenuItem>
              {userInfo?.enableTenant === true ? (
                <MenuItem
                  data-testid="user-menu-tenants"
                  onClick={() => {
                    setUserAnchor(null);
                    navigate('/profile/tenants');
                  }}
                >
                  <Business fontSize="small" sx={{ mr: 1 }} />
                  {t('我的租户')}
                </MenuItem>
              ) : null}
              <MenuItem
                onClick={() => {
                  setUserAnchor(null);
                  navigate('/notify');
                }}
              >
                <Notifications fontSize="small" sx={{ mr: 1 }} />
                {t('消息通知')}
              </MenuItem>
              <MenuItem
                onClick={() => {
                  setUserAnchor(null);
                  navigate('/profile');
                }}
              >
                <Person fontSize="small" sx={{ mr: 1 }} />
                {t('个人资料')}
              </MenuItem>
              <MenuItem
                onClick={() => {
                  setUserAnchor(null);
                  navigate('/profile/security');
                }}
              >
                <Security fontSize="small" sx={{ mr: 1 }} />
                {t('安全设置')}
              </MenuItem>
              {isAdmin ? (
                <MenuItem
                  onClick={() => {
                    setUserAnchor(null);
                    navigate('/admin/settings');
                  }}
                >
                  <Settings fontSize="small" sx={{ mr: 1 }} />
                  {t('设置中心')}
                </MenuItem>
              ) : null}
              <Divider />
              <MenuItem
                onClick={() => {
                  setUserAnchor(null);
                  void logoutAndRedirect();
                }}
              >
                <Logout fontSize="small" sx={{ mr: 1 }} />
                {t('退出登录')}
              </MenuItem>
            </Menu>
          </Toolbar>
        </AppBar>

        {/* 多标签页 */}
        <Box data-testid="page-tabs" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 1.5, py: 0.5, borderBottom: 1, borderColor: 'divider', overflowX: 'auto' }}>
          {tabs.map((tab) => (
            <Box
              key={tab.id}
              role="tab"
              tabIndex={0}
              aria-selected={tab.id === activeTabId}
              data-tab-id={tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                navigate(tab.fullPath);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setTabMenu({ tabId: tab.id, x: event.clientX, y: event.clientY });
              }}
              onKeyDown={(event: ReactKeyboardEvent<HTMLDivElement>) => {
                if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                  event.preventDefault();
                  const rect = event.currentTarget.getBoundingClientRect();
                  setTabMenu({ tabId: tab.id, x: rect.left + 4, y: rect.bottom });
                } else if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setActiveTab(tab.id);
                  navigate(tab.fullPath);
                }
              }}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.25,
                px: 1.25,
                py: 0.25,
                borderRadius: 1,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                bgcolor: tab.id === activeTabId ? 'action.selected' : 'transparent',
                '&:hover': { bgcolor: 'action.hover' },
              }}
            >
              <Typography variant="body2">
                {isHomePath(tab.path)
                  ? t('工作台')
                  : localizedPageTitle(tab.path) || findMenuTitle(flatMenus, tab.path) || tab.title}
              </Typography>
              {tab.closable ? (
                <IconButton
                  size="small"
                  aria-label={t('关闭')}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCloseTab(tab.id);
                  }}
                  sx={{ p: 0.25 }}
                >
                  <CloseTabIcon />
                </IconButton>
              ) : null}
            </Box>
          ))}
          <Box sx={{ flexGrow: 1 }} />
          <Tooltip title={t('标签操作')}>
            <IconButton size="small" onClick={(e) => setTabsAnchor(e.currentTarget)}>
              <TabsIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Menu anchorEl={tabsAnchor} open={!!tabsAnchor} onClose={() => setTabsAnchor(null)}>
            <MenuItem
              onClick={() => {
                setTabsAnchor(null);
                refreshCurrent();
              }}
            >
              <ListItemIcon>
                <RefreshRounded fontSize="small" aria-hidden="true" />
              </ListItemIcon>
              {t('刷新当前页')}
            </MenuItem>
            <MenuItem
              disabled={tabs.find((item) => item.id === activeTabId)?.closable === false}
              onClick={() => {
                setTabsAnchor(null);
                handleCloseTab(activeTabId);
              }}
            >
              <ListItemIcon>
                <CloseRounded fontSize="small" aria-hidden="true" />
              </ListItemIcon>
              {t('关闭当前标签')}
            </MenuItem>
            <Divider />
            <MenuItem
              onClick={() => {
                setTabsAnchor(null);
                closeOtherTabs(activeTabId);
              }}
            >
              <ListItemIcon>
                <LayersClearOutlined fontSize="small" aria-hidden="true" />
              </ListItemIcon>
              {t('关闭其他')}
            </MenuItem>
            <MenuItem
              onClick={() => {
                setTabsAnchor(null);
                const { nextActiveId } = closeAllTabs();
                if (nextActiveId) {
                  const next = useTabsStore.getState().tabs.find((item) => item.id === nextActiveId);
                  navigate(next?.fullPath || '/home');
                } else navigate('/home');
              }}
            >
              <ListItemIcon>
                <ClearAllRounded fontSize="small" aria-hidden="true" />
              </ListItemIcon>
              {t('关闭全部')}
            </MenuItem>
          </Menu>
        </Box>

        <Menu
          open={!!tabMenu && !!tabMenuPoint}
          onClose={() => setTabMenu(null)}
          anchorReference="anchorPosition"
          anchorPosition={tabMenuPoint ? { top: tabMenuPoint.top, left: tabMenuPoint.left } : undefined}
          slotProps={{ list: { dense: true, 'aria-label': t('标签操作') } }}
        >
          <MenuItem
            data-testid="tab-menu-refresh"
            disabled={!tabMenuState.refresh}
            onClick={() => handleTabMenuAction('refresh')}
          >
            <ListItemIcon>
              <RefreshRounded fontSize="small" aria-hidden="true" />
            </ListItemIcon>
            {t('刷新当前页')}
          </MenuItem>
          <Divider />
          <MenuItem
            data-testid="tab-menu-close"
            disabled={!tabMenuState.close}
            onClick={() => handleTabMenuAction('close')}
          >
            <ListItemIcon>
              <CloseRounded fontSize="small" aria-hidden="true" />
            </ListItemIcon>
            {t('关闭当前标签')}
          </MenuItem>
          <MenuItem
            data-testid="tab-menu-close-others"
            disabled={!tabMenuState.closeOthers}
            onClick={() => handleTabMenuAction('closeOthers')}
          >
            <ListItemIcon>
              <LayersClearOutlined fontSize="small" aria-hidden="true" />
            </ListItemIcon>
            {t('关闭其他')}
          </MenuItem>
          <MenuItem
            data-testid="tab-menu-close-all"
            disabled={!tabMenuState.closeAll}
            onClick={() => handleTabMenuAction('closeAll')}
          >
            <ListItemIcon>
              <ClearAllRounded fontSize="small" aria-hidden="true" />
            </ListItemIcon>
            {t('关闭全部')}
          </MenuItem>
        </Menu>

        <Box component="main" sx={{ p: 2, flexGrow: 1, minWidth: 0, width: '100%', maxWidth: 2240, mx: 'auto' }}>
          <UserNav />
          <Outlet />
        </Box>

        {app.copyright ? (
          <Box
            component="footer"
            sx={{ px: 2, py: 1, textAlign: 'center', color: 'text.secondary', fontSize: 12 }}
            dangerouslySetInnerHTML={{ __html: app.copyright }}
          />
        ) : null}
      </Box>

      <MenuSearch
        open={searchOpen}
        menus={menus}
        onClose={() => setSearchOpen(false)}
        onSelect={(path) => go(normalizeMenuPath(path))}
      />
      <AiAssistant />
    </Box>
  );
}

/** 标签关闭小图标（避免额外图标导入命名冲突） */
function CloseTabIcon() {
  return (
    <Box component="span" sx={{ fontSize: 14, lineHeight: 1, px: 0.25, color: 'text.secondary' }}>
      ×
    </Box>
  );
}
