/**
 * 主布局：侧边菜单、菜单搜索、多标签页、面包屑、主题/语言/租户、用户菜单、AI 助手
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AppBar,
  Avatar,
  Box,
  Breadcrumbs,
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
  Business,
  DarkMode,
  ExpandLess,
  ExpandMore,
  LightMode,
  Logout,
  Menu as MenuIcon,
  Person,
  Search,
  Security,
  Tune as TabsIcon,
  ViewInAr,
} from '@mui/icons-material';
import type { MenuItem as CubeMenuItem } from '@newlifex/cube';
import { isHomePath } from '@newlifex/cube';
import api from '@/api';
import { useAppStore } from '@/stores/app';
import { useUserStore, logoutAndRedirect } from '@/stores/user';
import { useTabsStore } from '@/stores/tabs';
import { resolveMenuIcon } from '@/utils/icon';
import { findMenuTitle, flattenMenus, getMenuPath } from '@/utils/menuSearch';
import MenuSearch from '@/components/MenuSearch';
import LanguageSwitch from '@/components/LanguageSwitch';
import AiAssistant from '@/components/ai/AiAssistant';
import { t } from '@/i18n';

const DRAWER_WIDTH = 248;
const COLLAPSED_WIDTH = 64;

/** 内部菜单地址归一化：去掉 ~ 前缀，站内地址补前导 / */
function normalizeMenuPath(url: string): string {
  const text = (url || '').replace(/^~/, '');
  if (!text) return '';
  if (/^https?:\/\//i.test(text)) return text;
  return text.startsWith('/') ? text : `/${text}`;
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
  onNavigate: (path: string) => void;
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
          const Icon = resolveMenuIcon(menu.icon);

          return (
            <Box key={menu.id}>
              <Tooltip title={collapsed ? menu.displayName : ''} placement="right">
                <ListItemButton
                  selected={selected}
                  sx={{ pl: collapsed ? 2 : 2 + depth * 2, minHeight: 42 }}
                  onClick={() => {
                    if (hasChildren) onToggle(menu.id);
                    else if (path) onNavigate(path);
                  }}
                >
                  <ListItemIcon sx={{ minWidth: collapsed ? 0 : 36, justifyContent: 'center' }}>
                    <Icon fontSize="small" />
                  </ListItemIcon>
                  {!collapsed ? (
                    <>
                      <ListItemText primary={menu.displayName} primaryTypographyProps={{ noWrap: true, fontSize: 14 }} />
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

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [userAnchor, setUserAnchor] = useState<null | HTMLElement>(null);
  const [tenantAnchor, setTenantAnchor] = useState<null | HTMLElement>(null);
  const [tabsAnchor, setTabsAnchor] = useState<null | HTMLElement>(null);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const flatMenus = useMemo(() => flattenMenus(menus), [menus]);
  const collapsed = !narrow && app.collapsed;
  const drawerWidth = collapsed ? COLLAPSED_WIDTH : DRAWER_WIDTH;

  // 登录守卫 + 首屏数据
  useEffect(() => {
    if (!isLoggedIn()) {
      navigate(`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
      return;
    }
    void fetchMenus().catch(() => {});
    void fetchUserInfo().catch(() => {});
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
    const specialTitle =
      location.pathname === '/profile'
        ? t('个人资料')
        : location.pathname === '/profile/security'
          ? t('安全设置')
          : location.pathname === '/403'
            ? t('没有访问权限')
            : location.pathname === '/404'
              ? t('页面不存在')
              : '';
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

  const toggleMenu = useCallback((id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const go = (path: string) => {
    if (!path) return;
    if (/^https?:\/\//i.test(path)) {
      window.open(path, '_blank', 'noopener');
      return;
    }
    navigate(path);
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
    const path = location.pathname.toLowerCase();
    // 账号中心不在菜单树中，按固定路由给出可读名称，避免直接显示 profile 之类的路径片段
    if (path === '/profile') return [t('首页'), t('个人资料')];
    if (path === '/profile/security') return [t('首页'), t('个人资料'), t('安全设置')];
    const hit = flatMenus.find((menu) => normalizeMenuPath(menu.path).toLowerCase() === path);
    if (!hit) return [t('首页'), location.pathname.split('/').filter(Boolean).pop() || ''];
    return getMenuPath(flatMenus, hit).split(' › ').filter(Boolean);
  }, [flatMenus, location.pathname]);

  const siteName = app.siteName;
  const tenant = userInfo?.tenants?.find((item) => item.id === userInfo?.tenantId);
  const showTenant = userInfo?.enableTenant === true && (userInfo?.tenants?.length ?? 0) > 1;

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <Drawer
        variant={narrow ? 'temporary' : 'permanent'}
        open={narrow ? mobileOpen : true}
        onClose={() => setMobileOpen(false)}
        sx={{
          width: narrow ? DRAWER_WIDTH : drawerWidth,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: narrow ? DRAWER_WIDTH : drawerWidth,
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

            <Tooltip title={t('搜索菜单（Ctrl+K）')}>
              <IconButton aria-label={t('搜索菜单')} onClick={() => setSearchOpen(true)}>
                <Search fontSize="small" />
              </IconButton>
            </Tooltip>

            <LanguageSwitch />

            <Tooltip title={app.darkMode ? t('切换浅色') : t('切换深色')}>
              <IconButton aria-label={t('深浅主题')} onClick={app.toggleDark}>
                {app.darkMode ? <LightMode fontSize="small" /> : <DarkMode fontSize="small" />}
              </IconButton>
            </Tooltip>

            {showTenant ? (
              <>
                <Tooltip title={t('切换租户')}>
                  <IconButton aria-label={t('切换租户')} onClick={(e) => setTenantAnchor(e.currentTarget)}>
                    <Business fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Menu anchorEl={tenantAnchor} open={!!tenantAnchor} onClose={() => setTenantAnchor(null)}>
                  <MenuItem disabled>{tenant?.name || userInfo?.tenantName || t('系统管理后台')}</MenuItem>
                  <Divider />
                  {(userInfo?.tenants ?? []).map((item) => (
                    <MenuItem
                      key={item.id}
                      selected={item.id === userInfo?.tenantId}
                      onClick={async () => {
                        setTenantAnchor(null);
                        if (item.id === userInfo?.tenantId) return;
                        try {
                          await api.user.switchTenant(item.id);
                          window.location.reload();
                        } catch (error) {
                          console.error(error);
                        }
                      }}
                    >
                      {item.name || item.code || item.id}
                    </MenuItem>
                  ))}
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
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 1.5, py: 0.5, borderBottom: 1, borderColor: 'divider', overflowX: 'auto' }}>
          {tabs.map((tab) => (
            <Box
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                navigate(tab.fullPath);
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
              <Typography variant="body2">{tab.title}</Typography>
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
                closeOtherTabs(activeTabId);
              }}
            >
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
              {t('关闭全部')}
            </MenuItem>
          </Menu>
        </Box>

        <Box component="main" sx={{ p: 2, flexGrow: 1, minWidth: 0 }}>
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