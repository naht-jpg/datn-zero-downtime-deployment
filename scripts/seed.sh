#!/usr/bin/env bash
# Nạp dữ liệu lớn qua API: tài khoản + bài viết, rồi bình luận/thích/theo dõi. Chạy MỘT lần trước khi đo.
# Biến tuỳ chọn: SEED_USERS (200), ARTICLES_PER_USER (8), COMMENTS_PER_USER (30), FAVORITES_PER_USER (40), FOLLOWS_PER_USER (10),
#   VIEWS_PER_USER (50), BOOKMARKS_PER_USER (8), REPORT_EVERY (10), PHASES (mặc định "users interact")
set -euo pipefail
cd "$(dirname "$0")/.."
PHASES="${PHASES:-users interact}"
for phase in $PHASES; do
  echo "=== Giai đoạn $phase ==="
  docker run --rm --network app_datn-net -v "$PWD/loadtest:/scripts:ro" \
    -e BASE_URL=http://nginx-proxy -e PHASE=$phase \
    -e SEED_USERS="${SEED_USERS:-200}" -e ARTICLES_PER_USER="${ARTICLES_PER_USER:-8}" \
    -e COMMENTS_PER_USER="${COMMENTS_PER_USER:-30}" -e FAVORITES_PER_USER="${FAVORITES_PER_USER:-40}" \
    -e FOLLOWS_PER_USER="${FOLLOWS_PER_USER:-10}" -e VIEWS_PER_USER="${VIEWS_PER_USER:-50}" \
    -e BOOKMARKS_PER_USER="${BOOKMARKS_PER_USER:-8}" -e REPORT_EVERY="${REPORT_EVERY:-10}" \
    grafana/k6:2.3.0 run -q /scripts/seed.js
  if [ "$phase" = users ]; then
    # Bản v2 chỉ cho người khác thấy bài của tài khoản demo (cột demo); đánh dấu tài khoản thử nghiệm là demo
    # để dữ liệu hiện ra trên cả v2 lẫn v3 (v3 đã bỏ giới hạn này).
    # Cập nhật qua Prisma Client trong container ứng dụng đang chạy nên dùng được cho cả PostgreSQL lẫn SQL Server.
    APP=$(docker ps --format '{{.Names}}' | grep -m1 -E '^app-(blue|green)$')
    docker exec -w /app/api "$APP" node -e "
      const { PrismaClient } = require('@prisma/client'); const p = new PrismaClient();
      p.user.updateMany({ where: { email: { endsWith: '@datn.local' } }, data: { demo: true } })
        .then(r => console.log('Đánh dấu demo:', r.count, 'tài khoản')).finally(() => p.\$disconnect());"
  fi
done
echo "Tổng số bài viết: $(curl -s 'http://localhost/api/articles?limit=1' | python3 -c 'import json,sys;print(json.load(sys.stdin)["articlesCount"])')"
