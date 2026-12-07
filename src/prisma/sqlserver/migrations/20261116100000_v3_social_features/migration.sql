-- v3.0.0: thông báo, lượt xem, đọc sau, báo cáo vi phạm, vai trò người dùng.
-- Chỉ THÊM cột có giá trị mặc định và THÊM bảng mới, không đổi tên/xoá gì,
-- nên phiên bản v2 đang phục vụ vẫn chạy bình thường trong lúc và sau khi migration chạy (expand–contract).
BEGIN TRY

BEGIN TRAN;

-- AlterTable
ALTER TABLE [dbo].[User] ADD [role] NVARCHAR(1000) NOT NULL CONSTRAINT [User_role_df] DEFAULT 'user';

-- CreateTable
CREATE TABLE [dbo].[Notification] (
    [id] INT NOT NULL IDENTITY(1,1),
    [type] NVARCHAR(1000) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Notification_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [readAt] DATETIME2,
    [recipientId] INT NOT NULL,
    [actorId] INT NOT NULL,
    [articleId] INT,
    CONSTRAINT [Notification_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[ArticleView] (
    [id] INT NOT NULL IDENTITY(1,1),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ArticleView_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [articleId] INT NOT NULL,
    [userId] INT,
    CONSTRAINT [ArticleView_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Bookmark] (
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Bookmark_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [userId] INT NOT NULL,
    [articleId] INT NOT NULL,
    CONSTRAINT [Bookmark_pkey] PRIMARY KEY CLUSTERED ([userId],[articleId])
);

-- CreateTable
CREATE TABLE [dbo].[Report] (
    [id] INT NOT NULL IDENTITY(1,1),
    [reason] NVARCHAR(1000) NOT NULL,
    [detail] NVARCHAR(max),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Report_status_df] DEFAULT 'open',
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Report_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [resolvedAt] DATETIME2,
    [reporterId] INT NOT NULL,
    [articleId] INT,
    [commentId] INT,
    CONSTRAINT [Report_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Notification_recipientId_readAt_idx] ON [dbo].[Notification]([recipientId], [readAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Notification_actorId_idx] ON [dbo].[Notification]([actorId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Notification_articleId_idx] ON [dbo].[Notification]([articleId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ArticleView_articleId_idx] ON [dbo].[ArticleView]([articleId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ArticleView_createdAt_idx] ON [dbo].[ArticleView]([createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Bookmark_articleId_idx] ON [dbo].[Bookmark]([articleId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Report_status_idx] ON [dbo].[Report]([status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Report_reporterId_idx] ON [dbo].[Report]([reporterId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Report_articleId_idx] ON [dbo].[Report]([articleId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Report_commentId_idx] ON [dbo].[Report]([commentId]);

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH

