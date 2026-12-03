/**
 * 全局确认对话框
 *
 * 以 Promise 形式替代 window.confirm：`const ok = await confirm({ title, content, danger })`。
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';
import { t } from '@/i18n';

export interface ConfirmOptions {
  title?: string;
  content?: string;
  okText?: string;
  cancelText?: string;
  danger?: boolean;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn>(async () => false);

/** 使用确认对话框 */
export function useConfirm(): ConfirmFn {
  return useContext(ConfirmContext);
}

export default function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<ConfirmOptions>({});
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((next) => {
    // 上一个未结束的确认（极少见）按取消处理，避免 Promise 永久悬挂
    resolverRef.current?.(false);
    setOptions(next ?? {});
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const finish = (value: boolean) => {
    setOpen(false);
    resolverRef.current?.(value);
    resolverRef.current = null;
  };

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <Dialog open={open} onClose={() => finish(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{options.title ?? t('确定')}</DialogTitle>
        {options.content ? (
          <DialogContent>
            <DialogContentText sx={{ whiteSpace: 'pre-wrap' }}>{options.content}</DialogContentText>
          </DialogContent>
        ) : null}
        <DialogActions>
          <Button onClick={() => finish(false)}>{options.cancelText ?? t('取消')}</Button>
          <Button color={options.danger ? 'error' : 'primary'} variant="contained" onClick={() => finish(true)}>
            {options.okText ?? t('确定')}
          </Button>
        </DialogActions>
      </Dialog>
    </ConfirmContext.Provider>
  );
}
