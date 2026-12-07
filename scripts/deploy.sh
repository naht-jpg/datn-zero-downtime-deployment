#!/usr/bin/env bash
# Thành phần điều phối triển khai Blue-Green, có theo dõi sau triển khai và rollback tự động
set -euo pipefail
cd "$(dirname "$0")/.."

NEW_TAG="${1:?Cách dùng: ./scripts/deploy.sh <tag>, ví dụ v2.4.0}"
IMAGE="realworld-app:$NEW_TAG"
LOG_FILE="deploy/deploy.log"

# ---------- Tham số ----------
HEALTH_TIMEOUT=90         # thời gian tối đa chờ container healthy (giây)
VERIFY_REQUESTS=20        # số request xác minh sau khi chuyển
WATCH_SECONDS=60          # thời gian theo dõi sau triển khai (giây)
CHECK_INTERVAL=5          # chu kỳ đánh giá tiêu chí (giây)
PROBES_PER_CHECK=10       # số request thăm dò mỗi chu kỳ
MIN_SAMPLES=5             # số mẫu tối thiểu trước khi đánh giá
MAX_ERROR_RATE=5          # % lỗi 5xx tối đa
MAX_AVG_LATENCY_MS=1000   # độ trễ trung bình tối đa (ms)
HEALTH_FAIL_LIMIT=3       # số lần health check lỗi liên tiếp tối đa
KEEP_EXTRA=2              # số image cũ giữ lại để rollback
SMOKE_TEST="${SMOKE_TEST:-1}"   # 1: gọi thử các API chính của bản mới trước khi chuyển (0: tắt, để tái lập các phép đo cũ)

mkdir -p deploy
START=$(date +%s)
state() { echo "$(date '+%F %T') [$1] $2" | tee -a "$LOG_FILE"; }
fail()  { state FAILED "$1"; exit 1; }
annotate() {
  # $1 = tag phụ, $2 = nội dung
  local gf_pass
  gf_pass=$(grep '^GRAFANA_PASSWORD=' .env 2>/dev/null | cut -d= -f2- || true)
  [ -n "$gf_pass" ] || return 0
  curl -s -o /dev/null -m 3 -u "admin:$gf_pass" \
    -H 'Content-Type: application/json' -X POST http://127.0.0.1:3003/api/annotations \
    -d "{\"tags\":[\"deploy\",\"$1\"],\"text\":\"$2\"}" || true
}
trap 'fail "lỗi không mong đợi ở dòng $LINENO: $BASH_COMMAND"' ERR

# ---------- INIT ----------
ACTIVE=$(grep -m1 -oE 'app-(blue|green)' nginx/conf.d/upstream.conf | cut -d- -f2)
IDLE=$([ "$ACTIVE" = blue ] && echo green || echo blue)
IDLE_VAR="$(echo "$IDLE" | tr a-z A-Z)_TAG"
OLD_TAG=$(grep "^$IDLE_VAR=" .env | cut -d= -f2)
state INIT "active=$ACTIVE idle=$IDLE image=$IMAGE"

docker image inspect "$IMAGE" >/dev/null 2>&1 || fail "không tìm thấy image $IMAGE"
EXPECTED=$(docker image inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$IMAGE" \
           | grep '^APP_VERSION=' | cut -d= -f2 || true)
[ -n "$EXPECTED" ] || fail "image $IMAGE không có APP_VERSION"

# ---------- MIGRATING (tuỳ chọn, MIGRATE=1) ----------
# Chạy migration TRƯỚC khi khởi động phiên bản mới. Migration phải tương thích ngược (chỉ thêm bảng/cột có mặc định),
# vì phiên bản cũ vẫn đang phục vụ và vẫn chạy trên schema mới nếu phải rollback.
if [ "${MIGRATE:-0}" = 1 ]; then
  state MIGRATING "áp dụng migration cơ sở dữ liệu trong khi app-$ACTIVE vẫn phục vụ"
  M0=$(date +%s%N)
  ./scripts/migrate.sh >> "$LOG_FILE" 2>&1 || fail "migration thất bại, chưa thay đổi container nào (xem $LOG_FILE)"
  state MIGRATING "migration xong sau $(( ($(date +%s%N) - M0) / 1000000 )) ms"
fi

# Khôi phục môi trường idle về phiên bản cũ, loại bỏ các biến chèn lỗi
abort() {
  sed -i "s/^$IDLE_VAR=.*/$IDLE_VAR=$OLD_TAG/" .env
  env -u BLUE_FAULT_MODE -u GREEN_FAULT_MODE -u BLUE_FAULT_PATH -u GREEN_FAULT_PATH \
      -u BLUE_FAULT_DELAY_MS -u GREEN_FAULT_DELAY_MS \
    docker compose up -d --no-deps --force-recreate "app-$IDLE" >/dev/null 2>&1 || true
  docker exec nginx-proxy nginx -s reload >/dev/null 2>&1 || true
  annotate aborted "Huỷ triển khai $NEW_TAG: $1"
  fail "$1 (đã khôi phục app-$IDLE về $OLD_TAG, app-$ACTIVE đang phục vụ)"
}

# Chỉ số của phiên bản mới từ log Nginx: "<số mẫu> <số lỗi 5xx> <độ trễ TB ms>"
metrics() {
  docker logs nginx-proxy --since "$MON_START" 2>&1 | awk -v a="$NEW_ADDR" '
    /upstream=/ {
      if (index($0, "/health ")) next
      match($0, /upstream=[^ ,]+/);        up = substr($0, RSTART + 9,  RLENGTH - 9)
      if (up != a) next
      match($0, /upstream_status=[0-9]+/); st = substr($0, RSTART + 16, RLENGTH - 16) + 0
      match($0, /urt=[0-9.]+/);            t  = substr($0, RSTART + 4,  RLENGTH - 4) + 0
      n++; if (st >= 500) e++; s += t
    }
    END { printf "%d %d %d\n", n, e + 0, (n ? s / n * 1000 : 0) }'
}

# ---------- DEPLOYING ----------
state DEPLOYING "khởi động app-$IDLE với $IMAGE (thay cho $OLD_TAG)"
sed -i "s/^$IDLE_VAR=.*/$IDLE_VAR=$NEW_TAG/" .env
# Chế độ thí nghiệm: FAULT_MODE / FAULT_PATH / FAULT_DELAY_MS áp dụng cho màu idle
IDLE_UP=$(echo "$IDLE" | tr a-z A-Z)
FAULT_ENV=()
if [ -n "${FAULT_MODE:-}" ];     then FAULT_ENV+=("${IDLE_UP}_FAULT_MODE=$FAULT_MODE"); fi
if [ -n "${FAULT_PATH:-}" ];     then FAULT_ENV+=("${IDLE_UP}_FAULT_PATH=$FAULT_PATH"); fi
if [ -n "${FAULT_DELAY_MS:-}" ]; then FAULT_ENV+=("${IDLE_UP}_FAULT_DELAY_MS=$FAULT_DELAY_MS"); fi
if [ ${#FAULT_ENV[@]} -gt 0 ]; then state DEPLOYING "chế độ thí nghiệm: ${FAULT_ENV[*]}"; fi
env "${FAULT_ENV[@]}" docker compose up -d --no-deps --force-recreate "app-$IDLE" \
  || abort "không khởi động được container"


# ---------- HEALTH_CHECKING ----------
state HEALTH_CHECKING "chờ app-$IDLE healthy (tối đa ${HEALTH_TIMEOUT}s)"
WAITED=0
while true; do
  S=$(docker inspect -f '{{.State.Health.Status}}' "app-$IDLE")
  [ "$S" = healthy ] && break
  [ "$S" = unhealthy ] && abort "app-$IDLE chuyển sang unhealthy"
  [ "$WAITED" -ge "$HEALTH_TIMEOUT" ] && abort "quá ${HEALTH_TIMEOUT}s chưa healthy"
  sleep 2; WAITED=$((WAITED + 2))
done
GOT=$(docker exec nginx-proxy wget -qO- "http://app-$IDLE:3000/health" 2>/dev/null \
      | grep -o '"version":"[^"]*"' | cut -d'"' -f4 || true)
[ "$GOT" = "$EXPECTED" ] || abort "phiên bản trả về '$GOT', mong đợi $EXPECTED"
state HEALTH_CHECKING "app-$IDLE healthy sau ${WAITED}s, phiên bản $GOT"
# Smoke test: /health chỉ cho biết container sống và đúng phiên bản; gọi thẳng vào bản mới
# các API đọc chính để bắt lỗi chức năng TRƯỚC khi có người dùng nào được chuyển tới.
if [ "$SMOKE_TEST" = 1 ]; then
  ST0=$(date +%s%N)
  if SMOKE_OUT=$(bash ./scripts/smoke-test.sh "$IDLE"); then
    state HEALTH_CHECKING "smoke test đạt: $SMOKE_OUT sau $(( ($(date +%s%N) - ST0) / 1000000 )) ms"
  else
    abort "smoke test lỗi: $SMOKE_OUT trả lỗi trên app-$IDLE"
  fi
fi

# ---------- SWITCHING ----------
state SWITCHING "chuyển traffic từ app-$ACTIVE sang app-$IDLE"
./scripts/switch.sh "$IDLE" >> "$LOG_FILE" 2>&1 || abort "switch.sh thất bại"

# ---------- VERIFYING ----------
state VERIFYING "chờ cấu hình Nginx mới có hiệu lực"
T0=$(date +%s%N)
CONVERGED=0
for i in $(seq 1 50); do
  if curl -s --max-time 2 http://localhost/health | grep -q "\"color\":\"$IDLE\""; then
    CONVERGED=1; break
  fi
  sleep 0.1
done
if [ "$CONVERGED" != 1 ]; then
  ./scripts/switch.sh "$ACTIVE" >> "$LOG_FILE" 2>&1 || true
  abort "sau 5s traffic vẫn chưa chuyển sang app-$IDLE"
fi
state VERIFYING "cấu hình hội tụ sau $(( ($(date +%s%N) - T0) / 1000000 )) ms"

BAD=0
for i in $(seq 1 "$VERIFY_REQUESTS"); do
  B=$(curl -s --max-time 3 http://localhost/health || true)
  if ! echo "$B" | grep -q "\"color\":\"$IDLE\"" || ! echo "$B" | grep -q "\"version\":\"$EXPECTED\""; then
    BAD=$((BAD + 1))
    echo "  phản hồi không đạt: $B" >> "$LOG_FILE"
  fi
  sleep 0.2
done
if [ "$BAD" -gt 0 ]; then
  ./scripts/switch.sh "$ACTIVE" >> "$LOG_FILE" 2>&1 || true
  abort "$BAD/$VERIFY_REQUESTS request không về phiên bản mới, đã chuyển traffic lại app-$ACTIVE"
fi
state VERIFYING "$VERIFY_REQUESTS/$VERIFY_REQUESTS request đúng phiên bản $EXPECTED"

# ---------- MONITORING ----------
NEW_IP=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "app-$IDLE")
NEW_ADDR="$NEW_IP:3000"
MON_START=$(date +%s)
state MONITORING "theo dõi app-$IDLE ($NEW_ADDR) trong ${WATCH_SECONDS}s: lỗi ≤ ${MAX_ERROR_RATE}%, độ trễ TB ≤ ${MAX_AVG_LATENCY_MS} ms, health lỗi liên tiếp < ${HEALTH_FAIL_LIMIT}"
HFAIL=0
REASON=""
while [ $(( $(date +%s) - MON_START )) -lt "$WATCH_SECONDS" ]; do
  for i in $(seq 1 "$PROBES_PER_CHECK"); do
    curl -s -o /dev/null --max-time 5 http://localhost/api/tags || true
  done
  if docker exec nginx-proxy wget -qO- -T 3 "http://app-$IDLE:3000/health" >/dev/null 2>&1; then
    HFAIL=0
  else
    HFAIL=$((HFAIL + 1))
  fi
  read -r N E LAT <<< "$(metrics)"
  RATE=$(( N > 0 ? E * 100 / N : 0 ))
  state MONITORING "t=$(( $(date +%s) - MON_START ))s mẫu=$N lỗi=$E (${RATE}%) độ_trễ_TB=${LAT}ms health_lỗi=$HFAIL"

  if [ "$HFAIL" -ge "$HEALTH_FAIL_LIMIT" ]; then
    REASON="health check lỗi $HFAIL lần liên tiếp"; break
  fi
  if [ "$N" -ge "$MIN_SAMPLES" ] && [ "$RATE" -gt "$MAX_ERROR_RATE" ]; then
    REASON="tỷ lệ lỗi ${RATE}% vượt ngưỡng ${MAX_ERROR_RATE}%"; break
  fi
  if [ "$N" -ge "$MIN_SAMPLES" ] && [ "$LAT" -gt "$MAX_AVG_LATENCY_MS" ]; then
    REASON="độ trễ trung bình ${LAT} ms vượt ngưỡng ${MAX_AVG_LATENCY_MS} ms"; break
  fi
  sleep "$CHECK_INTERVAL"
done

if [ -n "$REASON" ]; then
  DETECT=$(( $(date +%s) - MON_START ))
  state ROLLING_BACK "$REASON (phát hiện sau ${DETECT}s), chuyển traffic về app-$ACTIVE"
  RB0=$(date +%s%N)
  ./scripts/switch.sh "$ACTIVE" >> "$LOG_FILE" 2>&1 || true
  state ROLLING_BACK "traffic đã về app-$ACTIVE sau $(( ($(date +%s%N) - RB0) / 1000000 )) ms"
  abort "rollback tự động: $REASON"
fi
state MONITORING "đạt tiêu chí sau ${WATCH_SECONDS}s"

# ---------- CLEANUP ----------
state CLEANUP "giữ app-$ACTIVE làm dự phòng; giữ thêm $KEEP_EXTRA phiên bản gần nhất để rollback"
IN_USE=$(grep -E '^(BLUE|GREEN)_TAG=' .env | cut -d= -f2 | sort -u)
N=0
# Chỉ dọn image cùng cấu hình CSDL với bản vừa triển khai (tag -mssql hoặc không), để image của cấu hình kia còn nguyên
if [[ "$NEW_TAG" == *-mssql ]]; then SAME=""; else SAME="-v"; fi
for T in $(docker images realworld-app --format '{{.Tag}}' | grep -v '<none>' | { grep $SAME -E -- '-mssql$' || true; } | sort -rV); do
  echo "$IN_USE" | grep -qx "$T" && continue
  N=$((N + 1))
  if [ "$N" -le "$KEEP_EXTRA" ]; then
    state CLEANUP "giữ lại realworld-app:$T"
  else
    docker rmi "realworld-app:$T" >/dev/null && state CLEANUP "đã xoá realworld-app:$T"
  fi
done
docker image prune -f >/dev/null

annotate completed "Hoàn tất $NEW_TAG trên app-$IDLE"
state COMPLETED "app-$IDLE ($NEW_TAG) đang phục vụ, tổng thời gian $(( $(date +%s) - START ))s"
