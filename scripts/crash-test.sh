#!/usr/bin/env bash
# Thử nghiệm sập máy chủ bất ngờ khi đang có người dùng.
#   ./scripts/crash-test.sh <nhãn> [nobackup]
# Có "nobackup": dừng luôn container dự phòng trước, giống triển khai thông thường chỉ có một container.
# Biến: VUS (mặc định 60), KILL_AT (giây thứ mấy thì tắt, mặc định 35), DOWN (số giây container nằm chết, mặc định 20)
set -euo pipefail
cd "$(dirname "$0")/.."
LABEL="${1:?thiếu nhãn, ví dụ sc-co-dp}"
MODE="${2:-}"
VUS="${VUS:-60}"; KILL_AT="${KILL_AT:-35}"; DOWN="${DOWN:-20}"
mkdir -p results

docker rm -f k6-crash >/dev/null 2>&1 || true
docker run -d --name k6-crash --user 0:0 --network app_datn-net \
  -v "$PWD/loadtest:/scripts:ro" -v "$PWD/results:/results" \
  -e BASE_URL=http://nginx-proxy -e VUS="$VUS" -e DURATION=1m -e K6_CSV_TIME_FORMAT=unix_milli \
  grafana/k6:2.3.0 run -q --out "csv=/results/$LABEL.csv" /scripts/k6-users.js >/dev/null
echo "$(date +%T) bắt đầu tải $VUS người dùng ($LABEL)"
sleep "$KILL_AT"

ACTIVE=$(grep -m1 -oE 'app-(blue|green)' nginx/conf.d/upstream.conf)
IDLE=$([ "$ACTIVE" = app-blue ] && echo app-green || echo app-blue)
if [ "$MODE" = nobackup ]; then
  docker stop "$IDLE" >/dev/null
  echo "$(date +%T) đã dừng container dự phòng $IDLE (mô phỏng chỉ có một container)"
fi
docker kill "$ACTIVE" >/dev/null
echo "$(date +%T) TẮT ĐỘT NGỘT container đang phục vụ: $ACTIVE"
sleep "$DOWN"

docker start "$ACTIVE" >/dev/null
[ "$MODE" = nobackup ] && docker start "$IDLE" >/dev/null
echo "$(date +%T) đã khởi động lại"
docker wait k6-crash >/dev/null; docker rm k6-crash >/dev/null
sleep 5
docker exec nginx-proxy nginx -s reload       # xoá bộ đếm lỗi, trả traffic về máy chính
echo "$(date +%T) xong, kết quả: results/$LABEL.csv"
