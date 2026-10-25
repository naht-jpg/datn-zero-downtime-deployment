#!/usr/bin/env bash
set -euo pipefail

TARGET="${1:?Cách dùng: ./scripts/switch.sh blue|green}"
case "$TARGET" in blue|green) ;; *) echo "Chỉ nhận blue hoặc green"; exit 1 ;; esac
OTHER=$([ "$TARGET" = blue ] && echo green || echo blue)
CONF="nginx/conf.d/upstream.conf"

echo "[1/3] Kiểm tra sức khoẻ app-$TARGET..."
OK=0
for i in $(seq 1 5); do
  if docker exec nginx-proxy wget -qO- "http://app-$TARGET:3000/health" | grep -q '"status":"ok"'; then
    OK=1; break
  fi
  echo "  lần $i chưa đạt, thử lại sau 2 giây"; sleep 2
done
[ "$OK" = 1 ] || { echo "app-$TARGET không khoẻ, huỷ chuyển đổi"; exit 1; }

echo "[2/3] Cập nhật upstream sang $TARGET..."
cp "$CONF" "$CONF.bak"
cat > "$CONF" <<EOF
upstream app_backend {
    server app-$TARGET:3000 max_fails=3 fail_timeout=10s;
    server app-$OTHER:3000 backup;
    keepalive 16;
}
EOF

echo "[3/3] Kiểm tra cấu hình và reload Nginx..."
if docker exec nginx-proxy nginx -t; then
  docker exec nginx-proxy nginx -s reload
  echo "Hoàn tất: traffic đã chuyển sang $TARGET"
else
  mv "$CONF.bak" "$CONF"
  echo "Cấu hình lỗi, đã khôi phục bản cũ"; exit 1
fi

# Ghi annotation lên Grafana (không làm hỏng việc chuyển đổi nếu Grafana lỗi)
ENV_FILE="$(cd "$(dirname "$0")/.." && pwd)/.env"
GF_PASS=$(grep '^GRAFANA_PASSWORD=' "$ENV_FILE" 2>/dev/null | cut -d= -f2- || true)
if [ -n "$GF_PASS" ]; then
  curl -s -o /dev/null -m 3 -u "admin:$GF_PASS" -H 'Content-Type: application/json' \
    -X POST http://127.0.0.1:3003/api/annotations \
    -d "{\"tags\":[\"deploy\",\"switch\"],\"text\":\"Chuyển traffic sang $TARGET\"}" || true
fi