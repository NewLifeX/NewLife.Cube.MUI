import { describe, expect, it, vi } from 'vitest';
import { downloadPersonalData, PERSONAL_DATA_FILENAME, PERSONAL_DATA_URL } from '@/utils/personalData';

describe('个人数据导出', () => {
  it('携带 blob 响应类型请求本人数据并保存为 json', async () => {
    const blob = new Blob(['{"name":"admin"}'], { type: 'application/json' });
    const get = vi.fn(async () => ({ data: blob }));
    const save = vi.fn();
    await downloadPersonalData(get, save);
    expect(get).toHaveBeenCalledWith(PERSONAL_DATA_URL, { responseType: 'blob' });
    expect(save).toHaveBeenCalledWith(blob, PERSONAL_DATA_FILENAME);
  });

  it('空响应或错误响应不触发下载', async () => {
    const save = vi.fn();
    await expect(
      downloadPersonalData(async () => ({ data: new Blob([]) }), save),
    ).rejects.toThrow('empty export');
    await expect(downloadPersonalData(async () => ({ data: { code: 403 } }), save)).rejects.toThrow('empty export');
    expect(save).not.toHaveBeenCalled();
  });
});
