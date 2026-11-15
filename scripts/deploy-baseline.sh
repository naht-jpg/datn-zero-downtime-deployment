#!/usr/bin/env bash
# Kịch bản đối chứng (baseline): triển khai kiểu thông thường, chỉ một container phục vụ.
# 1) Tạm cấu hình upstream chỉ còn server đang phục vụ (không có bản dự phòng), rồi dừng container dự phòng.
# 2) Tạo lại container đang phục vụ bằng image mới, chờ trả lời /health, reload Nginx.
# 3) Giữ nguyên trạng thái một container thêm HOLD_SECONDS giây (mặc định 0) để đo hậu quả.
# 4) Khi kết thúc (kể cả khi lỗi giữa chừng): khởi động lại container dự phòng, khôi phục upstream Blue-Green.
# Biến tuỳ chọn: FAULT_MODE, FAULT_PATH, FAULT_DELAY_MS (chèn lỗi vào phiên bản mới), HOLD_SECONDS
set -euo pipefail
cd "$(dirname "$0")/.."

TAG="${1:?Cách dùng: ./scripts/deploy-baseline.sh <tag>, ví dụ v2.6.0}"
UP=nginx/conf.d/upstream.conf
ACTIVE=$(grep -m1 -oE 'app-(blue|green)' "$UP" | cut -d- -f2)
IDLE=$([ "$ACTIVE" = blue ] && echo green || echo blue)
ACTIVE_UP=$(echo "$ACTIVE" | tr a-z A-Z)
VAR="${ACTIVE_UP}_TAG"
ts() { date '+%T.%3N'; }
ms() { echo $(( ($(date +%s%N) - $1) / 1000000 )); }
wait_up() {   # chờ container trả lời /health (hỏi trực tiếp, không chờ chu kỳ healthcheck); tối đa 60 s
  for _ in $(seq 1 300); do
    docker exec nginx-proxy wget -qO- -T 1 "http://app-$1:3000/health" >/dev/null 2>&1 && return 0
    sleep 0.2
  done
  echo "$(ts) [BASELINE] app-$1 không phản hồi sau 60 s"; return 1
}

docker image inspect "realworld-app:$TAG" >/dev/null 2>&1 || { echo "Không có image realworld-app:$TAG"; exit 1; }

FAULT_ENV=()
if [ -n "${FAULT_MODE:-}" ];     then FAULT_ENV+=("${ACTIVE_UP}_FAULT_MODE=$FAULT_MODE"); fi
if [ -n "${FAULT_PATH:-}" ];     then FAULT_ENV+=("${ACTIVE_UP}_FAULT_PATH=$FAULT_PATH"); fi
if [ -n "${FAULT_DELAY_MS:-}" ]; then FAULT_ENV+=("${ACTIVE_UP}_FAULT_DELAY_MS=$FAULT_DELAY_MS"); fi

ORIG=$(mktemp)
cp "$UP" "$ORIG"
restore() {
  docker start "app-$IDLE" >/dev/null 2>&1 || true
  wait_up "$IDLE" || true
  cp "$ORIG" "$UP"; rm -f "$ORIG"
  docker exec nginx-proxy nginx -s reload >/dev/null 2>&1 || true
  echo "$(ts) [BASELINE] đã khôi phục app-$IDLE và upstream Blue-Green"
}
trap restore EXIT

# 1. Hệ thống chỉ còn một container phục vụ
cat > "$UP" <<EOF
upstream app_backend {
    server app-$ACTIVE:3000 max_fails=3 fail_timeout=10s;
    keepalive 16;
}
EOF
docker exec nginx-proxy nginx -t -q
docker exec nginx-proxy nginx -s reload
sleep 1
S0=$(date +%s%N)
docker stop "app-$IDLE" >/dev/null
echo "$(ts) [BASELINE] upstream chỉ còn app-$ACTIVE; app-$IDLE đã dừng sau $(ms "$S0") ms"

# 2. Triển khai tại chỗ
sed -i "s/^$VAR=.*/$VAR=$TAG/" .env
echo "$(ts) [BASELINE] tạo lại app-$ACTIVE với realworld-app:$TAG${FAULT_ENV:+ (chế độ thí nghiệm: ${FAULT_ENV[*]})}"
T0=$(date +%s%N)
env "${FAULT_ENV[@]}" docker compose up -d --no-deps --force-recreate "app-$ACTIVE"
echo "$(ts) [BASELINE] lệnh tạo lại xong sau $(ms "$T0") ms"
wait_up "$ACTIVE"
echo "$(ts) [BASELINE] app-$ACTIVE trả lời /health sau $(ms "$T0") ms"
docker exec nginx-proxy nginx -s reload     # container mới có thể đổi IP; reload cũng xoá bộ đếm lỗi
echo "$(ts) [BASELINE] đã reload Nginx, tổng $(ms "$T0") ms kể từ lúc tạo lại"

# 3. Giữ trạng thái một container (không có cơ chế tự phát hiện lỗi hay rollback)
if [ "${HOLD_SECONDS:-0}" -gt 0 ]; then
  echo "$(ts) [BASELINE] giữ nguyên trạng thái thêm ${HOLD_SECONDS} s"
  sleep "$HOLD_SECONDS"
fi