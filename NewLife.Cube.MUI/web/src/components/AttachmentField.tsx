/**
 * 附件上传控件（D-05）
 *
 * 上传走实体控制器附件接口 `POST {type}/attachments`，返回 `{ attId, filePath, contentType }`，
 * 字段只回填 `filePath`；预览/下载优先使用附件的 `/Cube/Image/{id}`、`/Cube/File/{id}`。
 * 无实体上下文（如搜索区）时退化为地址输入框。
 */
import { useMemo, useRef, useState, type DragEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  Link,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import DownloadIcon from '@mui/icons-material/Download';
import InsertDriveFileIcon from '@mui/icons-material/InsertDriveFile';
import VisibilityIcon from '@mui/icons-material/Visibility';
import api from '@/api';
import { t } from '@/i18n';
import { notify } from '@/stores/notice';
import {
  attachmentUrl,
  extractAttachmentId,
  formatFileSize,
  isImagePath,
  MAX_UPLOAD_SIZE,
  MAX_UPLOAD_COUNT,
  splitAttachmentPaths,
  validateUploadFile,
} from '@/utils/upload';

export interface AttachmentFieldProps {
  value: unknown;
  onChange: (value: unknown) => void;
  /** 实体路径，如 /Admin/User；缺失时退化为地址输入 */
  type?: string;
  /** 主记录主键，新增时为 0/空 */
  recordId?: string | number | null;
  label?: string;
  kind?: 'image' | 'file';
  multiple?: boolean;
  disabled?: boolean;
  required?: boolean;
  description?: string;
}

interface AttachmentMeta {
  attId?: number;
  contentType?: string;
}

/** 单文件条目（路径 + 本次会话内的附件编号） */
interface AttachmentItem {
  path: string;
  attId?: number;
}

function toItems(value: unknown, multiple: boolean): AttachmentItem[] {
  const paths = multiple ? splitAttachmentPaths(value) : value ? [String(value)] : [];
  return paths.map((path) => ({ path, attId: extractAttachmentId(path) ?? undefined }));
}

export default function AttachmentField({
  value,
  onChange,
  type,
  recordId,
  label,
  kind = 'file',
  multiple = false,
  disabled = false,
  required = false,
  description,
}: AttachmentFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<AttachmentItem | null>(null);
  const [meta, setMeta] = useState<Record<string, AttachmentMeta>>({});

  const items = useMemo(() => toItems(value, multiple), [value, multiple]);
  const canUpload = !!type;

  const setItems = (next: AttachmentItem[]) => {
    if (multiple) onChange(next.map((item) => item.path).join(','));
    else onChange(next[0]?.path ?? '');
  };

  const upload = async (file: File) => {
    setError('');
    const invalid = validateUploadFile(file, { kind, maxSize: MAX_UPLOAD_SIZE });
    if (invalid) {
      const message = invalid.startsWith('文件大小超过限制')
        ? t('文件大小超过限制（最大 {{size}}）', { size: formatFileSize(MAX_UPLOAD_SIZE) })
        : invalid.startsWith('不支持的文件类型')
          ? t('不支持的文件类型')
          : t(invalid);
      setError(message);
      notify.warning(message);
      return;
    }
    if (multiple && items.length >= MAX_UPLOAD_COUNT) {
      const message = t('附件数量超过限制（最多 {{count}} 个）', { count: MAX_UPLOAD_COUNT });
      setError(message);
      notify.warning(message);
      return;
    }
    if (!type) return;

    setUploading(true);
    setProgress(0);
    try {
      const body = new FormData();
      body.append('file', file);
      if (recordId !== null && recordId !== undefined && recordId !== '') body.append('id', String(recordId));
      const response = await api.client.post(`${type}/attachments`, body, {
        onUploadProgress: (event) => {
          if (event.total) setProgress(Math.round((event.loaded / event.total) * 100));
        },
      });
      const envelope = (response.data ?? {}) as { code?: number; message?: string; data?: Record<string, unknown> };
      if (envelope.code && envelope.code !== 0) throw new Error(envelope.message || t('上传失败'));
      const data = envelope.data ?? {};
      const filePath = String(data.filePath ?? data.FilePath ?? '');
      if (!filePath) throw new Error(t('上传失败：未返回文件路径'));
      const attId = Number(data.attId ?? data.AttId ?? 0) || extractAttachmentId(filePath) || undefined;
      setMeta((prev) => ({ ...prev, [filePath]: { attId, contentType: String(data.contentType ?? '') } }));
      setItems([...items, { path: filePath, attId }]);
      notify.success(t('上传成功'));
    } catch (err) {
      const message = (err as Error)?.message || t('上传失败');
      setError(message);
      notify.error(message);
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (disabled || uploading) return;
    const file = event.dataTransfer.files?.[0];
    if (file) void upload(file);
  };

  const remove = (index: number) => {
    const next = [...items];
    next.splice(index, 1);
    setItems(next);
  };

  const previewItem = preview ?? null;
  const previewUrl = previewItem
    ? attachmentUrl(previewItem.path, previewItem.attId, isImagePath(previewItem.path) || kind === 'image')
    : '';
  const previewImage = previewItem
    ? isImagePath(previewItem.path) || kind === 'image' || (meta[previewItem.path]?.contentType ?? '').startsWith('image/')
    : false;

  return (
    <Box sx={{ width: '100%' }}>
      <Typography variant="caption" sx={{ display: 'block', mb: 0.5, color: 'text.secondary' }}>
        {label ?? t('附件')}
        {required ? ' *' : ''}
      </Typography>

      {description ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
          {description}
        </Typography>
      ) : null}

      {canUpload ? (
        <Box
          onDragOver={(event) => {
            event.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => !disabled && !uploading && inputRef.current?.click()}
          sx={{
            border: '1px dashed',
            borderColor: dragging ? 'primary.main' : 'divider',
            bgcolor: dragging ? 'action.hover' : 'transparent',
            borderRadius: 1,
            px: 2,
            py: 1.5,
            textAlign: 'center',
            cursor: disabled ? 'not-allowed' : 'pointer',
            transition: 'all .15s',
          }}
        >
          <CloudUploadIcon color={dragging ? 'primary' : 'disabled'} />
          <Typography variant="body2" sx={{ mt: 0.5 }}>
            {t('点击或拖拽文件到此处上传')}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {t('支持单个文件，最大 {{size}}', { size: formatFileSize(MAX_UPLOAD_SIZE) })}
          </Typography>
          <input
            ref={inputRef}
            type="file"
            hidden
            accept={kind === 'image' ? 'image/*' : undefined}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void upload(file);
            }}
          />
        </Box>
      ) : (
        <TextField
          fullWidth
          size="small"
          value={multiple ? items.map((item) => item.path).join(',') : items[0]?.path ?? ''}
          placeholder={kind === 'image' ? t('图片地址') : t('附件地址')}
          disabled={disabled}
          onChange={(event) => {
            if (multiple) onChange(splitAttachmentPaths(event.target.value));
            else onChange(event.target.value);
          }}
          helperText={description}
        />
      )}

      {uploading ? (
        <Box sx={{ mt: 1 }}>
          <LinearProgress variant={progress ? 'determinate' : 'indeterminate'} value={progress} />
          <Typography variant="caption" color="text.secondary">
            {progress ? `${t('上传中…')} ${progress}%` : t('上传中…')}
          </Typography>
        </Box>
      ) : null}

      {error ? (
        <Alert severity="warning" sx={{ mt: 1 }} onClose={() => setError('')}>
          {error}
        </Alert>
      ) : null}

      {items.length ? (
        <Stack spacing={0.75} sx={{ mt: 1 }}>
          {items.map((item, index) => {
            const image = isImagePath(item.path) || (meta[item.path]?.contentType ?? '').startsWith('image/');
            const url = attachmentUrl(item.path, item.attId, image || kind === 'image');
            return (
              <Box
                key={`${item.path}-${index}`}
                sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 0.75, border: 1, borderColor: 'divider', borderRadius: 1 }}
              >
                {image ? (
                  <Box
                    component="img"
                    src={url}
                    alt={item.path}
                    sx={{ width: 36, height: 36, objectFit: 'cover', borderRadius: 0.5, bgcolor: 'action.hover' }}
                  />
                ) : (
                  <InsertDriveFileIcon color="action" />
                )}
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" noWrap title={item.path}>
                    {item.path.split('/').pop() || item.path}
                  </Typography>
                  <Link component="button" variant="caption" onClick={() => setPreview(item)}>
                    {t('预览')}
                  </Link>
                </Box>
                <Tooltip title={t('下载附件')}>
                  <IconButton size="small" component="a" href={url} download>
                    <DownloadIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title={t('预览')}>
                  <IconButton size="small" onClick={() => setPreview(item)}>
                    <VisibilityIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                {!disabled ? (
                  <Tooltip title={t('移除附件')}>
                    <IconButton size="small" color="error" onClick={() => remove(index)}>
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                ) : null}
              </Box>
            );
          })}
        </Stack>
      ) : null}
      {/* 空附件由上传区自身表达，不再额外渲染「未绑定」胶囊（头像等单文件字段会显得像无关状态） */}

      <Dialog open={!!previewItem} onClose={() => setPreview(null)} maxWidth="md" fullWidth>
        <DialogTitle>{t('预览')}</DialogTitle>
        <DialogContent dividers>
          {previewUrl ? (
            previewImage ? (
              <Box component="img" src={previewUrl} alt={previewItem?.path} sx={{ maxWidth: '100%', display: 'block', mx: 'auto' }} />
            ) : /\.pdf$/i.test(previewItem?.path ?? '') ? (
              <Box component="iframe" src={previewUrl} title={previewItem?.path} sx={{ width: '100%', height: '70vh', border: 0 }} />
            ) : (
              <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
                <Typography>{previewItem?.path}</Typography>
                <Button variant="contained" startIcon={<DownloadIcon />} component="a" href={previewUrl} download>
                  {t('下载附件')}
                </Button>
              </Stack>
            )
          ) : (
            <Alert severity="info">{t('暂无数据')}</Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPreview(null)}>{t('关闭')}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
