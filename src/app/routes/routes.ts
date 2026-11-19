import { Router } from 'express';
import tagsController from './tag/tag.controller';
import articlesController from './article/article.controller';
import authController from './auth/auth.controller';
import profileController from './profile/profile.controller';
import socialController from './social/social.controller';
import adminController from './admin/admin.controller';
import imageController from './image/image.controller';
import { blockLockedUsers } from './admin/locked.middleware';

const api = Router()
  .use(blockLockedUsers) // v3.0.0: tài khoản bị khoá không được gửi dữ liệu
  .use(adminController) // v3.0.0: /api/admin/*, chỉ quản trị viên
  .use(socialController) // v3.0.0, gắn trước để /articles/trending không bị /articles/:slug bắt mất
  .use(imageController) // v3.1.0: /api/images, gắn trước router bài viết
  .use(tagsController)
  .use(articlesController)
  .use(profileController)
  .use(authController);

export default Router().use('/api', api);
