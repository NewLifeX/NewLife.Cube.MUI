/**
 * 菜单搜索（Ctrl+K）
 *
 * 支持显示名、菜单名、地址、拼音全拼与首字母；多关键字空格分隔。
 * 键盘：上下选择，Enter 跳转，Esc 关闭。
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Box,
  Chip,
  Dialog,
  DialogContent,
  InputAdornment,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  TextField,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import type { MenuItem } from '@newlifex/cube';
import { flattenMenus, searchMenus, type MenuSearchResult } from '@/utils/menuSearch';
import { resolveMenuIcon } from '@/utils/icon';
import { t } from '@/i18n';

export interface MenuSearchProps {
  open: boolean;
  menus: MenuItem[];
  onClose: () => void;
  onSelect: (path: string) => void;
}

export default function MenuSearch({ open, menus, onClose, onSelect }: MenuSearchProps): ReactNode {
  const [keyword, setKeyword] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const flat = useMemo(() => flattenMenus(menus), [menus]);
  const results = useMemo(() => searchMenus(flat, keyword, 12), [flat, keyword]);

  useEffect(() => {
    if (!open) return;
    setKeyword('');
    setActive(0);
    // 等 Dialog 过渡结束后聚焦，否则输入框可能拿不到焦点
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => setActive(0), [keyword]);

  const choose = (result: MenuSearchResult) => {
    onSelect(result.menu.path);
    onClose();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, results.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const result = results[active];
      if (result) choose(result);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth slotProps={{ transition: { onEntered: () => inputRef.current?.focus() } }}>
      <DialogContent sx={{ p: 0 }}>
        <Box sx={{ p: 2, pb: 1 }}>
          <TextField
            inputRef={inputRef}
            fullWidth
            autoFocus
            size="small"
            value={keyword}
            placeholder={t('输入菜单名称或拼音')}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={onKeyDown}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
                endAdornment: (
                  <InputAdornment position="end">
                    <Chip size="small" label="Ctrl+K" />
                  </InputAdornment>
                ),
              },
            }}
          />
        </Box>
        <List dense sx={{ maxHeight: 'min(60vh, 420px)', overflowY: 'auto', px: 1, pb: 1 }}>
          {results.map((result, index) => {
            const Icon = resolveMenuIcon(result.menu.icon);
            return (
              <ListItemButton
                key={`${result.menu.id}-${result.menu.path}`}
                selected={index === active}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(result)}
              >
                <ListItemIcon sx={{ minWidth: 36 }}>
                  <Icon fontSize="small" />
                </ListItemIcon>
                <ListItemText primary={result.menu.title} secondary={result.path || result.menu.path} />
              </ListItemButton>
            );
          })}
          {!results.length ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
              {t('无匹配菜单')}
            </Typography>
          ) : null}
        </List>
      </DialogContent>
    </Dialog>
  );
}
