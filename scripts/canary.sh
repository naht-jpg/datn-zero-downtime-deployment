#!/usr/bin/env bash
# Triển khai Canary qua Traefik: chuyển dần lưu lượng sang phiên bản mới theo trọng số,
# theo dõi lỗi 5xx, độ trễ và health check ở từng bước, rollback tự động khi vượt ngưỡng.
# CANARY_STEPS="100" cho kết quả tương đương Blue-Green (chuyển toàn bộ một lần).
# Cách dùng: ./scripts/canary.sh <tag>
#            ./scripts/canary.sh --sync   (chỉ ghi cấu hình Traefik theo màu Nginx đang phục vụ rồi thoát)
# Biến tuỳ chọn: CANARY_STEPS (mặc định "10 25 50 100"), STEP_SECONDS (15), FINAL_WATCH (30),
#                FAULT_MODE, FAULT_PATH, FAULT_DELAY_MS (chèn lỗi vào phiên bản mới), SMOKE_TEST (1)
set -euo pipefail
cd "$(dirname "$0")/.."

NEW_TAG="${1:?Cách dùng: ./scripts/canary.sh <tag>, ví dụ v2.6.1}"
SYNC=0; [ "$NEW_TAG" = "--sync" ] && SYNC=1
IMAGE="realworld-app:$NEW_TAG"
LOG_FILE="deploy/canary.log"
DYN="traefik/dynamic/app.yml"
TMP="traefik/.app.yml.tmp"            # cùng ổ đĩa với DYN để mv là thao tác nguyên tử
METRICS="http://127.0.0.1:8082/metrics"
PROBE="http://127.0.0.1:8081/health"

STEPS="${CANARY_STEPS:-10 25 50 100}"
STEP_SECONDS="${STEP_SECONDS:-15}"
FINAL_WATCH="${FINAL_WATCH:-30}"
SMOKE_TEST="${SMOKE_TEST:-1}"   # 1: gọi thử các API chính của bản mới trước khi nhận lưu lượng (0: tắt)
HEALTH_TIMEOUT=90
CHECK_INTERVAL=5
MIN_SAMPLES=5
MAX_ERROR_RATE=5
MAX_AVG_LATENCY_MS=1000
HEALTH_FAIL_LIMIT=3

mkdir -p deploy
START=$(date +%s)
state() { echo "$(date '+%F %T') [$1] $2" | tee -a "$LOG_FILE"; }
fail()  { state FAILED "$1"; exit 1; }
trap 'fail "lỗi không mong đợi ở dòng $LINENO: $BASH_COMMAND"' ERR

# Ghi cấu hình động: $1 = trọng số app-blue, $2 = trọng số app-green (dịch vụ trọng số 0 không đưa vào danh sách)
write_weights() {
  local list=""
  if [ "$1" -gt 0 ]; then list+=$'\n'"          - name: app-blue"$'\n'"            weight: $1"; fi
  if [ "$2" -gt 0 ]; then list+=$'\n'"          - name: app-green"$'\n'"            weight: $2"; fi
  cat > "$TMP" <<EOF
# Sinh tự động bởi scripts/canary.sh - blue=$1, green=$2
http:
  routers:
    app:
      entryPoints: [web]
      rule: "PathPrefix(\`/\`) && !Path(\`/metrics\`)"
      service: app
      middlewares: [retry]
  middlewares:
    retry:
      retry:
        attempts: 2
        initialInterval: 50ms
  services:
    app:
      weighted:
        healthCheck: {}
        services:${list}
    app-blue:
      loadBalancer:
        servers:
          - url: "http://app-blue:3000"
        healthCheck:
          path: /health
          interval: 2s
          timeout: 1s
    app-green:
      loadBalancer:
        servers:
          - url: "http://app-green:3000"
        healthCheck:
          path: /health
          interval: 2s
          timeout: 1s
EOF
  mv "$TMP" "$DYN"
}
weights_for() {   # $1 = màu nhận lưu lượng mới, $2 = phần trăm → in "blue green"
  if [ "$1" = blue ]; then echo "$2 $((100 - $2))"; else echo "$((100 - $2)) $2"; fi
}
# Thống kê của một dịch vụ từ /metrics của Traefik: "<số request> <số 5xx> <tổng thời gian (s)>"
svc_stats() {
  curl -s --max-time 2 "$METRICS" | awk -v s="service=\"app-$1@file\"" '
    index($0, s) && /^traefik_service_requests_total/ { n += $NF; if ($0 ~ /code="5[0-9][0-9]"/) e += $NF }
    index($0, s) && /^traefik_service_request_duration_seconds_sum/ { t += $NF }
    END { printf "%d %d %.6f\n", n, e, t }'
}
# Chờ tới khi 5 request liên tiếp qua Traefik đều về màu $1, in số ms
wait_color() {
  local t0 ok=0; t0=$(date +%s%N)
  for _ in $(seq 1 200); do
    if curl -s --max-time 1 "$PROBE" | grep -q "\"color\":\"$1\""; then ok=$((ok + 1)); else ok=0; fi
    [ "$ok" -ge 5 ] && break
    sleep 0.05
  done
  echo $(( ($(date +%s%N) - t0) / 1000000 ))
}

# ---------- INIT: màu ổn định lấy theo Nginx (nơi người dùng thật đi qua) để hai proxy luôn nhất quán
ACTIVE=$(grep -m1 -oE 'app-(blue|green)' nginx/conf.d/upstream.conf | cut -d- -f2)
IDLE=$([ "$ACTIVE" = blue ] && echo green || echo blue)
IDLE_UP=$(echo "$IDLE" | tr a-z A-Z)
IDLE_VAR="${IDLE_UP}_TAG"
OLD_TAG=$(grep "^$IDLE_VAR=" .env | cut -d= -f2)
if [ "$SYNC" = 1 ]; then
  read -r WB WG <<< "$(weights_for "$IDLE" 0)"
  write_weights "$WB" "$WG"
  echo "Đã ghi $DYN: 100% lưu lượng Traefik về app-$ACTIVE (blue=$WB, green=$WG)"
  exit 0
fi
state INIT "ổn định=app-$ACTIVE, canary=app-$IDLE, image=$IMAGE, các bước: $STEPS"
docker image inspect "$IMAGE" >/dev/null 2>&1 || fail "không tìm thấy image $IMAGE"
EXPECTED=$(docker image inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$IMAGE" | grep '^APP_VERSION=' | cut -d= -f2 || true)
read -r WB WG <<< "$(weights_for "$IDLE" 0)"
write_weights "$WB" "$WG"
sleep 1

abort() {
  sed -i "s/^$IDLE_VAR=.*/$IDLE_VAR=$OLD_TAG/" .env
  env -u BLUE_FAULT_MODE -u GREEN_FAULT_MODE -u BLUE_FAULT_PATH -u GREEN_FAULT_PATH \
      -u BLUE_FAULT_DELAY_MS -u GREEN_FAULT_DELAY_MS \
    docker compose up -d --no-deps --force-recreate "app-$IDLE" >/dev/null 2>&1 || true
  fail "$1 (đã khôi phục app-$IDLE về $OLD_TAG, app-$ACTIVE đang phục vụ)"
}
rollback() {   # $1 = lý do
  local detect=$(( $(date +%s) - CANARY_START ))
  state ROLLING_BACK "$1 (phát hiện sau ${detect}s), chuyển lưu lượng về app-$ACTIVE"
  read -r WB WG <<< "$(weights_for "$IDLE" 0)"
  write_weights "$WB" "$WG"
  state ROLLING_BACK "traffic đã về app-$ACTIVE sau $(wait_color "$ACTIVE") ms"
  abort "rollback tự động: $1"
}

# ---------- DEPLOYING
FAULT_ENV=()
if [ -n "${FAULT_MODE:-}" ];     then FAULT_ENV+=("${IDLE_UP}_FAULT_MODE=$FAULT_MODE"); fi
if [ -n "${FAULT_PATH:-}" ];     then FAULT_ENV+=("${IDLE_UP}_FAULT_PATH=$FAULT_PATH"); fi
if [ -n "${FAULT_DELAY_MS:-}" ]; then FAULT_ENV+=("${IDLE_UP}_FAULT_DELAY_MS=$FAULT_DELAY_MS"); fi
state DEPLOYING "khởi động app-$IDLE với $IMAGE (thay cho $OLD_TAG)${FAULT_ENV:+; chế độ thí nghiệm: ${FAULT_ENV[*]}}"
sed -i "s/^$IDLE_VAR=.*/$IDLE_VAR=$NEW_TAG/" .env
env "${FAULT_ENV[@]}" docker compose up -d --no-deps --force-recreate "app-$IDLE" || abort "không khởi động được container"

# ---------- HEALTH_CHECKING
WAITED=0
while true; do
  S=$(docker inspect -f '{{.State.Health.Status}}' "app-$IDLE")
  [ "$S" = healthy ] && break
  [ "$S" = unhealthy ] && abort "app-$IDLE chuyển sang unhealthy"
  [ "$WAITED" -ge "$HEALTH_TIMEOUT" ] && abort "quá ${HEALTH_TIMEOUT}s chưa healthy"
  sleep 2; WAITED=$((WAITED + 2))
done
GOT=$(docker exec nginx-proxy wget -qO- "http://app-$IDLE:3000/health" 2>/dev/null | grep -o '"version":"[^"]*"' | cut -d'"' -f4 || true)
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

# ---------- CANARY: từng bước trọng số
CANARY_START=$(date +%s)
for W in $STEPS; do
  read -r WB WG <<< "$(weights_for "$IDLE" "$W")"
  write_weights "$WB" "$WG"
  DUR=$STEP_SECONDS; [ "$W" -ge 100 ] && DUR=$FINAL_WATCH
  state CANARY "chuyển ${W}% lưu lượng sang app-$IDLE (blue=$WB, green=$WG), theo dõi ${DUR}s"
  sleep 1                                    # chờ Traefik nạp cấu hình mới
  read -r N0 E0 T0 <<< "$(svc_stats "$IDLE")"
  read -r M0 _ _   <<< "$(svc_stats "$ACTIVE")"
  HFAIL=0; t=0
  while [ "$t" -lt "$DUR" ]; do
    sleep "$CHECK_INTERVAL"; t=$((t + CHECK_INTERVAL))
    read -r N1 E1 T1 <<< "$(svc_stats "$IDLE")"
    read -r M1 _ _   <<< "$(svc_stats "$ACTIVE")"
    N=$((N1 - N0)); E=$((E1 - E0)); M=$((M1 - M0))
    LAT=$(awk -v a="$T0" -v b="$T1" -v n="$N" 'BEGIN { printf "%d", n ? (b - a) / n * 1000 : 0 }')
    RATE=$(( N > 0 ? E * 100 / N : 0 ))
    SHARE=$(( N + M > 0 ? N * 100 / (N + M) : 0 ))
    if docker exec nginx-proxy wget -qO- -T 3 "http://app-$IDLE:3000/health" >/dev/null 2>&1; then HFAIL=0; else HFAIL=$((HFAIL + 1)); fi
    state CANARY "w=${W}% t=${t}s mẫu=$N (tỷ lệ thực ${SHARE}%) lỗi=$E (${RATE}%) độ_trễ_TB=${LAT}ms health_lỗi=$HFAIL"
    if [ "$HFAIL" -ge "$HEALTH_FAIL_LIMIT" ]; then rollback "health check lỗi $HFAIL lần liên tiếp ở bước ${W}%"; fi
    if [ "$N" -ge "$MIN_SAMPLES" ] && [ "$RATE" -gt "$MAX_ERROR_RATE" ]; then rollback "tỷ lệ lỗi ${RATE}% vượt ngưỡng ${MAX_ERROR_RATE}% ở bước ${W}%"; fi
    if [ "$N" -ge "$MIN_SAMPLES" ] && [ "$LAT" -gt "$MAX_AVG_LATENCY_MS" ]; then rollback "độ trễ trung bình ${LAT} ms vượt ngưỡng ${MAX_AVG_LATENCY_MS} ms ở bước ${W}%"; fi
  done
done

# ---------- Hoàn tất: đồng bộ Nginx sang màu mới để hai proxy nhất quán
./scripts/switch.sh "$IDLE" >> "$LOG_FILE" 2>&1 || state CANARY "cảnh báo: không chuyển được Nginx sang app-$IDLE"
state COMPLETED "app-$IDLE ($NEW_TAG) nhận 100% lưu lượng trên Traefik và Nginx, tổng thời gian $(( $(date +%s) - START ))s"