/** 界面语言切换（站点语言清单 ∩ 前端词典） */
import { useState } from 'react';
import { Button, ListItemText, Menu, MenuItem, Tooltip } from '@mui/material';
import TranslateIcon from '@mui/icons-material/Translate';
import { useAppStore } from '@/stores/app';
import { getCurrentLanguage, hasExplicitLanguage, resolveSelectableLanguages, setAutoLanguage, setLanguage } from '@/i18n';
import { t } from '@/i18n';

/** 「跟随系统」菜单项键 */
const AUTO_KEY = '__auto__';

export default function LanguageSwitch() {
  const site = useAppStore((state) => state.site);
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const locked = site?.language?.locked === true;
  const current = getCurrentLanguage();
  const options = resolveSelectableLanguages(site?.language?.options);

  return (
    <>
      <Tooltip title={t('界面语言')}>
        <span>
          <Button
            color="inherit"
            disabled={locked}
            aria-label={t('界面语言')}
            onClick={(e) => setAnchor(e.currentTarget)}
            sx={{ minWidth: 0, px: 1 }}
          >
            <TranslateIcon fontSize="small" />
          </Button>
        </span>
      </Tooltip>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        <MenuItem
          selected={!hasExplicitLanguage()}
          onClick={() => {
            setAnchor(null);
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
              setAnchor(null);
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
