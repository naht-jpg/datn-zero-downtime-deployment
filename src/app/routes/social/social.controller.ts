import { NextFunction, Request, Response, Router } from 'express';
import auth from '../auth/auth';
import {
  addBookmark,
  createReport,
  getBookmarks,
  getFollowList,
  getNotifications,
  getProfileStats,
  getSiteStats,
  getTrending,
  getUnreadCount,
  listReports,
  markRead,
  removeBookmark,
  resolveReport,
} from './social.service';

// v3.0.0. Router này được gắn TRƯỚC router bài viết để /articles/trending không bị /articles/:slug bắt mất.
const router = Router();

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

const uid = (req: Request) => req.auth?.user?.id as number;

/** GET /api/notifications?offset&limit */
router.get('/notifications', auth.required, wrap(async (req, res) => {
  res.json(await getNotifications(uid(req), Number(req.query.offset) || 0, Number(req.query.limit) || 20));
}));

/** GET /api/notifications/unread-count */
router.get('/notifications/unread-count', auth.required, wrap(async (req, res) => {
  res.json({ unreadCount: await getUnreadCount(uid(req)) });
}));

/** POST /api/notifications/read  (đánh dấu tất cả đã đọc) */
router.post('/notifications/read', auth.required, wrap(async (req, res) => {
  res.json({ updated: await markRead(uid(req)) });
}));

/** POST /api/notifications/:id/read */
router.post('/notifications/:id/read', auth.required, wrap(async (req, res) => {
  res.json({ updated: await markRead(uid(req), Number(req.params.id)) });
}));

/** GET /api/articles/trending?period=24h|7d|30d&limit=10 */
router.get('/articles/trending', auth.optional, wrap(async (req, res) => {
  res.json(await getTrending(String(req.query.period || '24h'), Number(req.query.limit) || 10, req.auth?.user?.id));
}));

/** GET /api/bookmarks */
router.get('/bookmarks', auth.required, wrap(async (req, res) => {
  res.json(await getBookmarks(uid(req), Number(req.query.offset) || 0, Number(req.query.limit) || 50));
}));

/** POST /api/articles/:slug/bookmark */
router.post('/articles/:slug/bookmark', auth.required, wrap(async (req, res) => {
  res.json(await addBookmark(req.params.slug, uid(req)));
}));

/** DELETE /api/articles/:slug/bookmark */
router.delete('/articles/:slug/bookmark', auth.required, wrap(async (req, res) => {
  res.json(await removeBookmark(req.params.slug, uid(req)));
}));

/** POST /api/reports  body: { report: { reason, detail?, articleSlug? | commentId? } } */
router.post('/reports', auth.required, wrap(async (req, res) => {
  res.status(201).json({ report: await createReport(req.body?.report, uid(req)) });
}));

/** GET /api/reports?status=open|resolved|dismissed|all  (quản trị viên) */
router.get('/reports', auth.required, wrap(async (req, res) => {
  res.json(await listReports(uid(req), String(req.query.status || 'open'), Number(req.query.offset) || 0, Number(req.query.limit) || 50));
}));

/** PUT /api/reports/:id  body: { report: { status: resolved|dismissed, removeContent?: boolean } }  (quản trị viên) */
router.put('/reports/:id', auth.required, wrap(async (req, res) => {
  res.json({ report: await resolveReport(Number(req.params.id), req.body?.report, uid(req)) });
}));

/** v3.1.0: GET /api/profiles/:username/stats */
router.get('/profiles/:username/stats', auth.optional, wrap(async (req, res) => {
  res.json({ stats: await getProfileStats(req.params.username) });
}));

/** v3.1.0: GET /api/profiles/:username/followers?offset&limit */
router.get('/profiles/:username/followers', auth.optional, wrap(async (req, res) => {
  res.json(await getFollowList(req.params.username, 'followers', Number(req.query.offset) || 0, Number(req.query.limit) || 20, req.auth?.user?.id));
}));

/** v3.1.0: GET /api/profiles/:username/following?offset&limit */
router.get('/profiles/:username/following', auth.optional, wrap(async (req, res) => {
  res.json(await getFollowList(req.params.username, 'following', Number(req.query.offset) || 0, Number(req.query.limit) || 20, req.auth?.user?.id));
}));

/** GET /api/stats */
router.get('/stats', wrap(async (_req, res) => {
  res.json({ stats: await getSiteStats() });
}));

export default router;
