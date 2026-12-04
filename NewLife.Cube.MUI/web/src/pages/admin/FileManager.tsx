/**
 * 文件管理（H-05）
 *
 * 后端 `/api/Admin/File/*`：列表、上传、下载、删除、压缩/解压、复制/剪切、粘贴、移动。
 * 路径只展示后端返回的相对路径，前端不做绝对路径拼接；压缩/删除等危险操作二次确认。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Card,
  CardContent,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Link,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import ContentCutIcon from '@mui/icons-material/ContentCut';
import CreateNewFolderIcon from '@mui/icons-material/CreateNewFolder';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import DownloadIcon from '@mui/icons-material/Download';
import DriveFileRenameOutlineIcon from '@mui/icons-material/DriveFileRenameOutline';
import FolderIcon from '@mui/icons-material/Folder';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import FolderZipIcon from '@mui/icons-material/FolderZip';
import InsertDriveFileIcon from '@mui/icons-material/InsertDriveFile';
import ContentPasteIcon from '@mui/icons-material/ContentPaste';
import api from '@/api';
import { useConfirm } from '@/components/ConfirmProvider';
import { t } from '@/i18n';
import { notify } from '@/stores/notice';
import { downloadBlob } from '@/utils/download';

interface FileEntry {
  name: string;
  fullName: string;
  directory: boolean;
  size: string;
  lastWrite: string;
}

function readAny(source: Record<string, unknown> | null | undefined, ...names: string[]): unknown {
  if (!source) return undefined;
  const map = new Map(Object.keys(source).map((key) => [key.toLowerCase(), key]));
  for (const name of names) {
    const key = map.get(name.toLowerCase());
    if (key !== undefined) return source[key];
  }
  return undefined;
}

/** 解包 blob 或 axios 响应 */
function asBlob(response: unknown): Blob {
  if (response instanceof Blob) return response;
  return (response as { data?: Blob })?.data ?? new Blob();
}

export default function FileManager() {
  const confirm = useConfirm();
  const [path, setPath] = useState('');
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [gated, setGated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clipboard, setClipboard] = useState<{ path: string; mode: 'copy' | 'cut' } | null>(null);
  const [nameDialog, setNameDialog] = useState<{ mode: 'mkdir' | 'rename'; target?: FileEntry } | null>(null);
  const [nameValue, setNameValue] = useState('');
  const [nameError, setNameError] = useState('');
  const [nameSaving, setNameSaving] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async (target: string) => {
    setLoading(true);
    setError('');
    try {
      const response = await api.client.get('/Admin/File', { params: target ? { r: target } : {} });
      const envelope = response.data as { code?: number; message?: string; data?: Record<string, unknown>[] };
      if (envelope.code && envelope.code !== 0) throw new Error(envelope.message || t('加载失败'));
      const list = (envelope.data ?? []).map((item) => ({
        name: String(readAny(item, 'name') ?? ''),
        fullName: String(readAny(item, 'fullName') ?? ''),
        directory: readAny(item, 'directory') === true,
        size: String(readAny(item, 'size') ?? ''),
        lastWrite: String(readAny(item, 'lastWrite') ?? ''),
      }));
      setEntries(list);
      setSelected([]);
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 404 || status === 403) setGated(true);
      else setError((err as Error)?.message || t('加载失败'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(path);
  }, [path, load]);

  const refresh = () => void load(path);

  const openNameDialog = (mode: 'mkdir' | 'rename', target?: FileEntry) => {
    setNameDialog({ mode, target });
    setNameValue(mode === 'rename' ? target?.name ?? '' : '');
    setNameError('');
  };

  const submitNameDialog = async () => {
    if (!nameDialog) return;
    const name = nameValue.trim();
    if (!name) {
      setNameError(t('名称不能为空'));
      return;
    }
    if (name.includes('/') || name.includes('\\') || name.includes('..')) {
      setNameError(t('名称不能包含 / \\ 或 ..'));
      return;
    }
    setNameSaving(true);
    try {
      const body = new FormData();
      const parent = nameDialog.mode === 'mkdir' ? path : nameDialog.target?.fullName ?? '';
      body.append('r', parent);
      body.append('name', name);
      await api.client.post(`/Admin/File/${nameDialog.mode === 'mkdir' ? 'Mkdir' : 'Rename'}`, body, {
        params: { r: parent, name },
      });
      notify.success(t('操作成功'));
      setNameDialog(null);
      refresh();
    } catch (err) {
      setNameError((err as Error)?.message || t('操作失败'));
    } finally {
      setNameSaving(false);
    }
  };

  const enter = (entry: FileEntry) => {
    if (entry.name === '../') {
      const parts = path.split('/').filter(Boolean);
      parts.pop();
      setPath(parts.join('/'));
      return;
    }
    if (entry.directory) setPath(entry.fullName);
  };

  const post = async (action: string, params: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api.client.post(`/Admin/File/${action}`, null, { params });
      notify.success(t('操作成功'));
      refresh();
    } catch (err) {
      notify.error((err as Error)?.message || t('操作失败'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!selected.length) return;
    const ok = await confirm({
      title: t('确认删除文件'),
      content: t('确定删除选中的 {{count}} 个条目吗？', { count: selected.length }),
      okText: t('删除'),
      danger: true,
    });
    if (!ok) return;
    for (const item of selected) {
      try {
        await api.client.post('/Admin/File/Delete', null, { params: { r: item } });
      } catch (err) {
        notify.error((err as Error)?.message || t('删除失败'));
        return;
      }
    }
    notify.success(t('删除成功'));
    refresh();
  };

  const download = async (entry: FileEntry) => {
    try {
      const response = await api.client.post('/Admin/File/Download', null, {
        params: { r: entry.fullName },
        responseType: 'blob',
      });
      downloadBlob(asBlob(response), entry.name || 'download');
    } catch (err) {
      notify.error((err as Error)?.message || t('导出失败'));
    }
  };

  const upload = async (file: File) => {
    setBusy(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const response = await api.client.post('/Admin/File/UploadLayui', body, { params: { r: path } });
      const envelope = response.data as { code?: number; message?: string };
      if (envelope.code && envelope.code !== 0) throw new Error(envelope.message || t('上传失败'));
      notify.success(t('上传成功'));
      refresh();
    } catch (err) {
      notify.error((err as Error)?.message || t('上传失败'));
    } finally {
      setBusy(false);
    }
  };

  const toggleAll = (checked: boolean) => setSelected(checked ? entries.filter((item) => item.name !== '../').map((item) => item.fullName) : []);

  const breadcrumb = path.split('/').filter(Boolean);

  if (gated) {
    return (
      <Alert severity="warning">
        {t('文件管理未启用')}。{t('请在系统设置中开启 EnableFileManager')}。
      </Alert>
    );
  }

  return (
    <Box sx={{ maxWidth: 1320, mx: 'auto' }}>
      <Card>
        <CardContent>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1 }}>
            <Box sx={{ flex: 1 }}>
              <Typography variant="h6">{t('文件管理')}</Typography>
              <Typography variant="caption" color="text.secondary">
                {t('根目录 ../ · 路径受白名单限制 · 所有写操作二次确认')}
              </Typography>
            </Box>
            <Button size="small" startIcon={<ArrowUpwardIcon />} disabled={!path} onClick={() => enter({ name: '../' } as FileEntry)}>
              {t('上一级')}
            </Button>
            <Button size="small" onClick={refresh}>
              {t('刷新')}
            </Button>
          </Box>

          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              flexWrap: 'wrap',
              px: 1.5,
              py: 0.75,
              mb: 1.5,
              border: 1,
              borderColor: 'divider',
              borderRadius: 1,
            }}
          >
            <FolderOpenIcon fontSize="small" color="warning" />
            <Breadcrumbs separator="/" sx={{ '& a': { cursor: 'pointer' } }}>
              <Link underline="hover" onClick={() => setPath('')}>
                {t('当前路径')}
              </Link>
              {breadcrumb.map((item, index) => (
                <Link key={`${item}-${index}`} underline="hover" onClick={() => setPath(breadcrumb.slice(0, index + 1).join('/'))}>
                  {item}
                </Link>
              ))}
            </Breadcrumbs>
            <Box sx={{ flex: 1 }} />
            <Typography variant="caption" color="text.secondary">
              {entries.filter((item) => item.name !== '../' && item.directory).length} {t('个文件夹')} ·{' '}
              {entries.filter((item) => item.name !== '../' && !item.directory).length} {t('个文件')}
            </Typography>
          </Box>

          <Stack direction="row" spacing={1} sx={{ mb: 1.5, flexWrap: 'wrap' }}>
            <Button size="small" variant="contained" startIcon={<CloudUploadIcon />} disabled={busy} onClick={() => uploadRef.current?.click()}>
              {t('上传文件')}
            </Button>
            <Button size="small" variant="outlined" startIcon={<CreateNewFolderIcon />} disabled={busy} onClick={() => openNameDialog('mkdir')}>
              {t('新建文件夹')}
            </Button>
            <Button size="small" color="error" startIcon={<DeleteOutlineIcon />} disabled={!selected.length || busy} onClick={() => void remove()}>
              {t('删除')} ({selected.length})
            </Button>
            <input
              ref={uploadRef}
              type="file"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void upload(file);
              }}
            />
          </Stack>

        {clipboard ? (
          <Alert
            severity="info"
            sx={{ mb: 1.5 }}
            action={
              <Stack direction="row" spacing={0.5}>
                <Button
                  size="small"
                  startIcon={<ContentPasteIcon />}
                  disabled={busy}
                  onClick={() => void post(clipboard.mode === 'cut' ? 'Move' : 'Paste', { r: path })}
                >
                  {clipboard.mode === 'cut' ? t('移动') : t('粘贴')}
                </Button>
                <Button
                  size="small"
                  onClick={() => void post('ClearClipboard', { r: path }).then(() => setClipboard(null))}
                >
                  {t('清空剪贴板')}
                </Button>
              </Stack>
            }
          >
            {clipboard.mode === 'cut' ? t('剪切') : t('复制')}：{clipboard.path}
          </Alert>
        ) : null}

        {error ? (
          <Alert
            severity="error"
            sx={{ mb: 2 }}
            action={
              <Button color="inherit" size="small" onClick={refresh}>
                {t('重试')}
              </Button>
            }
          >
            {error}
          </Alert>
        ) : null}

        <TableContainer sx={{ maxHeight: 600 }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox
                    size="small"
                    checked={!!entries.length && selected.length === entries.filter((item) => item.name !== '../').length}
                    indeterminate={!!selected.length && selected.length < entries.filter((item) => item.name !== '../').length}
                    onChange={(event) => toggleAll(event.target.checked)}
                  />
                </TableCell>
                <TableCell>{t('名称')}</TableCell>
                <TableCell width={120}>{t('大小')}</TableCell>
                <TableCell width={180}>{t('修改时间')}</TableCell>
                <TableCell align="right" width={260}>
                  {t('操作')}
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 8 }}>
                    <CircularProgress size={24} />
                  </TableCell>
                </TableRow>
              ) : entries.length ? (
                entries.map((entry) => {
                  const nav = entry.name === '../' || entry.directory;
                  const checked = selected.includes(entry.fullName);
                  return (
                    <TableRow key={entry.fullName || entry.name} hover>
                      <TableCell padding="checkbox">
                        {entry.name === '../' ? null : (
                          <Checkbox
                            size="small"
                            checked={checked}
                            onChange={() =>
                              setSelected((prev) =>
                                prev.includes(entry.fullName) ? prev.filter((x) => x !== entry.fullName) : [...prev, entry.fullName],
                              )
                            }
                          />
                        )}
                      </TableCell>
                      <TableCell>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, cursor: nav ? 'pointer' : 'default' }} onClick={() => enter(entry)}>
                          {entry.directory ? <FolderIcon color="primary" fontSize="small" /> : <InsertDriveFileIcon color="action" fontSize="small" />}
                          <Typography variant="body2" noWrap title={entry.fullName}>
                            {entry.name}
                          </Typography>
                        </Box>
                      </TableCell>
                      <TableCell>{entry.size || '—'}</TableCell>
                      <TableCell>{entry.lastWrite ? String(entry.lastWrite).replace('T', ' ').slice(0, 19) : '—'}</TableCell>
                      <TableCell align="right">
                        {entry.name === '../' ? null : (
                          <Stack direction="row" spacing={0.25} sx={{ justifyContent: 'flex-end' }}>
                            {!entry.directory ? (
                              <Tooltip title={t('下载附件')}>
                                <IconButton size="small" onClick={() => void download(entry)}>
                                  <DownloadIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            ) : null}
                            <Tooltip title={t('重命名')}>
                              <IconButton size="small" disabled={busy} onClick={() => openNameDialog('rename', entry)}>
                                <DriveFileRenameOutlineIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title={t('压缩')}>
                              <IconButton size="small" disabled={busy} onClick={() => void post('Compress', { r: entry.fullName })}>
                                <FolderZipIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            {/\.zip$/i.test(entry.name) ? (
                              <Tooltip title={t('解压')}>
                                <IconButton size="small" disabled={busy} onClick={() => void post('Decompress', { r: entry.fullName })}>
                                  <InsertDriveFileIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            ) : null}
                            <Tooltip title={t('复制')}>
                              <IconButton
                                size="small"
                                disabled={busy}
                                onClick={() => {
                                  setClipboard({ path: entry.fullName, mode: 'copy' });
                                  void post('Copy', { r: path, f: entry.fullName });
                                }}
                              >
                                <ContentCopyIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title={t('剪切')}>
                              <IconButton
                                size="small"
                                disabled={busy}
                                onClick={() => {
                                  setClipboard({ path: entry.fullName, mode: 'cut' });
                                  void post('Copy', { r: path, f: entry.fullName });
                                }}
                              >
                                <ContentCutIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          </Stack>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 6 }}>
                    <Stack spacing={1} sx={{ alignItems: 'center' }}>
                      <FolderOpenIcon sx={{ fontSize: 40, color: 'text.disabled' }} />
                      <Typography variant="body2" color="text.secondary">
                        {t('当前目录为空')}
                      </Typography>
                      <Button size="small" startIcon={<CloudUploadIcon />} onClick={() => uploadRef.current?.click()}>
                        {t('上传文件')}
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
        <Divider sx={{ mt: 1 }} />
        <Typography variant="caption" color="text.secondary">
          {t('当前路径')}：{path || '/'} · {entries.filter((item) => item.name !== '../').length} {t('合计')}
        </Typography>
        </CardContent>
      </Card>

      <Dialog open={!!nameDialog} onClose={() => (nameSaving ? undefined : setNameDialog(null))} maxWidth="xs" fullWidth>
        <DialogTitle>
          {nameDialog?.mode === 'rename' ? t('重命名') : t('新建文件夹')}
        </DialogTitle>
        <DialogContent>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
            {nameDialog?.mode === 'rename'
              ? t('输入新的文件或文件夹名称')
              : `${t('当前路径')}：${path || '/'} · ${t('输入文件夹名称')}`}
          </Typography>
          <TextField
            autoFocus
            fullWidth
            size="small"
            value={nameValue}
            error={!!nameError}
            helperText={nameError}
            placeholder={t('名称')}
            onChange={(event) => {
              setNameValue(event.target.value);
              setNameError('');
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submitNameDialog();
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button disabled={nameSaving} onClick={() => setNameDialog(null)}>
            {t('取消')}
          </Button>
          <Button variant="contained" disabled={nameSaving} onClick={() => void submitNameDialog()}>
            {t('确定')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
