#!/usr/bin/env bash
# Chuyển hệ thống giữa hai cấu hình cơ sở dữ liệu bằng một lệnh, không phải sửa .env bằng tay:
#   ./scripts/switch-db.sh sqlserver [tag]    # mặc định tag v3.1.2-mssql
#   ./scripts/switch-db.sh postgresql [tag]   # mặc định v3.1.2 nếu đã build, không thì v3.1.0
# Script đặt COMPOSE_FILE, DB_PROVIDER trong .env rồi chạy deploy.sh hai lần để thay lần lượt
# container rảnh rồi container còn lại, nên người dùng không bị gián đoạn khi chuyển.
set -euo pipefail
cd "$(dirname "$0")/.."
TARGET="${1:?Cách dùng: ./scripts/switch-db.sh <postgresql|sqlserver> [tag]}"
env_get() { grep "^$1=" .env | head -1 | cut -d= -f2- || true; }
has_image() { docker image inspect "realworld-app:$1" >/dev/null 2>&1; }

case "$TARGET" in
  sqlserver)
    TAG="${2:-v3.1.2-mssql}"; CF="docker-compose.yml:docker-compose.mssql.yml"
    [[ "$TAG" == *-mssql ]] || { echo "Tag cho SQL Server phải có hậu tố -mssql"; exit 1; }
    for v in MSSQL_HOST MSSQL_USER MSSQL_PASSWORD; do [ -n "$(env_get $v)" ] || { echo "Thiếu $v trong .env"; exit 1; }; done
    timeout 5 bash -c "exec 3<>/dev/tcp/$(env_get MSSQL_HOST)/1433" 2>/dev/null \
      || { echo "Không mở được cổng 1433 tới $(env_get MSSQL_HOST); thử: sudo ./scripts/db-net.sh clear"; exit 1; } ;;
  postgresql)
    TAG="${2:-}"; CF="docker-compose.yml"
    if [ -z "$TAG" ]; then if has_image v3.1.2; then TAG=v3.1.2; else TAG=v3.1.0; fi; fi
    [[ "$TAG" != *-mssql ]] || { echo "Tag cho PostgreSQL không được có hậu tố -mssql"; exit 1; }
    docker ps --format '{{.Names}}' | grep -qx postgres-datn || { echo "Container postgres-datn chưa chạy"; exit 1; } ;;
  *) echo "Cấu hình phải là postgresql hoặc sqlserver"; exit 1 ;;
esac
has_image "$TAG" || { echo "Chưa có image realworld-app:$TAG, build bằng: ./scripts/build-image.sh $TAG $TARGET"; exit 1; }

CUR="$(env_get DB_PROVIDER)"; CUR="${CUR:-postgresql}"
echo "Cấu hình hiện tại: $CUR → chuyển sang: $TARGET (image realworld-app:$TAG)"

set_env() {  # set_env KEY VALUE: xoá mọi dòng KEY= (kể cả dòng đã comment) rồi ghi lại một dòng
  sed -i -E "/^#?[[:space:]]*$1=/d" .env
  [ -z "$(tail -c1 .env)" ] || echo >> .env   # dòng cuối chưa có ký tự xuống dòng thì thêm vào, tránh dính vào dòng trước
  echo "$1=$2" >> .env
}
BK=$(mktemp); cp .env "$BK"; chmod 600 "$BK"
set_env COMPOSE_FILE "$CF"
set_env DB_PROVIDER "$TARGET"

restore() {
  echo "Lần triển khai thứ nhất thất bại: khôi phục cấu hình $CUR"
  sed -i -E '/^#?[[:space:]]*(COMPOSE_FILE|DB_PROVIDER)=/d' .env
  [ -z "$(tail -c1 .env)" ] || echo >> .env
  grep -E '^#?[[:space:]]*(COMPOSE_FILE|DB_PROVIDER)=' "$BK" >> .env || true
  IDLE=$(grep -m1 -oE 'app-(blue|green)' nginx/conf.d/upstream.conf | sed 's/blue/X/;s/green/blue/;s/X/green/')
  docker compose up -d --no-deps --force-recreate "$IDLE" >/dev/null 2>&1 || true
  echo "Đã tạo lại $IDLE với cấu hình cũ; hệ thống vẫn chạy trên $CUR"
  exit 1
}
./scripts/deploy.sh "$TAG" || restore
if ! ./scripts/deploy.sh "$TAG"; then
  echo "Lần triển khai thứ hai thất bại. Container đang phục vụ đã dùng $TARGET; chạy lại: ./scripts/deploy.sh $TAG"
  exit 1
fi
rm -f "$BK"
for c in app-blue app-green; do
  echo "$c: $(docker exec $c printenv APP_VERSION), $(docker exec $c printenv DATABASE_URL | cut -d: -f1)"
done
echo "Đã chuyển sang $TARGET. Trên trình duyệt nên đăng xuất rồi đăng nhập lại (tài khoản hai bên là hai bộ dữ liệu khác nhau)."
