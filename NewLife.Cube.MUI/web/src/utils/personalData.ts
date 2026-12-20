/**
 * 个人数据导出（K-04 / SPA-64）。
 *
 * 后端 /Admin/User/ExportData 只允许当前登录用户导出本人数据；请求通过 blob
 * 携带 Bearer 令牌下载，不把令牌放进地址栏。
 */
import { downloadBlob } from '@/utils/download';

/** 本人数据导出接口 */
export const PERSONAL_DATA_URL = '/Admin/User/ExportData';

/** 默认下载文件名 */
export const PERSONAL_DATA_FILENAME = 'personal-data.json';

/** 拉取二进制响应的最小接口 */
export interface BlobResponseLike {
  data: unknown;
}

/**
 * 下载本人数据文件。
 *
 * @param get 请求函数（由页面传入已带令牌的 api.client.get）
 * @param save 保存函数，默认触发浏览器下载
 * @param filename 下载文件名
 */
export async function downloadPersonalData(
  get: (url: string, config: { responseType: 'blob' }) => Promise<BlobResponseLike>,
  save: (blob: Blob, filename: string) => void = downloadBlob,
  filename = PERSONAL_DATA_FILENAME,
): Promise<void> {
  const response = await get(PERSONAL_DATA_URL, { responseType: 'blob' });
  const blob = response?.data;
  if (!(blob instanceof Blob) || blob.size === 0) throw new Error('empty export');
  save(blob, filename);
}
