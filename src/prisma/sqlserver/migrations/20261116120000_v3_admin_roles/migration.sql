-- v3.0.0: phân quyền quản trị. Thêm cột khoá tài khoản và ngày tạo tài khoản.
-- Vẫn chỉ THÊM cột có giá trị mặc định nên phiên bản v2 không bị ảnh hưởng.
BEGIN TRY

BEGIN TRAN;

-- AlterTable
ALTER TABLE [dbo].[User] ADD [createdAt] DATETIME2 NOT NULL CONSTRAINT [User_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
[isLocked] BIT NOT NULL CONSTRAINT [User_isLocked_df] DEFAULT 0;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH

