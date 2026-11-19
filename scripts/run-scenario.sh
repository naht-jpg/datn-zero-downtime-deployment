#!/usr/bin/env bash
# Một lần đo: k6 tạo tải nền 50 request/giây, sau WARMUP giây thì chạy kịch bản.
# Cách dùng: ./scripts/run-scenario.sh <baseline|bluegreen|rollback|canary> <tag> <nhãn>
#   ví dụ:   ./scripts/run-scenario.sh bluegreen v2.6.1 tb-5xx-1
# Biến tuỳ chọn:
#   DURATION (mặc định 90s), WARMUP (mặc định 20)
#   FAULT_MODE, FAULT_PATH, FAULT_DELAY_MS: chèn lỗi vào phiên bản mới (deploy.sh, deploy-baseline.sh tự gắn cho đúng màu)
#   PROXY=traefik: k6 gửi request qua Traefik thay vì Nginx
#   CANARY_STEPS, STEP_SECONDS, FINAL_WATCH: truyền cho canary.sh
#   STOP_NEW_AFTER=<giây>: dừng container mới sau khi deploy.sh vào bước MONITORING được bấy nhiêu giây
#   RATE (mặc định 50): số request mỗi giây của k6
#   UI=1: chạy thêm người dùng mô phỏng trên giao diện (image datn-uitest), ghi results/<nhãn>.ui.csv
#   UI_USERS (mặc định 2): số người dùng mô phỏng
#   LOAD=users: thay tải 50 request/giây bằng VUS người dùng thật (loadtest/k6-users.js, cần nạp dữ liệu bằng scripts/seed.sh trước)
#   VUS (mặc định 100), THINK_S (mặc định 2), SEED_USERS (mặc định 200): truyền cho k6-users.js
set -uo pipefail
cd "$(dirname "$0")/.."

MODE="${1:?thiếu kịch bản: baseline, bluegreen, rollback hoặc canary}"
TAG="${2:?thiếu tag image}"
LABEL="${3:?thiếu nhãn lần đo}"
DURATION="${DURATION:-90s}"
WARMUP="${WARMUP:-20}"
RATE="${RATE:-50}"
case "${PROXY:-nginx}" in
  traefik) BASE_URL=http://traefik-proxy ;;
  *)       BASE_URL=http://nginx-proxy ;;
esac
mkdir -p results
ts() { date '+%T.%3N'; }
DEPLOY_LOG="results/$LABEL.deploy.txt"
: > "$DEPLOY_LOG"

K6_SCRIPT=k6-deploy.js
[ "${LOAD:-}" = users ] && K6_SCRIPT=k6-users.js
docker run --rm --user 0:0 --network app_datn-net \
  -v "$PWD/loadtest:/scripts:ro" -v "$PWD/results:/results" \
  -e BASE_URL="$BASE_URL" -e RATE="$RATE" -e DURATION="$DURATION" \
  -e VUS="${VUS:-100}" -e THINK_S="${THINK_S:-2}" -e SEED_USERS="${SEED_USERS:-200}" \
  -e K6_CSV_TIME_FORMAT=unix_milli \
  grafana/k6:2.3.0 run --out "csv=/results/$LABEL.csv" "/scripts/$K6_SCRIPT" \
  > "results/$LABEL.k6.txt" 2>&1 &
K6=$!

if [ "${UI:-0}" = 1 ]; then
  # Đổi DURATION (90s, 2m) ra giây cho script Playwright
  case "$DURATION" in
    *m) UI_SECONDS=$(( ${DURATION%m} * 60 )) ;;
    *s) UI_SECONDS=${DURATION%s} ;;
    *)  UI_SECONDS=$DURATION ;;
  esac
  docker run --rm --user 0:0 --network app_datn-net --shm-size=512m --memory=1g \
    -v "$PWD/results:/results" \
    -e BASE_URL="$BASE_URL" -e DURATION_S="$UI_SECONDS" -e USERS="${UI_USERS:-2}" \
    -e OUT="/results/$LABEL.ui.csv" \
    datn-uitest > "results/$LABEL.ui.txt" 2>&1 &
fi

sleep "$WARMUP"
echo "$(ts) bắt đầu kịch bản $MODE ($TAG, qua ${PROXY:-nginx})${FAULT_MODE:+, chèn lỗi $FAULT_MODE}" | tee "results/$LABEL.events"

if [ -n "${STOP_NEW_AFTER:-}" ]; then
  (
    L=""
    for _ in $(seq 1 600); do
      L=$(grep -m1 -oE '\[MONITORING\] theo dõi app-(blue|green)' "$DEPLOY_LOG" 2>/dev/null) && break
      sleep 0.2
    done
    NEW="${L##* }"
    [ -n "$NEW" ] || exit 0
    sleep "$STOP_NEW_AFTER"
    echo "$(ts) dừng $NEW (mô phỏng phiên bản mới ngừng hoạt động)" | tee -a "results/$LABEL.events"
    docker stop "$NEW" >/dev/null
  ) &
fi

case "$MODE" in
  bluegreen) ./scripts/deploy.sh "$TAG"          > "$DEPLOY_LOG" 2>&1 ;;
  baseline)  ./scripts/deploy-baseline.sh "$TAG" > "$DEPLOY_LOG" 2>&1 ;;
  rollback)  ./scripts/rollback.sh               > "$DEPLOY_LOG" 2>&1 ;;
  canary)    ./scripts/canary.sh "$TAG"         > "$DEPLOY_LOG" 2>&1 ;;
  *) echo "Kịch bản không hợp lệ: $MODE"; kill "$K6"; exit 1 ;;
esac
RC=$?
echo "$(ts) kết thúc kịch bản (mã thoát $RC)" | tee -a "results/$LABEL.events"

echo "Đang chờ k6 chạy hết $DURATION ..."
wait "$K6"
wait 2>/dev/null
tail -3 "$DEPLOY_LOG"
python3 scripts/downtime.py "results/$LABEL.csv"
if [ "${LOAD:-}" = users ]; then
  echo
  echo "=== Tác động tới người dùng ==="
  python3 scripts/impact.py "results/$LABEL.csv" | sed -n '3,4p;6,7p'
fi
if [ "${UI:-0}" = 1 ]; then
  echo
  echo "=== Người dùng mô phỏng trên giao diện ==="
  tail -2 "results/$LABEL.ui.txt"
  python3 scripts/uisummary.py "results/$LABEL.ui.csv" | sed -n '1,4p'
fi
