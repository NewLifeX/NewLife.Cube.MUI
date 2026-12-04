/**
 * AI 助手悬浮窗
 *
 * 协议与官方皮肤一致：`POST /Ai/AiChat`（body 携带 area/controller 目标页面）→ SSE：
 * `{type: content_delta|tool_call_start|tool_call_done|tool_call_error|run_js|error}`。
 * 能力：开关门控、按页面会话、工具调用展示、run_js 回传、fill_form 表单填充、
 * Markdown 渲染、深度推理开关、最大化与清空会话。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  IconButton,
  Paper,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import SendIcon from '@mui/icons-material/Send';
import api from '@/api';
import { getCurrentLanguage, t } from '@/i18n';
import { useAppStore } from '@/stores/app';
import { escapeHtml, renderMarkdown } from '@/utils/markdown';
import {
  encodeAiQuery,
  getAiListQuery,
  resolveAiTarget,
  resolvePageKind,
  resolveRecordId,
  type AiPageKind,
} from '@/utils/route';

interface ChatMsg {
  id: number;
  type: 'user' | 'assistant';
  html: string;
}

interface ToolCard {
  id: string;
  name: string;
  status: 'start' | 'done' | 'error';
}

/** 大小写不敏感读取对象属性（后端 JSON 命名策略可能变化） */
function readAny(source: Record<string, unknown> | undefined | null, ...names: string[]): unknown {
  if (!source) return undefined;
  const map = new Map(Object.keys(source).map((key) => [key.toLowerCase(), key]));
  for (const name of names) {
    const key = map.get(name.toLowerCase());
    if (key !== undefined) return source[key];
  }
  return undefined;
}

/** 服务端点地址：跨域部署时拼 origin 并剥离 /api；同源部署保持根路径 */
function serviceUrl(path: string): string {
  const base = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
  if (/^https?:\/\//i.test(base)) return `${base.replace(/\/+$/, '').replace(/\/api$/i, '')}${path}`;
  return path;
}

/** AI 端点请求头：令牌 + 当前语言 */
function buildHeaders(json = false): Record<string, string> {
  const headers: Record<string, string> = { 'Accept-Language': getCurrentLanguage() };
  const token = api.tokenManager.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json) headers['Content-Type'] = 'application/json';
  return headers;
}

function pageKeyOf(pathname: string): string {
  return pathname.replace(/^\//, '') || '/';
}

function loadSessionId(key: string): string {
  const storageKey = 'cube-ai-session:' + key;
  let sid = sessionStorage.getItem(storageKey);
  if (!sid) {
    sid = 's' + Date.now() + Math.random().toString(16).substring(2, 8);
    sessionStorage.setItem(storageKey, sid);
  }
  return sid;
}

/** 序列化脚本执行结果，处理循环引用/函数等无法 JSON 化的值 */
function serializeResult(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'function') return '[Function]';
  if (typeof value === 'symbol' || typeof value === 'bigint') return String(value);
  if (typeof value === 'object') {
    try {
      const text = JSON.stringify(value);
      return text === undefined ? String(value) : text;
    } catch {
      return String(value);
    }
  }
  return JSON.stringify(value);
}

let seq = 0;

export default function AiAssistant() {
  const location = useLocation();
  const aiFeature = useAppStore((state) => state.site?.features?.ai);
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [primaryColor, setPrimaryColor] = useState('#2ecc71');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [tools, setTools] = useState<ToolCard[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [think, setThink] = useState(false);
  const [maximized, setMaximized] = useState(() => localStorage.getItem('cube-ai-maximized') === '1');
  const bodyRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef('');
  const pageKey = pageKeyOf(location.pathname);
  const pageKind = useMemo<AiPageKind>(() => resolvePageKind(location.pathname, location.search), [location.pathname, location.search]);
  const recordId = useMemo(() => resolveRecordId(location.pathname, location.search), [location.pathname, location.search]);
  const target = useMemo(() => resolveAiTarget(location.pathname), [location.pathname]);

  // 页面切换时切换会话（组件常驻，不重新挂载）
  useEffect(() => {
    sessionRef.current = loadSessionId(pageKey);
  }, [pageKey]);

  // AI 开关与配色（/Cube/GetAiConfig）；站点 features.ai.enabled 显式为 false 时同样隐藏
  useEffect(() => {
    if (aiFeature?.enabled === false) {
      setEnabled(false);
      return;
    }
    let cancelled = false;
    api.client
      .get('/Cube/GetAiConfig')
      .then((response) => {
        if (cancelled) return;
        const data = (response.data as { data?: Record<string, unknown> })?.data;
        setEnabled(!!readAny(data, 'aiSwitch'));
        const primary = readAny(data, 'aiPrimaryColor');
        if (primary) setPrimaryColor(String(primary));
      })
      .catch(() => {
        /* AISwitch 默认关闭：配置不可用时保持隐藏 */
      });
    return () => {
      cancelled = true;
    };
  }, [aiFeature?.enabled]);

  // Mermaid 渲染：站点下发 mermaidUrl 时，把 ```mermaid 代码块渲染为图表
  useEffect(() => {
    const url = aiFeature?.mermaidUrl;
    const root = bodyRef.current;
    if (!url || !root || streaming) return;
    const blocks = Array.from(root.querySelectorAll('code.language-mermaid'));
    if (!blocks.length) return;
    let cancelled = false;
    const render = async () => {
      const win = window as unknown as { mermaid?: { initialize: (options: Record<string, unknown>) => void; run: (options: Record<string, unknown>) => Promise<void> } };
      if (!win.mermaid) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          script.src = url;
          script.onload = () => resolve();
          script.onerror = () => reject(new Error('mermaid load failed'));
          document.head.appendChild(script);
        });
      }
      if (cancelled || !win.mermaid) return;
      win.mermaid.initialize({ startOnLoad: false, theme: 'default' });
      for (const block of blocks) {
        const pre = block.parentElement;
        if (!pre) continue;
        const div = document.createElement('div');
        div.className = 'mermaid';
        div.textContent = block.textContent ?? '';
        pre.replaceWith(div);
      }
      await win.mermaid.run({ querySelector: '.mermaid' });
    };
    void render().catch(() => {
      /* Mermaid 脚本不可用时保留原始代码块 */
    });
    return () => {
      cancelled = true;
    };
  }, [streaming, aiFeature?.mermaidUrl]);

  const scrollBottom = useCallback(() => {
    requestAnimationFrame(() => {
      if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    });
  }, []);

  const postOperationResult = useCallback(async (checkpointId: string, result: string) => {
    try {
      await fetch(serviceUrl('/Ai/OperationResult'), {
        method: 'POST',
        headers: buildHeaders(true),
        body: JSON.stringify({ checkpointId, result }),
      });
    } catch {
      /* 回传失败忽略，后端会超时失败 */
    }
  }, []);

  const handleRunJs = useCallback(
    (json: Record<string, unknown>) => {
      const checkpointId = String(json.checkpointId ?? '');
      const script = String(json.script ?? '');
      let result: string;
      try {
        // 模型可能下发表达式或多语句脚本：先按表达式求值，语法错误再按语句执行，避免副作用脚本执行两次
        let value: unknown;
        try {
          value = new Function(`return (${script})`)();
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
          value = new Function(script)();
        }
        result = JSON.stringify({ ok: true, value: serializeResult(value) });
      } catch (error) {
        result = JSON.stringify({ ok: false, error: (error as Error)?.message || String(error) });
      }
      if (result.length > 8192) result = result.substring(0, 8192);
      void postOperationResult(checkpointId, result);
    },
    [postOperationResult],
  );

  const handleToolEvent = useCallback((status: 'start' | 'done' | 'error', json: Record<string, unknown>) => {
    const toolId = String(json.toolCallId ?? json.id ?? '');
    const name = String(json.name ?? json.tool ?? t('工具'));
    setTools((prev) => {
      const exist = prev.find((item) => item.id === toolId);
      if (status === 'start') {
        if (exist) return prev.map((item) => (item.id === toolId ? { ...item, name: name || item.name, status } : item));
        return [...prev, { id: toolId, name, status }];
      }
      return prev.map((item) => (item.id === toolId ? { ...item, status } : item));
    });

    // fill_form 完成 → 派发全局事件，表单弹窗监听后填充
    if (status === 'done' && name === 'fill_form' && json.result) {
      try {
        const data = JSON.parse(String(json.result)) as { kind?: string; values?: Record<string, unknown> };
        if (data?.kind === 'fill_form' && data.values) {
          window.dispatchEvent(new CustomEvent('cube:ai-fill-form', { detail: { values: data.values } }));
        }
      } catch {
        /* 解析失败忽略 */
      }
    }
  }, []);

  const send = useCallback(
    async (prefill?: string) => {
      const text = (prefill ?? input).trim();
      if (!text || streaming) return;
      setInput('');
      setStreaming(true);

      const userMsg: ChatMsg = { id: ++seq, type: 'user', html: escapeHtml(text) };
      const assistMsg: ChatMsg = { id: ++seq, type: 'assistant', html: '' };
      setMessages((prev) => [...prev, userMsg, assistMsg]);
      let full = '';

      const updateAssist = (html: string) => {
        setMessages((prev) => prev.map((item) => (item.id === assistMsg.id ? { ...item, html } : item)));
      };

      try {
        const response = await fetch(serviceUrl('/Ai/AiChat'), {
          method: 'POST',
          headers: buildHeaders(true),
          body: JSON.stringify({
            sessionId: sessionRef.current,
            message: text,
            page: pageKind,
            mode: recordId > 0 ? 'edit' : 'add',
            id: recordId,
            query: encodeAiQuery(getAiListQuery(location.pathname)),
            area: target.area,
            controller: target.controller,
            url: location.pathname,
            think,
          }),
        });
        if (!response.ok) {
          const body = await response.text();
          let message = `HTTP ${response.status}`;
          try {
            const json = JSON.parse(body) as Record<string, unknown>;
            message = String(readAny(json, 'message') ?? message);
          } catch {
            /* 非 JSON 响应体，保留状态码 */
          }
          throw new Error(message);
        }

        // 后端失败时返回 application/json（如 AISwitch 关闭），需明确提示而非静默无响应
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('text/event-stream')) {
          const body = await response.text();
          let message = t('AI 请求失败');
          try {
            const json = JSON.parse(body) as Record<string, unknown>;
            message = String(readAny(json, 'message') ?? readAny(json, 'data') ?? message);
          } catch {
            /* 保留通用错误 */
          }
          throw new Error(message);
        }
        if (!response.body) throw new Error(t('AI 请求失败'));

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            const raw = line.trim();
            if (!raw.startsWith('data:')) continue;
            let json: Record<string, unknown>;
            try {
              json = JSON.parse(raw.substring(5).trim()) as Record<string, unknown>;
            } catch {
              continue;
            }
            if (!json) continue;
            if (json.type === 'content_delta') {
              full += String(json.content ?? '');
              updateAssist(renderMarkdown(full));
              scrollBottom();
            } else if (json.type === 'tool_call_start') {
              handleToolEvent('start', json);
            } else if (json.type === 'tool_call_done') {
              handleToolEvent('done', json);
            } else if (json.type === 'tool_call_error') {
              handleToolEvent('error', json);
            } else if (json.type === 'run_js') {
              handleRunJs(json);
            } else if (json.type === 'error') {
              updateAssist(`<span style="color:#c62828">⚠️ ${escapeHtml(String(json.message ?? t('AI 调用失败')))}</span>`);
              scrollBottom();
            }
          }
        }
      } catch (error) {
        updateAssist(
          `<span style="color:#c62828">⚠️ ${escapeHtml((error as Error)?.message || t('请求失败'))}</span><br/><small>${t(
            '请确认 AI 服务已启用（系统设置中开启 AISwitch）',
          )}</small>`,
        );
      } finally {
        setTools((prev) =>
          prev.map((tool) => (tool.status === 'start' ? { ...tool, status: 'error', name: tool.name + t('（中断）') } : tool)),
        );
        setStreaming(false);
      }
    },
    [handleRunJs, handleToolEvent, input, location.pathname, pageKind, recordId, scrollBottom, streaming, target, think],
  );

  const quickActions = useMemo(() => {
    const list = [
      { label: t('分析当前数据'), prompt: t('分析当前列表数据') },
      { label: t('帮我填表'), prompt: t('帮我填写当前表单') },
      { label: t('系统诊断'), prompt: t('检查系统运行状态') },
    ];
    return pageKind === 'detail' ? list.slice(0, 1).concat(list.slice(2)) : list;
  }, [pageKind]);

  const clear = () => {
    setMessages([]);
    setTools([]);
    sessionStorage.removeItem('cube-ai-session:' + pageKey);
    sessionRef.current = loadSessionId(pageKey);
  };

  const toggleMaximize = () => {
    setMaximized((value) => {
      const next = !value;
      localStorage.setItem('cube-ai-maximized', next ? '1' : '0');
      return next;
    });
    scrollBottom();
  };

  if (!enabled) return null;

  const color = primaryColor || '#2ecc71';

  return (
    <>
      {/* 悬浮球 */}
      {!open ? (
        <Tooltip title={t('AI 助手')}>
          <span>
            <IconButton
              aria-label={t('AI 助手')}
              onClick={() => setOpen(true)}
              sx={{
                position: 'fixed',
                right: 24,
                bottom: 24,
                width: 56,
                height: 56,
                bgcolor: color,
                color: '#fff',
                boxShadow: 4,
                zIndex: 1300,
                '&:hover': { bgcolor: color, opacity: 0.9 },
              }}
            >
              <SmartToyIcon />
            </IconButton>
          </span>
        </Tooltip>
      ) : null}

      {/* 对话面板 */}
      {open ? (
        <Paper
          elevation={8}
          sx={{
            position: 'fixed',
            zIndex: 1300,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            ...(maximized
              ? { inset: 20, width: 'auto', height: 'auto' }
              : { right: 24, bottom: 24, width: 380, height: 'min(560px, calc(100vh - 120px))', maxWidth: 'calc(100vw - 32px)' }),
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 1.25, bgcolor: color, color: '#fff' }}>
            <SmartToyIcon fontSize="small" />
            <Typography variant="subtitle2" sx={{ flex: 1 }} noWrap>
              {t('AI 助手')}
            </Typography>
            <Typography variant="caption" sx={{ opacity: 0.8, maxWidth: 120 }} noWrap>
              {location.pathname}
            </Typography>
            <Tooltip title={maximized ? t('还原') : t('最大化')}>
              <IconButton size="small" sx={{ color: '#fff' }} onClick={toggleMaximize}>
                {maximized ? <FullscreenExitIcon fontSize="small" /> : <FullscreenIcon fontSize="small" />}
              </IconButton>
            </Tooltip>
            <Tooltip title={t('清空会话')}>
              <IconButton size="small" sx={{ color: '#fff' }} onClick={clear}>
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={t('关闭')}>
              <IconButton size="small" sx={{ color: '#fff' }} onClick={() => setOpen(false)}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>

          <Box ref={bodyRef} sx={{ flex: 1, overflowY: 'auto', p: 1.5 }}>
            {!messages.length ? (
              <Box sx={{ textAlign: 'center', color: 'text.secondary', py: 4 }}>
                <SmartToyIcon sx={{ fontSize: 40, color, mb: 1 }} />
                <Typography variant="body2">{t('我是 AI 助手，可以分析数据、填写表单、检查系统状态')}</Typography>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'center', mt: 2 }}>
                  {quickActions.map((action) => (
                    <Chip key={action.prompt} size="small" label={action.label} onClick={() => void send(action.prompt)} />
                  ))}
                </Box>
              </Box>
            ) : null}

            {messages.map((message) => (
              <Box key={message.id} sx={{ display: 'flex', justifyContent: message.type === 'user' ? 'flex-end' : 'flex-start', mb: 1 }}>
                <Box
                  className={message.type === 'assistant' ? 'cube-ai-markdown' : undefined}
                  sx={{
                    maxWidth: '92%',
                    px: 1.5,
                    py: 1,
                    borderRadius: 2,
                    bgcolor: message.type === 'user' ? color : 'action.hover',
                    color: message.type === 'user' ? '#fff' : 'text.primary',
                    fontSize: 14,
                    overflowWrap: 'anywhere',
                    '& p': { m: 0, mb: 0.75 },
                    '& p:last-child': { mb: 0 },
                    '& pre': { bgcolor: 'action.selected', p: 1, borderRadius: 1, overflowX: 'auto', m: 0.5 },
                    '& code': { fontFamily: 'Consolas, monospace', fontSize: 12 },
                    '& ul, & ol': { pl: 2.5, my: 0.5 },
                    '& table': { borderCollapse: 'collapse', fontSize: 12, my: 0.5 },
                    '& th, & td': { border: '1px solid', borderColor: 'divider', px: 0.75, py: 0.25 },
                    '& blockquote': { borderLeft: 3, borderColor: color, m: 0.5, pl: 1, color: 'text.secondary' },
                    '& a': { color },
                  }}
                  dangerouslySetInnerHTML={{ __html: message.html || (message.type === 'assistant' && streaming ? '…' : '') }}
                />
              </Box>
            ))}

            {tools.map((tool) => (
              <Typography key={tool.id} variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                {tool.status === 'start' ? '⏳' : tool.status === 'done' ? '✅' : '❌'} <b>{tool.name}</b>{' '}
                {tool.status === 'start' ? t('调用中...') : tool.status === 'done' ? t('完成') : t('失败')}
              </Typography>
            ))}
          </Box>

          <Divider />
          <Box sx={{ p: 1.5 }}>
            <TextField
              fullWidth
              multiline
              maxRows={4}
              size="small"
              value={input}
              disabled={streaming}
              placeholder={t('输入问题，Enter 发送')}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 0.5 }}>
              <Tooltip title={t('深度推理更准确，但耗时更长')}>
                <FormControlLabel
                  sx={{ m: 0 }}
                  control={<Checkbox size="small" checked={think} onChange={(e) => setThink(e.target.checked)} />}
                  label={<Typography variant="caption">{t('深度')}</Typography>}
                />
              </Tooltip>
              <Button
                size="small"
                variant="contained"
                endIcon={streaming ? <CircularProgress size={14} color="inherit" /> : <SendIcon />}
                disabled={streaming || !input.trim()}
                onClick={() => void send()}
                sx={{ bgcolor: color, '&:hover': { bgcolor: color, opacity: 0.9 } }}
              >
                {t('发送')}
              </Button>
            </Box>
          </Box>
        </Paper>
      ) : null}
    </>
  );
}
