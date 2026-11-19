import { NextFunction, Request, Response } from 'express';
import * as jwt from 'jsonwebtoken';
import prisma from '../../../prisma/prisma-client';

// v3.0.0: tài khoản bị khoá không được gửi dữ liệu (viết bài, bình luận, thích, theo dõi...).
// Chỉ kiểm tra các request ghi (POST/PUT/DELETE) có token; kết quả được nhớ 30 giây để không truy vấn CSDL ở mọi request.
const cache = new Map<number, { locked: boolean; at: number }>();
const TTL = 30_000;

const tokenOf = (req: Request): string | null => {
  const [kind, token] = (req.headers.authorization || '').split(' ');
  return (kind === 'Token' || kind === 'Bearer') && token ? token : null;
};

export const forgetLock = (userId: number) => cache.delete(userId);

export const blockLockedUsers = async (req: Request, res: Response, next: NextFunction) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  const token = tokenOf(req);
  if (!token) return next();
  let id: number | undefined;
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET || 'superSecret', { algorithms: ['HS256'] }) as any;
    id = payload?.user?.id;
  } catch {
    return next(); // token sai để express-jwt ở route xử lý (401)
  }
  if (!id) return next();
  try {
    let entry = cache.get(id);
    if (!entry || Date.now() - entry.at > TTL) {
      const u = await prisma.user.findUnique({ where: { id }, select: { isLocked: true } });
      entry = { locked: !!u?.isLocked, at: Date.now() };
      cache.set(id, entry);
    }
    if (entry.locked) {
      return res.status(403).json({ errors: { 'tài khoản': ['đã bị quản trị viên khoá'] } });
    }
  } catch {
    // lỗi CSDL ở bước kiểm tra phụ: không chặn request, để route xử lý bình thường
  }
  next();
};
