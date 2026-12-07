-- Phiên bản v2 trên SQL Server: tương đương trạng thái sau 4 migration đầu của bản PostgreSQL
-- (initial, implicit_tags, api_url, deprecated_preview). Không có khoá ngoại (relationMode = "prisma"),
-- thay vào đó là chỉ mục trên các cột khoá ngoại.
BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[Article] (
    [id] INT NOT NULL IDENTITY(1,1),
    [slug] NVARCHAR(450) NOT NULL,
    [title] NVARCHAR(1000) NOT NULL,
    [description] NVARCHAR(max) NOT NULL,
    [body] NVARCHAR(max) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Article_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL CONSTRAINT [Article_updatedAt_df] DEFAULT CURRENT_TIMESTAMP,
    [authorId] INT NOT NULL,
    CONSTRAINT [Article_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Article_slug_key] UNIQUE NONCLUSTERED ([slug])
);

-- CreateTable
CREATE TABLE [dbo].[Comment] (
    [id] INT NOT NULL IDENTITY(1,1),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Comment_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL CONSTRAINT [Comment_updatedAt_df] DEFAULT CURRENT_TIMESTAMP,
    [body] NVARCHAR(max) NOT NULL,
    [articleId] INT NOT NULL,
    [authorId] INT NOT NULL,
    CONSTRAINT [Comment_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Tag] (
    [id] INT NOT NULL IDENTITY(1,1),
    [name] NVARCHAR(450) NOT NULL,
    CONSTRAINT [Tag_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Tag_name_key] UNIQUE NONCLUSTERED ([name])
);

-- CreateTable
CREATE TABLE [dbo].[User] (
    [id] INT NOT NULL IDENTITY(1,1),
    [email] NVARCHAR(450) NOT NULL,
    [username] NVARCHAR(450) NOT NULL,
    [password] NVARCHAR(1000) NOT NULL,
    [image] NVARCHAR(max) CONSTRAINT [User_image_df] DEFAULT 'https://api.realworld.io/images/smiley-cyrus.jpeg',
    [bio] NVARCHAR(max),
    [demo] BIT NOT NULL CONSTRAINT [User_demo_df] DEFAULT 0,
    CONSTRAINT [User_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [User_email_key] UNIQUE NONCLUSTERED ([email]),
    CONSTRAINT [User_username_key] UNIQUE NONCLUSTERED ([username])
);

-- CreateTable
CREATE TABLE [dbo].[_ArticleToTag] (
    [A] INT NOT NULL,
    [B] INT NOT NULL,
    CONSTRAINT [_ArticleToTag_AB_unique] UNIQUE NONCLUSTERED ([A],[B])
);

-- CreateTable
CREATE TABLE [dbo].[_UserFavorites] (
    [A] INT NOT NULL,
    [B] INT NOT NULL,
    CONSTRAINT [_UserFavorites_AB_unique] UNIQUE NONCLUSTERED ([A],[B])
);

-- CreateTable
CREATE TABLE [dbo].[_UserFollows] (
    [A] INT NOT NULL,
    [B] INT NOT NULL,
    CONSTRAINT [_UserFollows_AB_unique] UNIQUE NONCLUSTERED ([A],[B])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Article_authorId_idx] ON [dbo].[Article]([authorId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Comment_articleId_idx] ON [dbo].[Comment]([articleId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Comment_authorId_idx] ON [dbo].[Comment]([authorId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [_ArticleToTag_B_index] ON [dbo].[_ArticleToTag]([B]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [_UserFavorites_B_index] ON [dbo].[_UserFavorites]([B]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [_UserFollows_B_index] ON [dbo].[_UserFollows]([B]);

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH

