import prisma from '../../../prisma/prisma-client';
import HttpException from '../../models/http-exception.model';
import articleMapper from '../article/article.mapper';

// v3.0.0: thông báo, lượt xem, xu hướng, đọc sau, báo cáo vi phạm

const articleInclude = {
  tagList: { select: { name: true } },
  author: { select: { username: true, bio: true, image: true, followedBy: true } },
  favoritedBy: true,
  _count: { select: { favoritedBy: true } },
};

const findArticleId = async (slug: string) => {
  const article = await prisma.article.findUnique({ where: { slug }, select: { id: true, authorId: true } });
  if (!article) {
    throw new HttpException(404, { errors: { article: ['not found'] } });
  }
  return article;
};

// ---------- Thông báo ----------

/**
 * Tạo thông báo. Lỗi ở đây không được làm hỏng thao tác chính (bình luận, thích, theo dõi),
 * nên chỉ ghi log rồi bỏ qua.
 */
export const notify = async (type: string, recipientId: number, actorId: number, articleId?: number) => {
  if (!recipientId || !actorId || recipientId === actorId) return;
  try {
    await prisma.notification.create({
      data: { type, recipientId, actorId, ...(articleId ? { articleId } : {}) },
    });
  } catch (e) {
    console.warn(`[notify] không tạo được thông báo ${type}: ${(e as Error).message}`);
  }
};

export const getNotifications = async (userId: number, offset = 0, limit = 20) => {
  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { recipientId: userId },
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: Math.min(limit, 100),
      include: {
        actor: { select: { username: true, image: true } },
        article: { select: { slug: true, title: true } },
      },
    }),
    prisma.notification.count({ where: { recipientId: userId, readAt: null } }),
  ]);
  return {
    notifications: items.map((n: any) => ({
      id: n.id,
      type: n.type,
      createdAt: n.createdAt,
      read: !!n.readAt,
      actor: n.actor,
      article: n.article,
    })),
    unreadCount,
  };
};

export const getUnreadCount = async (userId: number) =>
  prisma.notification.count({ where: { recipientId: userId, readAt: null } });

export const markRead = async (userId: number, id?: number) => {
  const result = await prisma.notification.updateMany({
    where: { recipientId: userId, readAt: null, ...(id ? { id } : {}) },
    data: { readAt: new Date() },
  });
  return result.count;
};

// ---------- Lượt xem và xu hướng ----------

/** Ghi một lượt xem và trả về tổng lượt xem của bài. */
export const recordView = async (slug: string, userId?: number) => {
  const article = await prisma.article.findUnique({ where: { slug }, select: { id: true } });
  if (!article) return 0;
  await prisma.articleView.create({ data: { articleId: article.id, ...(userId ? { userId } : {}) } });
  return prisma.articleView.count({ where: { articleId: article.id } });
};

export const getTrending = async (period: string, limit: number, userId?: number) => {
  const hours = period === '7d' ? 24 * 7 : period === '30d' ? 24 * 30 : 24;
  const since = new Date(Date.now() - hours * 3600 * 1000);
  const groups = await prisma.articleView.groupBy({
    by: ['articleId'],
    where: { createdAt: { gte: since } },
    _count: { articleId: true },
    orderBy: { _count: { articleId: 'desc' } },
    take: Math.min(limit || 10, 50),
  });
  const ids = groups.map((g: any) => g.articleId);
  const articles = await prisma.article.findMany({ where: { id: { in: ids } }, include: articleInclude });
  const byId = new Map(articles.map((a: any) => [a.id, a]));
  return {
    period: hours === 24 ? '24h' : `${hours / 24}d`,
    articles: groups
      .filter((g: any) => byId.has(g.articleId))
      .map((g: any) => ({ ...articleMapper(byId.get(g.articleId), userId), viewsCount: g._count.articleId })),
  };
};

// ---------- Đọc sau ----------

export const getBookmarks = async (userId: number, offset = 0, limit = 50) => {
  const rows = await prisma.bookmark.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    skip: offset,
    take: Math.min(limit, 100),
    include: { article: { include: articleInclude } },
  });
  return {
    bookmarks: rows.map((b: any) => ({ savedAt: b.createdAt, article: articleMapper(b.article, userId) })),
    bookmarksCount: await prisma.bookmark.count({ where: { userId } }),
  };
};

export const addBookmark = async (slug: string, userId: number) => {
  const { id: articleId } = await findArticleId(slug);
  await prisma.bookmark.upsert({
    where: { userId_articleId: { userId, articleId } },
    create: { userId, articleId },
    update: {},
  });
  return { slug, bookmarked: true };
};

export const removeBookmark = async (slug: string, userId: number) => {
  const { id: articleId } = await findArticleId(slug);
  await prisma.bookmark.deleteMany({ where: { userId, articleId } });
  return { slug, bookmarked: false };
};

export const isBookmarked = async (slug: string, userId?: number) => {
  if (!userId) return false;
  const article = await prisma.article.findUnique({ where: { slug }, select: { id: true } });
  if (!article) return false;
  const row = await prisma.bookmark.findUnique({ where: { userId_articleId: { userId, articleId: article.id } } });
  return !!row;
};

// ---------- Báo cáo vi phạm ----------

const REASONS = ['spam', 'xuc_pham', 'sai_su_that', 'ban_quyen', 'khac'];

export const requireAdmin = async (userId: number) => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (user?.role !== 'admin') {
    throw new HttpException(403, { errors: { quyen: ['chỉ quản trị viên mới thực hiện được'] } });
  }
};

export const createReport = async (input: any, userId: number) => {
  const reason = String(input?.reason || '');
  if (!REASONS.includes(reason)) {
    throw new HttpException(422, { errors: { reason: [`phải là một trong: ${REASONS.join(', ')}`] } });
  }
  let articleId: number | undefined;
  let commentId: number | undefined;
  if (input.commentId) {
    const c = await prisma.comment.findUnique({ where: { id: Number(input.commentId) }, select: { id: true, articleId: true } });
    if (!c) throw new HttpException(404, { errors: { comment: ['not found'] } });
    commentId = c.id;
    articleId = c.articleId;
  } else if (input.articleSlug) {
    articleId = (await findArticleId(String(input.articleSlug))).id;
  } else {
    throw new HttpException(422, { errors: { target: ['cần articleSlug hoặc commentId'] } });
  }
  const report = await prisma.report.create({
    data: {
      reason,
      detail: input.detail ? String(input.detail).slice(0, 1000) : null,
      reporterId: userId,
      articleId,
      commentId,
    },
  });
  return { id: report.id, status: report.status, createdAt: report.createdAt };
};

export const listReports = async (userId: number, status = 'open', offset = 0, limit = 50) => {
  await requireAdmin(userId);
  const where = status === 'all' ? {} : { status };
  const [rows, count] = await Promise.all([
    prisma.report.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: Math.min(limit, 100),
      include: {
        reporter: { select: { username: true } },
        article: { select: { slug: true, title: true, author: { select: { username: true } } } },
        comment: { select: { id: true, body: true, author: { select: { username: true } } } },
      },
    }),
    prisma.report.count({ where }),
  ]);
  return { reports: rows, reportsCount: count };
};

/** status: resolved | dismissed. removeContent=true thì xoá luôn bình luận/bài viết bị báo cáo. */
export const resolveReport = async (id: number, input: any, userId: number) => {
  await requireAdmin(userId);
  const status = input?.status === 'dismissed' ? 'dismissed' : 'resolved';
  const report = await prisma.report.findUnique({ where: { id } });
  if (!report) throw new HttpException(404, { errors: { report: ['not found'] } });
  if (input?.removeContent && status === 'resolved') {
    if (report.commentId) await prisma.comment.deleteMany({ where: { id: report.commentId } });
    else if (report.articleId) await prisma.article.deleteMany({ where: { id: report.articleId } });
  }
  // nội dung có thể đã bị xoá (xoá dây chuyền làm mất báo cáo) nên dùng updateMany
  await prisma.report.updateMany({ where: { id }, data: { status, resolvedAt: new Date() } });
  return { id, status };
};

// ---------- v3.1.0: trang cá nhân (số liệu, người theo dõi, đang theo dõi) ----------

const findUserByName = async (username: string) => {
  const user = await prisma.user.findUnique({
    where: { username },
    select: { id: true, createdAt: true, _count: { select: { followedBy: true, following: true, articles: true } } },
  });
  if (!user) throw new HttpException(404, { errors: { profile: ['not found'] } });
  return user;
};

export const getProfileStats = async (username: string) => {
  const user = await findUserByName(username);
  const [articles, viewsReceived] = await Promise.all([
    prisma.article.findMany({ where: { authorId: user.id }, select: { _count: { select: { favoritedBy: true } } } }),
    prisma.articleView.count({ where: { article: { authorId: user.id } } }),
  ]);
  return {
    articlesCount: user._count.articles,
    followersCount: user._count.followedBy,
    followingCount: user._count.following,
    favoritesReceived: articles.reduce((sum: number, a: any) => sum + a._count.favoritedBy, 0),
    viewsReceived,
    joinedAt: user.createdAt,
  };
};

/** kind = followers: những người theo dõi username; following: những người username đang theo dõi. */
export const getFollowList = async (
  username: string,
  kind: 'followers' | 'following',
  offset: number,
  limit: number,
  viewerId?: number,
) => {
  const user = await findUserByName(username);
  const where = kind === 'followers' ? { following: { some: { id: user.id } } } : { followedBy: { some: { id: user.id } } };
  const [rows, profilesCount] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { username: 'asc' },
      skip: Math.max(0, offset),
      take: Math.min(Math.max(1, limit), 50),
      select: {
        username: true,
        bio: true,
        image: true,
        // chỉ cần biết người đang đăng nhập có theo dõi người này không
        followedBy: { where: { id: viewerId ?? -1 }, select: { id: true } },
      },
    }),
    prisma.user.count({ where }),
  ]);
  return {
    profiles: rows.map((u: any) => ({
      username: u.username,
      bio: u.bio,
      image: u.image,
      following: !!viewerId && u.followedBy.length > 0,
    })),
    profilesCount,
  };
};

// ---------- Thống kê cho trang Khám phá ----------

export const getSiteStats = async () => {
  const since = new Date(Date.now() - 24 * 3600 * 1000);
  const [users, articles, comments, views24h, bookmarks] = await Promise.all([
    prisma.user.count(),
    prisma.article.count(),
    prisma.comment.count(),
    prisma.articleView.count({ where: { createdAt: { gte: since } } }),
    prisma.bookmark.count(),
  ]);
  return { users, articles, comments, views24h, bookmarks };
};
