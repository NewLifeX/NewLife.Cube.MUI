import { createTheme } from '@mui/material/styles';
import { getCurrentLanguage, isRtlLanguage } from '@/i18n';

const PAGINATION_LABELS: Record<string, { rowsPerPage: string; next: string; previous: string; first: string; last: string }> = {
  'zh-CN': { rowsPerPage: '每页行数', next: '下一页', previous: '上一页', first: '首页', last: '末页' },
  'zh-TW': { rowsPerPage: '每頁行數', next: '下一頁', previous: '上一頁', first: '首頁', last: '末頁' },
  'en-US': { rowsPerPage: 'Rows per page', next: 'Next page', previous: 'Previous page', first: 'First page', last: 'Last page' },
};

export function createAppTheme(darkMode: boolean) {
  const labels = PAGINATION_LABELS[getCurrentLanguage()] ?? PAGINATION_LABELS['en-US'];

  return createTheme({
    direction: isRtlLanguage(getCurrentLanguage()) ? 'rtl' : 'ltr',
    palette: {
      mode: darkMode ? 'dark' : 'light',
      primary: { main: '#1976d2' },
      secondary: { main: '#9c27b0' },
      background: {
        default: darkMode ? '#121212' : '#f5f6f8',
        paper: darkMode ? '#1e1e1e' : '#ffffff',
      },
    },
    shape: { borderRadius: 8 },
    typography: {
      fontFamily:
        '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "PingFang SC", "Microsoft YaHei", sans-serif',
      button: { textTransform: 'none' },
    },
    components: {
      MuiButton: {
        defaultProps: { size: 'small' },
      },
      MuiTextField: {
        defaultProps: { size: 'small', variant: 'outlined' },
      },
      MuiTableCell: {
        styleOverrides: { root: { paddingTop: 6, paddingBottom: 6 } },
      },
      MuiTablePagination: {
        defaultProps: {
          labelRowsPerPage: labels.rowsPerPage,
          labelDisplayedRows: ({ from, to, count }) => `${from}-${to} / ${count === -1 ? `>${to}` : count}`,
          getItemAriaLabel: (type) => {
            if (type === 'next') return labels.next;
            if (type === 'previous') return labels.previous;
            if (type === 'first') return labels.first;
            return labels.last;
          },
        },
      },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: { root: { border: '1px solid', borderColor: darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)' } },
      },
      MuiDrawer: {
        styleOverrides: { paper: { borderRight: '1px solid', borderColor: darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)' } },
      },
      MuiAppBar: {
        styleOverrides: { root: { backgroundImage: 'none' } },
      },
    },
  });
}
