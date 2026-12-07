import prisma from '../../../prisma/prisma-client';
import HttpException from '../../models/http-exception.model';
import { forgetLock } from './locked.middleware';

// Tìm kiếm không phân biệt hoa thường. PostgreSQL cần mode: 'insensitive' (ILIKE);
// SQL Server không hỗ trợ tuỳ chọn này nhưng collation mặc định (…_CI_AS) đã không phân biệt hoa thường.
const ci: any = (process.env.DATABASE_URL || '').startsWith('sqlserver') ? {} : { mode: 'insensitive' };

// v3.0.0: các chức năng chỉ dành cho quản trị viên (role = 'admin').
// Mọi hàm ở đây đều được gọi sau middleware adminOnly trong admin.controller.ts.

const DAY = 24 * 3600 * 1000;

export const getOverview = async () => {
  const now = Date.now();
  const since7d = new Date(now - 7 * DAY);
  const since24h = new Date(now - DAY);
  const since14d = new Date(now - 14 * DAY);
  const [users, admins, locked, newUsers7d, articles, comments, openReports, views24h, bookmarks, notifications, imageStats] =
    await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: 'admin' } }),
      prisma.user.count({ where: { isLocked: true } }),
      prisma.user.count({ where: { createdAt: { gte: since7d } } }),
      prisma.article.count(),
      prisma.comment.count(),
      prisma.report.count({ where: { status: 'open' } }),
      prisma.articleView.count({ where: { createdAt: { gte: since24h } } }),
      prisma.bookmark.count(),
      prisma.notification.count(),
      // v3.1.0: số ảnh đã tải lên và tổng dung lượng
      prisma.image.aggregate({ _count: { _all: true }, _sum: { size: true } }),
    ]);
  const images = imageStats._count._all;
  const imagesBytes = imageStats._sum.size ?? 0;
  // số bài viết và bình luận theo ngày trong 14 ngày gần nhất
  const [recentArticles, recentComments] = await Promise.all([
    prisma.article.findMany({ where: { createdAt: { gte: since14d } }, select: { createdAt: true } }),
    prisma.comment.findMany({ where: { createdAt: { gte: since14d } }, select: { createdAt: true } }),
  ]);
  const days: { date: string; articles: number; comments: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now - i * DAY);
    days.push({ date: d.toISOString().slice(0, 10), articles: 0, comments: 0 });
  }
  const bump = (list: { createdAt: Date }[], key: 'articles' | 'comments') =>
    list.forEach(x => {
      const row = days.find(d => d.date === x.createdAt.toISOString().slice(0, 10));
      if (row) row[key]++;
    });
  bump(recentArticles, 'articles');
  bump(recentComments, 'comments');
  return { users, admins, locked, newUsers7d, articles, comments, openReports, views24h, bookmarks, notifications, images, imagesBytes, days };
};

export const listUsers = async (q: string, role: string, offset: number, limit: number) => {
  const where: any = {};
  if (q) where.OR = [{ username: { contains: q, ...ci } }, { email: { contains: q, ...ci } }];
  if (role === 'admin' || role === 'user') where.role = role;
  if (role === 'locked') where.isLocked = true;
  const [rows, count] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { id: 'desc' },
      skip: offset,
      take: Math.min(limit, 100),
      select: {
        id: true,
        username: true,
        email: true,
        image: true,
        role: true,
        isLocked: true,
        createdAt: true,
        _count: { select: { articles: true, comments: true, followedBy: true } },
      },
    }),
    prisma.user.count({ where }),
  ]);
  return {
    users: rows.map((u: any) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      image: u.image,
      role: u.role,
      isLocked: u.isLocked,
      createdAt: u.createdAt,
      articlesCount: u._count.articles,
      commentsCount: u._count.comments,
      followersCount: u._count.followedBy,
    })),
    usersCount: count,
  };
};

/** Đổi vai trò và/hoặc khoá tài khoản. Không cho tự hạ quyền/tự khoá mình, không để hệ thống hết quản trị viên. */
export const updateUser = async (targetId: number, input: any, adminId: number) => {
  const target = await prisma.user.findUnique({ where: { id: targetId }, select: { id: true, role: true } });
  if (!target) throw new HttpException(404, { errors: { user: ['not found'] } });
  const data: any = {};
  if (input?.role !== undefined) {
    if (!['admin', 'user'].includes(input.role)) {
      throw new HttpException(422, { errors: { role: ['phải là admin hoặc user'] } });
    }
    if (targetId === adminId && input.role !== 'admin') {
      throw new HttpException(422, { errors: { role: ['không thể tự hạ quyền của chính mình'] } });
    }
    if (target.role === 'admin' && input.role === 'user') {
      const admins = await prisma.user.count({ where: { role: 'admin' } });
      if (admins <= 1) throw new HttpException(422, { errors: { role: ['phải còn ít nhất một quản trị viên'] } });
    }
    data.role = input.role;
  }
  if (input?.isLocked !== undefined) {
    if (targetId === adminId) throw new HttpException(422, { errors: { isLocked: ['không thể tự khoá tài khoản của mình'] } });
    data.isLocked = !!input.isLocked;
  }
  const u = await prisma.user.update({
    where: { id: targetId },
    data,
    select: { id: true, username: true, role: true, isLocked: true },
  });
  forgetLock(targetId);
  return u;
};

export const listArticles = async (q: string, offset: number, limit: number) => {
  const where: any = q
    ? { OR: [{ title: { contains: q, ...ci } }, { author: { username: { contains: q, ...ci } } }] }
    : {};
  const [rows, count] = await Promise.all([
    prisma.article.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: Math.min(limit, 100),
      select: {
        slug: true,
        title: true,
        createdAt: true,
        author: { select: { username: true } },
        _count: { select: { comments: true, favoritedBy: true, views: true, reports: true } },
      },
    }),
    prisma.article.count({ where }),
  ]);
  return {
    articles: rows.map((a: any) => ({
      slug: a.slug,
      title: a.title,
      createdAt: a.createdAt,
      author: a.author.username,
      commentsCount: a._count.comments,
      favoritesCount: a._count.favoritedBy,
      viewsCount: a._count.views,
      reportsCount: a._count.reports,
    })),
    articlesCount: count,
  };
};

export const deleteArticle = async (slug: string) => {
  const r = await prisma.article.deleteMany({ where: { slug } });
  if (!r.count) throw new HttpException(404, { errors: { article: ['not found'] } });
};

export const listComments = async (q: string, offset: number, limit: number) => {
  const where: any = q
    ? { OR: [{ body: { contains: q, ...ci } }, { author: { username: { contains: q, ...ci } } }] }
    : {};
  const [rows, count] = await Promise.all([
    prisma.comment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: Math.min(limit, 100),
      select: {
        id: true,
        body: true,
        createdAt: true,
        author: { select: { username: true } },
        article: { select: { slug: true, title: true } },
        _count: { select: { reports: true } },
      },
    }),
    prisma.comment.count({ where }),
  ]);
  return {
    comments: rows.map((c: any) => ({
      id: c.id,
      body: c.body,
      createdAt: c.createdAt,
      author: c.author.username,
      article: c.article,
      reportsCount: c._count.reports,
    })),
    commentsCount: count,
  };
};

export const deleteComment = async (id: number) => {
  const r = await prisma.comment.deleteMany({ where: { id } });
  if (!r.count) throw new HttpException(404, { errors: { comment: ['not found'] } });
};
