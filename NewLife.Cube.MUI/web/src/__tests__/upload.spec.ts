// 附件上传规则单测：大小/类型校验、地址解析与多值拆包
import { describe, expect, it } from 'vitest';
import {
  attachmentUrl,
  extractAttachmentId,
  fileExtension,
  formatFileSize,
  isImagePath,
  MAX_UPLOAD_SIZE,
  splitAttachmentPaths,
  validateUploadFile,
} from '@/utils/upload';

function makeFile(name: string, size: number, type = ''): File {
  return new File([new Uint8Array(size)], name, { type });
}

describe('附件上传规则', () => {
  it('格式化文件大小', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(2 * 1024 * 1024)).toBe('2.0 MB');
  });

  it('提取扩展名并识别图片', () => {
    expect(fileExtension('a/b/C.PNG')).toBe('.png');
    expect(fileExtension('noext')).toBe('');
    expect(isImagePath('/Cube/Image/12.png')).toBe(true);
    expect(isImagePath('/upload/doc.pdf')).toBe(false);
  });

  it('超过默认大小限制时拒绝', () => {
    const file = makeFile('big.pdf', MAX_UPLOAD_SIZE + 1);
    expect(validateUploadFile(file)).toBe(`文件大小超过限制（最大 ${formatFileSize(MAX_UPLOAD_SIZE)}）`);
  });

  it('图片字段只接受图片扩展名', () => {
    expect(validateUploadFile(makeFile('a.txt', 10), { kind: 'image' })).toBe('仅支持上传图片文件');
    expect(validateUploadFile(makeFile('a.JPG', 10), { kind: 'image' })).toBeNull();
  });

  it('显式扩展名白名单拒绝未知类型', () => {
    expect(validateUploadFile(makeFile('plain', 10), { accept: ['.pdf', '.png'] })).toBe('不支持的文件类型 （无扩展名）');
    expect(validateUploadFile(makeFile('a.exe', 10), { accept: ['.pdf'] })).toBe('不支持的文件类型 .exe');
  });

  it('构造预览地址优先使用附件编号', () => {
    expect(attachmentUrl('upload/a.png', 12, true)).toBe('/Cube/Image/12');
    expect(attachmentUrl('upload/a.pdf', 12, false)).toBe('/Cube/File/12');
    expect(attachmentUrl('/upload/a.png')).toBe('/upload/a.png');
    expect(attachmentUrl('upload/a.png')).toBe('/upload/a.png');
    expect(attachmentUrl('https://cdn/a.png')).toBe('https://cdn/a.png');
  });

  it('解析附件编号与多值字段', () => {
    expect(extractAttachmentId('/Cube/File/99')).toBe(99);
    expect(extractAttachmentId('upload/a.pdf')).toBeNull();
    expect(splitAttachmentPaths('a.pdf,b.png')).toEqual(['a.pdf', 'b.png']);
    expect(splitAttachmentPaths(['a', 'b'])).toEqual(['a', 'b']);
    expect(splitAttachmentPaths('')).toEqual([]);
  });
});
