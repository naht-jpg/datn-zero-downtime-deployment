import express, { NextFunction, Request, Response, Router } from 'express';
import auth from '../auth/auth';
import HttpException from '../../models/http-exception.model';
import { createImage, deleteImage, getImage, IMAGE_TYPES } from './image.service';

// v3.1.0: /api/images. Gắn TRƯỚC router bài viết trong routes.ts.
const router = Router();

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

// Đọc nội dung ảnh thô, chỉ gắn cho route tải ảnh lên (không ảnh hưởng các API JSON khác)
const rawParser = express.raw({ type: IMAGE_TYPES, limit: '2mb' });
const rawImage = (req: Request, res: Response, next: NextFunction) =>
  rawParser(req, res, (err?: any) => {
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      return next(new HttpException(413, { errors: { image: ['ảnh quá lớn, tối đa 2 MB'] } }));
    }
    next(err);
  });

const mimeOf = (req: Request) => String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();

/** POST /api/images  body: nội dung ảnh thô, Content-Type: image/jpeg|png|webp|gif */
router.post('/images', auth.required, rawImage, wrap(async (req, res) => {
  const mime = mimeOf(req);
  if (!IMAGE_TYPES.includes(mime) || !Buffer.isBuffer(req.body)) {
    throw new HttpException(415, { errors: { image: ['chỉ nhận ảnh JPEG, PNG, WebP hoặc GIF'] } });
  }
  const image = await createImage(req.auth?.user?.id as number, mime, req.body);
  res.status(201).json({ image });
}));

/** GET /api/images/:id  (công khai, ảnh không bao giờ thay đổi nên cho trình duyệt nhớ lâu) */
router.get('/images/:id', wrap(async (req, res) => {
  const image = await getImage(Number(req.params.id));
  if (!image) {
    res.status(404).json({ errors: { image: ['không tìm thấy'] } });
    return;
  }
  const etag = `"img-${image.id}-${image.size}"`;
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('ETag', etag);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.headers['if-none-match'] === etag) {
    res.status(304).end();
    return;
  }
  const data = Buffer.from(image.data);
  res.setHeader('Content-Type', image.mime);
  res.setHeader('Content-Length', String(data.length));
  res.status(200).end(data);
}));

/** DELETE /api/images/:id  (chủ ảnh hoặc quản trị viên) */
router.delete('/images/:id', auth.required, wrap(async (req, res) => {
  await deleteImage(Number(req.params.id), req.auth?.user?.id as number);
  res.sendStatus(204);
}));

export default router;
