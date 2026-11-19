#!/usr/bin/env bash
# Áp dụng các migration Prisma còn thiếu (src/prisma/migrations) vào PostgreSQL đang chạy.
# Chạy trên VPS (cần node_modules có prisma CLI); kết nối qua cổng 127.0.0.1:5432 của container postgres-datn.
# Mật khẩu đọc từ .env, không in ra màn hình.
set -euo pipefail
cd "$(dirname "$0")/.."
PW=$(grep '^POSTGRES_PASSWORD=' .env | cut -d= -f2-)
[ -n "$PW" ] || { echo "Không đọc được POSTGRES_PASSWORD trong .env"; exit 1; }
ENC=$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$PW")
export DATABASE_URL="postgresql://datn:${ENC}@127.0.0.1:5432/realworld"
case "${1:-deploy}" in
  deploy) npx prisma migrate deploy --schema src/prisma/schema.prisma ;;
  status) npx prisma migrate status --schema src/prisma/schema.prisma ;;
  check)  # so sánh schema thật trong CSDL với schema.prisma: phải ra "empty migration"
          npx prisma migrate diff --from-schema-datasource src/prisma/schema.prisma \
            --to-schema-datamodel src/prisma/schema.prisma --script ;;
  *) echo "Cách dùng: $0 [deploy|status|check]"; exit 1 ;;
esac
