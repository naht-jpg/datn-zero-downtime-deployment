-- v3.0.0: phân quyền quản trị. Thêm cột khoá tài khoản và ngày tạo tài khoản.
-- Vẫn chỉ THÊM cột có giá trị mặc định nên phiên bản v2 không bị ảnh hưởng.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "isLocked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
