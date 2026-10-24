#!/usr/bin/env bash
# Thành phần điều phối triển khai Blue-Green
set -euo pipefail
cd "$(dirname "$0")/.."

NEW_TAG="${1:?Cách dùng: ./scripts/deploy.sh <tag>, ví dụ v2.0.0}"
IMAGE="realworld-app:$NEW_TAG"
LOG_FILE="deploy/deploy.log"
HEALTH_TIMEOUT=90
VERIFY_REQUESTS=20
mkdir -p deploy

START=$(date +%s)
state() { echo "$(date '+%F %T') [$1] $2" | tee -a "$LOG_FILE"; }
fail()  { state FAILED "$1"; exit 1; }
trap 'fail "lỗi không mong đợi ở dòng $LINENO: $BASH_COMMAND"' ERR

# ---------- INIT ----------
ACTIVE=$(grep -m1 -oE 'app-(blue|green)' nginx/conf.d/upstream.conf | cut -d- -f2)
IDLE=$([ "$ACTIVE" = blue ] && echo green || echo blue)
IDLE_VAR="$(echo "$IDLE" | tr a-z A-Z)_TAG"
OLD_TAG=$(grep "^$IDLE_VAR=" .env | cut -d= -f2)
state INIT "active=$ACTIVE idle=$IDLE image=$IMAGE"

docker image inspect "$IMAGE" >/dev/null 2>&1 || fail "không tìm thấy image $IMAGE"
EXPECTED=$(docker image inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$IMAGE" \
           | grep '^APP_VERSION=' | cut -d= -f2)
[ -n "$EXPECTED" ] || fail "image $IMAGE không có APP_VERSION"

abort() {
  sed -i "s/^$IDLE_VAR=.*/$IDLE_VAR=$OLD_TAG/" .env
  docker compose up -d --no-deps "app-$IDLE" >/dev/null 2>&1 || true
  docker exec nginx-proxy nginx -s reload >/dev/null 2>&1 || true
  fail "$1 (đã khôi phục app-$IDLE về $OLD_TAG, app-$ACTIVE vẫn phục vụ)"
}

# ---------- DEPLOYING ----------
state DEPLOYING "khởi động app-$IDLE với $IMAGE (thay cho $OLD_TAG)"
sed -i "s/^$IDLE_VAR=.*/$IDLE_VAR=$NEW_TAG/" .env
docker compose up -d --no-deps --force-recreate "app-$IDLE" || abort "không khởi động được container"

# ---------- HEALTH_CHECKING ----------
state HEALTH_CHECKING "chờ app-$IDLE healthy (tối đa ${HEALTH_TIMEOUT}s)"
WAITED=0
while true; do
  S=$(docker inspect -f '{{.State.Health.Status}}' "app-$IDLE")
  [ "$S" = healthy ] && break
  [ "$S" = unhealthy ] && abort "app-$IDLE chuyển sang unhealthy"
  [ $WAITED -ge $HEALTH_TIMEOUT ] && abort "quá ${HEALTH_TIMEOUT}s chưa healthy"
  sleep 2; WAITED=$((WAITED + 2))
done
GOT=$(docker exec nginx-proxy wget -qO- "http://app-$IDLE:3000/health" \
      | grep -o '"version":"[^"]*"' | cut -d'"' -f4)
[ "$GOT" = "$EXPECTED" ] || abort "phiên bản trả về $GOT, mong đợi $EXPECTED"
state HEALTH_CHECKING "app-$IDLE healthy sau ${WAITED}s, phiên bản $GOT"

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
[ "$CONVERGED" = 1 ] || { ./scripts/switch.sh "$ACTIVE" >> "$LOG_FILE" 2>&1 || true; abort "sau 5s traffic vẫn chưa chuyển sang app-$IDLE"; }
state VERIFYING "cấu hình hội tụ sau $(( ($(date +%s%N) - T0) / 1000000 )) ms"

state VERIFYING "gửi $VERIFY_REQUESTS request kiểm tra qua Nginx"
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

# ---------- CLEANUP ----------
KEEP_EXTRA=2
state CLEANUP "giữ app-$ACTIVE làm dự phòng; giữ thêm $KEEP_EXTRA phiên bản gần nhất để rollback"
IN_USE=$(grep -E '^(BLUE|GREEN)_TAG=' .env | cut -d= -f2 | sort -u)
N=0
for T in $(docker images realworld-app --format '{{.Tag}}' | grep -v '<none>' | sort -rV); do
  echo "$IN_USE" | grep -qx "$T" && continue
  N=$((N + 1))
  if [ "$N" -le "$KEEP_EXTRA" ]; then
    state CLEANUP "giữ lại realworld-app:$T"
  else
    docker rmi "realworld-app:$T" >/dev/null && state CLEANUP "đã xoá realworld-app:$T"
  fi
done
docker image prune -f >/dev/null

state COMPLETED "app-$IDLE ($NEW_TAG) đang phục vụ, tổng thời gian $(( $(date +%s) - START ))s"