import { NextFunction, Request, Response, Router } from 'express';
import auth from '../auth/auth';
import { requireAdmin } from '../social/social.service';
import { deleteArticle, deleteComment, getOverview, listArticles, listComments, listUsers, updateUser } from './admin.service';

// v3.0.0: khu vực quản trị /api/admin/*. Mọi route đều qua auth.required (phải đăng nhập)
// và adminOnly (vai trò admin, kiểm tra trong cơ sở dữ liệu ở mỗi request). Người dùng thường nhận 403.
const router = Router();

const adminOnly = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    await requireAdmin(req.auth?.user?.id as number);
    next();
  } catch (e) {
    next(e);
  }
};

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

const page = (req: Request) => ({
  q: String(req.query.q || '').trim(),
  offset: Number(req.query.offset) || 0,
  limit: Number(req.query.limit) || 20,
});

router.use('/admin', auth.required, adminOnly);

/** GET /api/admin/overview */
router.get('/admin/overview', wrap(async (_req, res) => {
  res.json({ overview: await getOverview() });
}));

/** GET /api/admin/users?q&role=admin|user|locked&offset&limit */
router.get('/admin/users', wrap(async (req, res) => {
  const { q, offset, limit } = page(req);
  res.json(await listUsers(q, String(req.query.role || ''), offset, limit));
}));

/** PUT /api/admin/users/:id  body: { user: { role?: 'admin'|'user', isLocked?: boolean } } */
router.put('/admin/users/:id', wrap(async (req, res) => {
  res.json({ user: await updateUser(Number(req.params.id), req.body?.user, req.auth?.user?.id as number) });
}));

/** GET /api/admin/articles?q&offset&limit */
router.get('/admin/articles', wrap(async (req, res) => {
  const { q, offset, limit } = page(req);
  res.json(await listArticles(q, offset, limit));
}));

/** DELETE /api/admin/articles/:slug */
router.delete('/admin/articles/:slug', wrap(async (req, res) => {
  await deleteArticle(req.params.slug);
  res.sendStatus(204);
}));

/** GET /api/admin/comments?q&offset&limit */
router.get('/admin/comments', wrap(async (req, res) => {
  const { q, offset, limit } = page(req);
  res.json(await listComments(q, offset, limit));
}));

/** DELETE /api/admin/comments/:id */
router.delete('/admin/comments/:id', wrap(async (req, res) => {
  await deleteComment(Number(req.params.id));
  res.sendStatus(204);
}));

export default router;
