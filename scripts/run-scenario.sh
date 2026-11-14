#!/usr/bin/env bash
# Một lần đo: k6 tạo tải nền 50 request/giây, sau WARMUP giây thì chạy kịch bản triển khai.
# Cách dùng: ./scripts/run-scenario.sh <baseline|bluegreen> <tag> <nhãn>
#   ví dụ:   ./scripts/run-scenario.sh baseline v2.5.7 bl-truoc-1
# Biến tuỳ chọn: DURATION (mặc định 90s), WARMUP (mặc định 20)
set -uo pipefail
cd "$(dirname "$0")/.."

MODE="${1:?thiếu kịch bản: baseline hoặc bluegreen}"
TAG="${2:?thiếu tag image}"
LABEL="${3:?thiếu nhãn lần đo}"
DURATION="${DURATION:-90s}"
WARMUP="${WARMUP:-20}"
mkdir -p results
ts() { date '+%T.%3N'; }

docker run --rm --user 0:0 --network app_datn-net \
  -v "$PWD/loadtest:/scripts:ro" -v "$PWD/results:/results" \
  -e BASE_URL=http://nginx-proxy -e RATE=50 -e DURATION="$DURATION" \
  -e K6_CSV_TIME_FORMAT=unix_milli \
  grafana/k6:2.3.0 run --out "csv=/results/$LABEL.csv" /scripts/k6-deploy.js \
  > "results/$LABEL.k6.txt" 2>&1 &
K6=$!

sleep "$WARMUP"
echo "$(ts) bắt đầu kịch bản $MODE ($TAG)" | tee "results/$LABEL.events"
case "$MODE" in
  bluegreen) ./scripts/deploy.sh "$TAG"          > "results/$LABEL.deploy.txt" 2>&1 ;;
  baseline)  ./scripts/deploy-baseline.sh "$TAG" > "results/$LABEL.deploy.txt" 2>&1 ;;
  *) echo "Kịch bản không hợp lệ: $MODE"; kill "$K6"; exit 1 ;;
esac
RC=$?
echo "$(ts) kết thúc kịch bản (mã thoát $RC)" | tee -a "results/$LABEL.events"

echo "Đang chờ k6 chạy hết $DURATION ..."
wait "$K6"   # k6 trả mã khác 0 khi có request lỗi; vẫn phân tích bình thường
tail -3 "results/$LABEL.deploy.txt"
python3 scripts/downtime.py "results/$LABEL.csv"