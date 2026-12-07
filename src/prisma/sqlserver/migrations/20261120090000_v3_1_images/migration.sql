-- v3.1.0: bảng ảnh (ảnh đại diện, ảnh trong bài, ảnh bìa) và cột ảnh bìa cho bài viết.
-- Chỉ THÊM bảng mới và THÊM cột cho phép NULL, không đổi tên/xoá/đổi kiểu gì,
-- nên phiên bản v3.0.0 đang phục vụ vẫn chạy bình thường trong lúc và sau khi migration chạy (expand–contract).
BEGIN TRY

BEGIN TRAN;

-- AlterTable
ALTER TABLE [dbo].[Article] ADD [coverImageId] INT;

-- CreateTable
CREATE TABLE [dbo].[Image] (
    [id] INT NOT NULL IDENTITY(1,1),
    [mime] NVARCHAR(1000) NOT NULL,
    [size] INT NOT NULL,
    [data] VARBINARY(max) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Image_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [ownerId] INT NOT NULL,
    CONSTRAINT [Image_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Article_coverImageId_idx] ON [dbo].[Article]([coverImageId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Image_ownerId_idx] ON [dbo].[Image]([ownerId]);

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH

