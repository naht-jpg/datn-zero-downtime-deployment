import prismaMock from '../prisma-mock';
import {
  createImage,
  deleteImage,
  matchesMagicBytes,
  parseImageUrl,
  resolveCoverImage,
} from '../../app/routes/image/image.service';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const GIF = Buffer.from('GIF89a......', 'latin1');
const WEBP = Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1');

describe('ImageService', () => {
  describe('matchesMagicBytes', () => {
    test('nhận đúng 4 loại ảnh', () => {
      expect(matchesMagicBytes('image/png', PNG)).toBe(true);
      expect(matchesMagicBytes('image/jpeg', JPEG)).toBe(true);
      expect(matchesMagicBytes('image/gif', GIF)).toBe(true);
      expect(matchesMagicBytes('image/webp', WEBP)).toBe(true);
    });

    test('từ chối khi nội dung không khớp loại khai báo', () => {
      expect(matchesMagicBytes('image/png', JPEG)).toBe(false);
      expect(matchesMagicBytes('image/jpeg', Buffer.from('<svg></svg>'))).toBe(false);
      expect(matchesMagicBytes('image/svg+xml', PNG)).toBe(false);
    });
  });

  test('parseImageUrl', () => {
    expect(parseImageUrl('/api/images/12')).toBe(12);
    expect(parseImageUrl('https://x.com/api/images/12')).toBeNull();
    expect(parseImageUrl('/api/images/abc')).toBeNull();
    expect(parseImageUrl(null)).toBeNull();
  });

  describe('createImage', () => {
    test('loại không hỗ trợ trả 415', async () => {
      await expect(createImage(1, 'image/svg+xml', PNG)).rejects.toHaveProperty('errorCode', 415);
    });

    test('quá 2 MB trả 413', async () => {
      const big = Buffer.alloc(2 * 1024 * 1024 + 1);
      PNG.copy(big);
      await expect(createImage(1, 'image/png', big)).rejects.toHaveProperty('errorCode', 413);
    });

    test('ảnh hợp lệ trả về url', async () => {
      // @ts-ignore
      prismaMock.image.create.mockResolvedValue({ id: 7, mime: 'image/png', size: PNG.length });
      await expect(createImage(1, 'image/png', PNG)).resolves.toEqual({
        id: 7,
        mime: 'image/png',
        size: PNG.length,
        url: '/api/images/7',
      });
    });
  });

  describe('deleteImage', () => {
    test('người khác (không phải admin) bị 403', async () => {
      // @ts-ignore
      prismaMock.image.findUnique.mockResolvedValue({ ownerId: 1 });
      // @ts-ignore
      prismaMock.user.findUnique.mockResolvedValue({ role: 'user' });
      await expect(deleteImage(5, 2)).rejects.toHaveProperty('errorCode', 403);
    });

    test('không có ảnh trả 404', async () => {
      // @ts-ignore
      prismaMock.image.findUnique.mockResolvedValue(null);
      await expect(deleteImage(5, 2)).rejects.toHaveProperty('errorCode', 404);
    });
  });

  describe('resolveCoverImage', () => {
    test('undefined giữ nguyên, null gỡ ảnh', async () => {
      await expect(resolveCoverImage(undefined, 1)).resolves.toBeUndefined();
      await expect(resolveCoverImage(null, 1)).resolves.toBeNull();
    });

    test('ảnh của người khác bị từ chối', async () => {
      // @ts-ignore
      prismaMock.image.findUnique.mockResolvedValue({ ownerId: 9 });
      await expect(resolveCoverImage('/api/images/3', 1)).rejects.toHaveProperty('errorCode', 422);
    });

    test('ảnh của chính tác giả được nhận', async () => {
      // @ts-ignore
      prismaMock.image.findUnique.mockResolvedValue({ ownerId: 1 });
      await expect(resolveCoverImage('/api/images/3', 1)).resolves.toBe(3);
    });
  });
});
