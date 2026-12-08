/**
 * AI 系统诊断（E-03）
 *
 * 仅系统管理员可见；按 `/Cube/GetAiConfig` 的 AISwitch 显示。
 * 触发 `GET /Admin/Index/AiDiagnose`（SSE）并把报告按 Markdown 增量渲染。
 *
 * SPA-55n：系统信息/服务器信息页不设独立的「系统诊断」按钮，诊断统一由 AI 助手承担。
 * 本组件仅作为工作台内的 AI 助手入口卡片存在（复用 AI 助手的对话能力，不新增
 * 独立诊断按钮）；服务器信息页不提供内存回收与重启系统操作。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material';
import SmartToyOutlinedIcon from '@mui/icons-material/SmartToyOutlined';
import api from '@/api';
import { getCurrentLanguage, t } from '@/i18n';
import { renderMarkdown } from '@/utils/markdown';
import { parseSseJson, readSseStream } from '@/utils/sse';
import { useUserStore } from '@/stores/user';

function serviceUrl(path: string): string {
  const base = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
  if (/^https?:\/\//i.test(base)) return `${base.replace(/\/+$/, '').replace(/\/api$/i, '')}${path}`;
  return path;
}

export default function AiDiagnoseCard() {
  const userInfo = useUserStore((state) => state.userInfo);
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState('');
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (userInfo?.isSystemAdmin !== true) return;
    let cancelled = false;
    api.client
      .get('/Cube/GetAiConfig')
      .then((response) => {
        if (cancelled) return;
        const data = (response.data as { data?: { aiSwitch?: boolean } })?.data;
        setEnabled(data?.aiSwitch === true);
      })
      .catch(() => setEnabled(false));
    return () => {
      cancelled = true;
    };
  }, [userInfo?.isSystemAdmin]);

  const start = useCallback(async () => {
    setOpen(true);
    setRunning(true);
    setReport('');
    setError('');
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const token = api.tokenManager.getToken();
    const headers: Record<string, string> = { Accept: 'text/event-stream', 'Accept-Language': getCurrentLanguage() };
    if (token) headers.Authorization = `Bearer ${token}`;

    try {
      let response = await fetch(serviceUrl('/Admin/Index/AiDiagnose'), { headers, signal: controller.signal });
      if (response.status === 404 || response.status === 405) {
        response = await fetch(serviceUrl('/api/Admin/Index/AiDiagnose'), { headers, signal: controller.signal });
      }
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.includes('event-stream')) {
        const text = await response.text();
        let message = text;
        try {
          message = (JSON.parse(text) as { message?: string }).message || text;
        } catch {
          /* 非 JSON 直接展示 */
        }
        throw new Error(message || t('AI 诊断仅对管理员开放'));
      }

      await readSseStream(response, (event) => {
        const payload = parseSseJson<{ type?: string; content?: string; message?: string }>(event);
        if (!payload) return;
        if (payload.type === 'text' && payload.content) {
          setReport((prev) => prev + payload.content);
        } else if (payload.type === 'error') {
          setError(payload.message || t('AI 请求失败'));
          return false;
        } else if (payload.type === 'done') {
          setRunning(false);
          return false;
        }
      });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') setError((err as Error)?.message || t('AI 请求失败'));
    } finally {
      setRunning(false);
    }
  }, []);

  const close = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
    setOpen(false);
  };

  if (userInfo?.isSystemAdmin !== true || !enabled) return null;

  return (
    <>
      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <SmartToyOutlinedIcon color="primary" />
            <Box sx={{ flex: 1, minWidth: 180 }}>
              <Typography variant="subtitle1">{t('AI 诊断')}</Typography>
              <Typography variant="caption" color="text.secondary">
                {t('仅系统管理员可见')} · {t('分析当前数据')}
              </Typography>
            </Box>
            <Chip size="small" variant="outlined" label="SSE" />
            <Button variant="contained" size="small" onClick={() => void start()}>
              {t('AI 诊断')}
            </Button>
          </Box>
        </CardContent>
      </Card>

      <Dialog open={open} onClose={close} maxWidth="md" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {t('AI 诊断')}
          {running ? <CircularProgress size={16} /> : null}
        </DialogTitle>
        <DialogContent dividers>
          {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
          {report ? (
            <Box
              sx={{
                '& pre': { bgcolor: 'action.hover', p: 1, borderRadius: 1, overflow: 'auto' },
                '& table': { borderCollapse: 'collapse' },
                '& td, & th': { border: 1, borderColor: 'divider', px: 1 },
              }}
              dangerouslySetInnerHTML={{ __html: renderMarkdown(report) }}
            />
          ) : running ? (
            <Typography color="text.secondary">{t('正在诊断…')}</Typography>
          ) : (
            <Typography color="text.secondary">{t('暂无数据')}</Typography>
          )}
        </DialogContent>
        <DialogActions>
          {!running ? (
            <Button onClick={() => void start()}>{t('重试')}</Button>
          ) : null}
          <Button onClick={close}>{t('关闭')}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
