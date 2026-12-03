/** 全局轻提示渲染（Snackbar 队列） */
import { Alert, Snackbar, Stack } from '@mui/material';
import { useNoticeStore } from '@/stores/notice';

export default function ToastHost() {
  const items = useNoticeStore((state) => state.items);
  const remove = useNoticeStore((state) => state.remove);

  if (!items.length) return null;

  return (
    <Stack spacing={1} sx={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 2000 }}>
      {items.map((item) => (
        <Snackbar
          key={item.id}
          open
          autoHideDuration={3500}
          onClose={() => remove(item.id)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        >
          <Alert severity={item.severity} variant="filled" onClose={() => remove(item.id)} sx={{ minWidth: 240 }}>
            {item.message}
          </Alert>
        </Snackbar>
      ))}
    </Stack>
  );
}
