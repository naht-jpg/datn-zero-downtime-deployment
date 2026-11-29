#!/usr/bin/env bash
# Smoke test: gọi thẳng vào container của một màu (không qua Nginx/Traefik nên không bị failover che lỗi)
# một số API ĐỌC đại diện cho chức năng chính. Chỉ dùng GET nên không ghi dữ liệu.
# Cách dùng: ./scripts/smoke-test.sh <blue|green>
# Kết quả: mã thoát 0 nếu mọi API trả 2xx; ngược lại in đường dẫn lỗi đầu tiên và thoát với mã 1.
set -uo pipefail
COLOR="${1:?Cách dùng: ./scripts/smoke-test.sh <blue|green>}"
BASE="http://app-$COLOR:3000"

get() {   # wget của busybox trả mã thoát khác 0 khi HTTP >= 400 hoặc quá thời gian chờ
  docker exec nginx-proxy wget -qO- -T 5 "$BASE$1" 2>/dev/null
}

# 1. Danh sách bài viết (trang chủ); lấy một bài và tác giả của nó để thử các API chi tiết
LIST=$(get "/api/articles?limit=1") || { echo "/api/articles?limit=1"; exit 1; }
SLUG=$(echo "$LIST" | grep -o '"slug":"[^"]*"' | head -1 | cut -d'"' -f4 || true)
USER=$(echo "$LIST" | grep -o '"username":"[^"]*"' | head -1 | cut -d'"' -f4 || true)

# 2. Các API đọc còn lại
PATHS=(/api/tags)
if [ -n "$SLUG" ]; then PATHS+=("/api/articles/$SLUG" "/api/articles/$SLUG/comments"); fi
if [ -n "$USER" ]; then PATHS+=("/api/profiles/$USER"); fi
for P in "${PATHS[@]}"; do
  get "$P" >/dev/null || { echo "$P"; exit 1; }
done
echo "$(( ${#PATHS[@]} + 1 )) API đạt"
