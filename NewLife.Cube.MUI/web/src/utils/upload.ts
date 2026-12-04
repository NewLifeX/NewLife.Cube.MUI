/**
 * 附件上传规则与地址解析
 *
 * 后端契约：
 * - 上传 `POST {type}/attachments`（实体控制器基类），返回 `{ attId, filePath, contentType }`；
 * - 预览 `/Cube/Image/{attId}`、下载 `/Cube/File/{attId}`（按附件编号）；
 * - 实体字段只保存 `filePath`，历史数据可能直接是静态地址。
 */

/** 默认单文件大小上限（20MB）。后端 `CubeSetting.UploadMaxSize` 可配置，前端先做一层友好提示 */
export const MAX_UPLOAD_SIZE = 20 * 1024 * 1024;

/** 默认一次最多上传数量 */
export const MAX_UPLOAD_COUNT = 5;

/** 图片扩展名白名单 */
export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.svg', '.ico'];

/** 常见文档扩展名（用于 file 字段提示） */
export const FILE_EXTENSIONS = [
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.csv', '.json', '.xml',
  '.zip', '.rar', '.7z', '.gz', '.tar', '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp',
];

/**
 * 字节数转可读大小
 *
 * @param bytes 字节数
 * @returns 如 `1.5 MB`
 */
export function formatFileSize(bytes?: number | null): string {
  const size = Number(bytes ?? 0);
  if (!Number.isFinite(size) || size <= 0) return '0 B';
  if (size < 1024) return `${Math.round(size)} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`;
  return `${(size / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** 取小写扩展名（含点） */
export function fileExtension(name?: string | null): string {
  if (!name) return '';
  const index = name.lastIndexOf('.');
  return index < 0 ? '' : name.slice(index).toLowerCase();
}

/**
 * 判断路径是否为图片
 *
 * @param path 文件路径或附件地址
 * @returns 图片返回 true
 */
export function isImagePath(path?: string | null): boolean {
  if (!path) return false;
  const clean = path.split(/[?#]/)[0];
  return IMAGE_EXTENSIONS.includes(fileExtension(clean));
}

/**
 * 校验待上传文件
 *
 * @param file 文件
 * @param options 可选限制
 * @returns 错误文案；通过返回 null
 */
export function validateUploadFile(
  file: File | null | undefined,
  options: { maxSize?: number; accept?: string[]; kind?: 'image' | 'file' } = {},
): string | null {
  if (!file) return '请选择文件';
  const maxSize = options.maxSize ?? MAX_UPLOAD_SIZE;
  if (file.size > maxSize) return `文件大小超过限制（最大 ${formatFileSize(maxSize)}）`;

  const ext = fileExtension(file.name);
  const accept = options.accept?.length ? options.accept : options.kind === 'image' ? IMAGE_EXTENSIONS : undefined;
  if (accept && accept.length && !accept.some((item) => item.toLowerCase() === ext)) {
    return options.kind === 'image' ? '仅支持上传图片文件' : `不支持的文件类型 ${ext || '（无扩展名）'}`;
  }
  return null;
}

/**
 * 构造附件预览地址
 *
 * @param value 字段值（附件地址或附件编号）
 * @param attId 本次上传返回的附件编号（优先）
 * @param image 是否图片
 * @returns 可访问地址；空值返回空串
 */
export function attachmentUrl(value?: string | number | null, attId?: number | null, image = false): string {
  if (attId) return `${image ? '/Cube/Image' : '/Cube/File'}/${attId}`;
  if (value == null || value === '') return '';
  const text = String(value);
  if (/^(https?:)?\/\//i.test(text) || text.startsWith('/')) return text;
  return `/${text.replace(/^\.?\//, '')}`;
}

/** 从字段值中提取附件编号（支持 `/Cube/File/123` 形式） */
export function extractAttachmentId(value?: string | number | null): number | null {
  if (value == null) return null;
  const match = /\/Cube\/(?:Image|File)\/(\d+)/i.exec(String(value));
  return match ? Number(match[1]) : null;
}

/** 把多值字段串拆成路径列表 */
export function splitAttachmentPaths(value: unknown): string[] {
  if (value == null || value === '') return [];
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}
