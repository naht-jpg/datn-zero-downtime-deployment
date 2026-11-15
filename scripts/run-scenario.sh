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
set -uo pipefail
cd "$(dirname "$0")/.."

MODE="${1:?thiếu kịch bản: baseline, bluegreen, rollback hoặc canary}"
TAG="${2:?thiếu tag image}"
LABEL="${3:?thiếu nhãn lần đo}"
DURATION="${DURATION:-90s}"
WARMUP="${WARMUP:-20}"
case "${PROXY:-nginx}" in
  traefik) BASE_URL=http://traefik-proxy ;;
  *)       BASE_URL=http://nginx-proxy ;;
esac
mkdir -p results
ts() { date '+%T.%3N'; }
DEPLOY_LOG="results/$LABEL.deploy.txt"
: > "$DEPLOY_LOG"

docker run --rm --user 0:0 --network app_datn-net \
  -v "$PWD/loadtest:/scripts:ro" -v "$PWD/results:/results" \
  -e BASE_URL="$BASE_URL" -e RATE=50 -e DURATION="$DURATION" \
  -e K6_CSV_TIME_FORMAT=unix_milli \
  grafana/k6:2.3.0 run --out "csv=/results/$LABEL.csv" /scripts/k6-deploy.js \
  > "results/$LABEL.k6.txt" 2>&1 &
K6=$!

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