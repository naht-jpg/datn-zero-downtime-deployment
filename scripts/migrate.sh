#!/usr/bin/env bash
# Áp dụng các migration Prisma còn thiếu vào cơ sở dữ liệu đang dùng. Chạy trên VPS (cần node_modules có prisma CLI).
# Chọn CSDL bằng biến DB_PROVIDER trong .env:
#   postgresql (mặc định): src/prisma/schema.prisma + src/prisma/migrations,
#                          kết nối 127.0.0.1:5432 của container postgres-datn, mật khẩu POSTGRES_PASSWORD
#   sqlserver:             src/prisma/sqlserver/schema.prisma + src/prisma/sqlserver/migrations,
#                          kết nối Azure SQL Database MSSQL_HOST:1433 qua TLS, tài khoản MSSQL_USER / MSSQL_PASSWORD
# Mật khẩu đọc từ .env, không in ra màn hình.
set -euo pipefail
cd "$(dirname "$0")/.."
env_get() { grep "^$1=" .env | head -1 | cut -d= -f2- || true; }

DB_PROVIDER="${DB_PROVIDER:-$(env_get DB_PROVIDER)}"
DB_PROVIDER="${DB_PROVIDER:-postgresql}"
case "$DB_PROVIDER" in
  postgresql)
    SCHEMA=src/prisma/schema.prisma
    PW=$(env_get POSTGRES_PASSWORD)
    [ -n "$PW" ] || { echo "Không đọc được POSTGRES_PASSWORD trong .env"; exit 1; }
    ENC=$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$PW")
    export DATABASE_URL="postgresql://datn:${ENC}@127.0.0.1:5432/realworld"
    ;;
  sqlserver)
    SCHEMA=src/prisma/sqlserver/schema.prisma
    HOST=$(env_get MSSQL_HOST); USER_=$(env_get MSSQL_USER); PW=$(env_get MSSQL_PASSWORD)
    DB=$(env_get MSSQL_DB); DB="${DB:-realworld}"
    [ -n "$HOST" ] && [ -n "$USER_" ] && [ -n "$PW" ] || { echo "Thiếu MSSQL_HOST, MSSQL_USER hoặc MSSQL_PASSWORD trong .env"; exit 1; }
    # Giá trị đặt trong {} để mật khẩu có ký tự đặc biệt không phá vỡ chuỗi kết nối
    export DATABASE_URL="sqlserver://${HOST}:1433;database=${DB};user={${USER_}};password={${PW}};encrypt=true;trustServerCertificate=false;hostNameInCertificate=*.database.windows.net;loginTimeout=30"
    ;;
  *) echo "DB_PROVIDER phải là postgresql hoặc sqlserver"; exit 1 ;;
esac
echo "CSDL: $DB_PROVIDER ($SCHEMA)"

case "${1:-deploy}" in
  deploy) npx prisma migrate deploy --schema "$SCHEMA" ;;
  status) npx prisma migrate status --schema "$SCHEMA" ;;
  check)  # so sánh schema thật trong CSDL với schema.prisma: phải ra "empty migration"
          npx prisma migrate diff --from-schema-datasource "$SCHEMA" \
            --to-schema-datamodel "$SCHEMA" --script ;;
  *) echo "Cách dùng: $0 [deploy|status|check]"; exit 1 ;;
esac
