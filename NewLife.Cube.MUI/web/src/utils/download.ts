/**
 * 浏览器文件下载（导出/备份导出）
 */

/** 由 MIME 推断扩展名 */
export function blobExt(type?: string): string {
  const mime = (type || '').toLowerCase();
  if (mime.includes('csv')) return '.csv';
  if (mime.includes('json')) return '.json';
  if (mime.includes('xml')) return '.xml';
  if (mime.includes('zip')) return '.zip';
  if (mime.includes('gzip') || mime.includes('gz')) return '.gz';
  if (mime.includes('spreadsheet') || mime.includes('excel')) return '.xlsx';
  return '';
}

/**
 * 触发浏览器下载
 *
 * @param blob 文件内容
 * @param filename 文件名
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // 立即撤销会让部分浏览器下载中断，延迟释放
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** 文件名时间戳 yyyyMMddHHmmss */
export function dateStamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}
