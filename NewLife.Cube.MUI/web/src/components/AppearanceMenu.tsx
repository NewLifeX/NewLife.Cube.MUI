/**
 * 外观设置（B-07）
 *
 * 主题（浅色/深色）、布局（侧边/顶部/混合）持久化到 localStorage；语言切换复用词表，
 * 切换后刷新页面以同步后端本地化元数据。
 */
import { useState } from 'react';
import {
  Box,
  Button,
  Divider,
  IconButton,
  ListItemText,
  Menu,
  MenuItem,
  Popover,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined';
import LightModeIcon from '@mui/icons-material/LightMode';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import ViewSidebarIcon from '@mui/icons-material/ViewSidebar';
import ViewAgendaIcon from '@mui/icons-material/ViewAgenda';
import ViewQuiltIcon from '@mui/icons-material/ViewQuilt';
import { useAppStore, type LayoutMode } from '@/stores/app';
import { getCurrentLanguage, hasExplicitLanguage, resolveSelectableLanguages, setAutoLanguage, setLanguage, t } from '@/i18n';

export default function AppearanceMenu() {
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const [langAnchor, setLangAnchor] = useState<null | HTMLElement>(null);
  const darkMode = useAppStore((state) => state.darkMode);
  const layout = useAppStore((state) => state.layout);
  const toggleDark = useAppStore((state) => state.toggleDark);
  const setLayout = useAppStore((state) => state.setLayout);
  const site = useAppStore((state) => state.site);
  const locked = site?.language?.locked === true;
  const current = getCurrentLanguage();
  const options = resolveSelectableLanguages(site?.language?.options);

  return (
    <>
      <Tooltip title={t('外观设置')}>
        <IconButton aria-label={t('外观设置')} onClick={(event) => setAnchor(event.currentTarget)}>
          <PaletteOutlinedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { width: 300, p: 2 } } }}
      >
        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          {t('主题模式')}
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          fullWidth
          value={darkMode ? 'dark' : 'light'}
          onChange={(_, value) => {
            if (!value) return;
            const target = value === 'dark';
            if (target !== darkMode) toggleDark();
          }}
        >
          <ToggleButton value="light">
            <LightModeIcon fontSize="small" sx={{ mr: 0.5 }} /> {t('浅色')}
          </ToggleButton>
          <ToggleButton value="dark">
            <DarkModeIcon fontSize="small" sx={{ mr: 0.5 }} /> {t('深色')}
          </ToggleButton>
        </ToggleButtonGroup>

        <Divider sx={{ my: 2 }} />
        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          {t('布局模式')}
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          fullWidth
          value={layout}
          onChange={(_, value: LayoutMode | null) => value && setLayout(value)}
        >
          <ToggleButton value="side">
            <ViewSidebarIcon fontSize="small" sx={{ mr: 0.5 }} /> {t('侧边布局')}
          </ToggleButton>
          <ToggleButton value="top">
            <ViewAgendaIcon fontSize="small" sx={{ mr: 0.5 }} /> {t('顶部布局')}
          </ToggleButton>
          <ToggleButton value="mix">
            <ViewQuiltIcon fontSize="small" sx={{ mr: 0.5 }} /> {t('混合布局')}
          </ToggleButton>
        </ToggleButtonGroup>

        <Divider sx={{ my: 2 }} />
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography variant="subtitle2">{t('界面语言')}</Typography>
          <Button size="small" disabled={locked} onClick={(event) => setLangAnchor(event.currentTarget)}>
            {options.find((item) => item.value === current)?.label ?? current}
          </Button>
        </Box>
        {locked ? (
          <Typography variant="caption" color="text.secondary">
            {t('语言已锁定')}
          </Typography>
        ) : null}
      </Popover>

      <Menu anchorEl={langAnchor} open={!!langAnchor} onClose={() => setLangAnchor(null)}>
        <MenuItem
          selected={!hasExplicitLanguage()}
          onClick={() => {
            setLangAnchor(null);
            setAutoLanguage();
          }}
        >
          <ListItemText primary={t('跟随系统')} />
        </MenuItem>
        {options.map((item) => (
          <MenuItem
            key={item.value}
            selected={hasExplicitLanguage() && item.value === current}
            onClick={() => {
              setLangAnchor(null);
              if (item.value !== current || !hasExplicitLanguage()) setLanguage(item.value);
            }}
          >
            <ListItemText primary={item.label} />
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
