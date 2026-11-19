-- v3.1.0: bảng ảnh (ảnh đại diện, ảnh trong bài, ảnh bìa) và cột ảnh bìa cho bài viết.
-- Chỉ THÊM bảng mới và THÊM cột cho phép NULL, không đổi tên/xoá/đổi kiểu gì,
-- nên phiên bản v3.0.0 đang phục vụ vẫn chạy bình thường trong lúc và sau khi migration chạy (expand–contract).

-- AlterTable
ALTER TABLE "Article" ADD COLUMN "coverImageId" INTEGER;

-- CreateTable
CREATE TABLE "Image" (
    "id" SERIAL NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ownerId" INTEGER NOT NULL,

    CONSTRAINT "Image_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Image_ownerId_idx" ON "Image"("ownerId");

-- AddForeignKey
ALTER TABLE "Article" ADD CONSTRAINT "Article_coverImageId_fkey" FOREIGN KEY ("coverImageId") REFERENCES "Image"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Image" ADD CONSTRAINT "Image_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
