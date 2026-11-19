// v3.1.0: ảnh người dùng tải lên (ảnh đại diện, ảnh trong bài, ảnh bìa).
//
// Vì sao lưu ảnh trong CSDL (bảng Image, cột BYTEA) thay vì thư mục trên đĩa:
// blue và green là hai container khác nhau. Ảnh ghi vào đĩa của một container sẽ không có ở container kia,
// và mất khi chuyển phiên bản (container cũ bị xoá). Lưu trong PostgreSQL dùng chung thì mọi phiên bản,
// kể cả khi Canary chia tải hay khi rollback, đều đọc được cùng một ảnh.
import prisma from '../../../prisma/prisma-client';
import HttpException from '../../models/http-exception.model';

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024;

/** Kiểm tra vài byte đầu của file có đúng là loại ảnh đã khai báo không. */
export const matchesMagicBytes = (mime: string, data: Buffer): boolean => {
  const starts = (...bytes: number[]) => bytes.every((b, i) => data[i] === b);
  const ascii = (offset: number, text: string) => data.subarray(offset, offset + text.length).toString('latin1') === text;
  switch (mime) {
    case 'image/jpeg':
      return data.length > 3 && starts(0xff, 0xd8, 0xff);
    case 'image/png':
      return data.length > 8 && starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'image/gif':
      return data.length > 6 && (ascii(0, 'GIF87a') || ascii(0, 'GIF89a'));
    case 'image/webp':
      return data.length > 12 && ascii(0, 'RIFF') && ascii(8, 'WEBP');
    default:
      return false;
  }
};

export const imageUrl = (id: number) => `/api/images/${id}`;

/** "/api/images/12" → 12; chuỗi khác → null. */
export const parseImageUrl = (value: unknown): number | null => {
  const m = /^\/api\/images\/(\d+)$/.exec(String(value ?? '').trim());
  return m ? Number(m[1]) : null;
};

export const createImage = async (ownerId: number, mime: string, data: Buffer) => {
  if (!IMAGE_TYPES.includes(mime)) {
    throw new HttpException(415, { errors: { image: ['chỉ nhận ảnh JPEG, PNG, WebP hoặc GIF'] } });
  }
  if (!data.length) {
    throw new HttpException(422, { errors: { image: ['nội dung ảnh trống'] } });
  }
  if (data.length > IMAGE_MAX_BYTES) {
    throw new HttpException(413, { errors: { image: ['ảnh quá lớn, tối đa 2 MB'] } });
  }
  if (!matchesMagicBytes(mime, data)) {
    throw new HttpException(415, { errors: { image: ['nội dung file không khớp với loại ảnh đã khai báo'] } });
  }
  const image = await prisma.image.create({
    data: { mime, size: data.length, data, ownerId },
    select: { id: true, mime: true, size: true },
  });
  return { ...image, url: imageUrl(image.id) };
};

export const getImage = async (id: number) => {
  if (!Number.isInteger(id) || id <= 0) return null;
  return prisma.image.findUnique({ where: { id }, select: { id: true, mime: true, size: true, data: true } });
};

/** Chủ ảnh hoặc quản trị viên mới được xoá. Ảnh đang làm ảnh bìa sẽ tự gỡ khỏi bài (ON DELETE SET NULL). */
export const deleteImage = async (id: number, userId: number) => {
  const image = Number.isInteger(id) && id > 0
    ? await prisma.image.findUnique({ where: { id }, select: { ownerId: true } })
    : null;
  if (!image) throw new HttpException(404, { errors: { image: ['không tìm thấy'] } });
  if (image.ownerId !== userId) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user?.role !== 'admin') {
      throw new HttpException(403, { errors: { image: ['chỉ chủ ảnh hoặc quản trị viên mới được xoá'] } });
    }
  }
  await prisma.image.deleteMany({ where: { id } });
};

/**
 * Kiểm tra ảnh bìa gửi lên khi tạo/sửa bài: chỉ nhận ảnh do chính tác giả tải lên.
 * Trả về undefined (không đổi), null (gỡ ảnh bìa) hoặc id ảnh.
 */
export const resolveCoverImage = async (value: unknown, authorId: number): Promise<number | null | undefined> => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const id = parseImageUrl(value);
  const image = id ? await prisma.image.findUnique({ where: { id }, select: { ownerId: true } }) : null;
  if (!id || !image) {
    throw new HttpException(422, { errors: { coverImage: ['ảnh bìa không tồn tại'] } });
  }
  if (image.ownerId !== authorId) {
    throw new HttpException(422, { errors: { coverImage: ['chỉ được dùng ảnh do chính bạn tải lên'] } });
  }
  return id;
};
