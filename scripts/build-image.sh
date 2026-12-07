#!/usr/bin/env bash
# Build image backend cho một trong hai cấu hình CSDL.
#   ./scripts/build-image.sh <tag> [postgresql|sqlserver]
# Ví dụ: ./scripts/build-image.sh v3.1.0                 → realworld-app:v3.1.0       (PostgreSQL)
#        ./scripts/build-image.sh v3.1.0-mssql sqlserver → realworld-app:v3.1.0-mssql (SQL Server)
# APP_VERSION trong image trùng với tag để deploy.sh kiểm tra đúng phiên bản sau khi chuyển.
set -euo pipefail
cd "$(dirname "$0")/.."
TAG="${1:?Cách dùng: ./scripts/build-image.sh <tag> [postgresql|sqlserver]}"
DB="${2:-postgresql}"
npx nx build
docker build --build-arg APP_VERSION="$TAG" --build-arg DB_PROVIDER="$DB" -t "realworld-app:$TAG" .
echo "Đã build realworld-app:$TAG (DB_PROVIDER=$DB)"
