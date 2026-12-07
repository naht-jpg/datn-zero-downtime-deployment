#!/usr/bin/env bash
# Đo và tạo sự cố mạng trên đường VPS → máy chủ CSDL (dùng cho cấu hình SQL Server trên Azure).
#   ./scripts/db-net.sh info              phân giải DNS tên máy chủ CSDL, cổng, địa chỉ IP công khai của VPS
#   ./scripts/db-net.sh rtt [N]           thời gian bắt tay TCP tới cổng CSDL, N lần (mặc định 20)
#   ./scripts/db-net.sh api [N] [màu]     độ trễ API đọc gọi thẳng vào container (không qua Nginx), N lần (mặc định 50)
#   sudo ./scripts/db-net.sh delay <ms>   thêm độ trễ cho gói tin đi tới cổng CSDL (tc netem, chỉ lọc cổng 1433)
#   sudo ./scripts/db-net.sh loss <%>     làm mất ngẫu nhiên gói tin đi tới CSDL
#   sudo ./scripts/db-net.sh block        chặn hẳn cổng CSDL (iptables, cả từ container lẫn từ host)
# Lọc theo cổng đích 1433 chứ không theo IP: tên máy chủ Azure SQL phân giải ra nhiều IP gateway khác nhau
# tuỳ lần truy vấn DNS, nên IP mà host thấy có thể khác IP mà container đang kết nối.
#   sudo ./scripts/db-net.sh clear        gỡ mọi sự cố đã tạo
# CSDL lấy theo DB_PROVIDER trong .env: sqlserver → MSSQL_HOST:1433, ngược lại → PostgreSQL 127.0.0.1:5432.
set -euo pipefail
cd "$(dirname "$0")/.."
env_get() { grep "^$1=" .env 2>/dev/null | head -1 | cut -d= -f2- || true; }
PROVIDER="${DB_PROVIDER:-$(env_get DB_PROVIDER)}"; PROVIDER="${PROVIDER:-postgresql}"
if [ "$PROVIDER" = sqlserver ]; then HOST=$(env_get MSSQL_HOST); PORT=1433; else HOST=127.0.0.1; PORT=5432; fi
[ -n "$HOST" ] || { echo "Thiếu MSSQL_HOST trong .env"; exit 1; }
IPS=$(getent ahostsv4 "$HOST" | awk '{print $1}' | sort -u)
IFACE=$(ip route get "$(echo "$IPS" | head -1)" | grep -oP 'dev \K\S+')

stats() {  # đọc các số (ms) từ stdin, in n, trung bình, p50, p95, lớn nhất
  sort -n | awk '{a[NR]=$1; s+=$1} END {if (!NR) {print "không có mẫu"; exit}
    printf "n=%d  TB=%.1f ms  p50=%.1f ms  p95=%.1f ms  max=%.1f ms\n", NR, s/NR, a[int(NR*0.5+0.5)], a[int(NR*0.95+0.5)], a[NR]}'
}

case "${1:-info}" in
  info)
    echo "CSDL: $PROVIDER  $HOST:$PORT"
    getent ahosts "$HOST" | awk '{print $1}' | sort -u | sed 's/^/  IP: /'
    [ "$PROVIDER" = sqlserver ] && { echo "  Chuỗi CNAME:"; (command -v dig >/dev/null && dig +short "$HOST" | sed 's/^/    /') || true; }
    if [ "$PROVIDER" = sqlserver ]; then
      echo "  10 lần phân giải DNS liên tiếp (IP gateway có thể thay đổi):"
      for _ in $(seq 10); do getent ahostsv4 "$HOST" | awk 'NR==1 {print $1}'; done | sort | uniq -c | sed 's/^/   /'
      echo "  Container app đang phân giải ra:"
      for C in app-blue app-green; do
        docker exec "$C" getent hosts "$HOST" 2>/dev/null | awk -v c="$C" '{print "    " c ": " $1}' || true
      done
      echo "  Kết nối TCP tới cổng 1433 đang mở trong container (IP gateway thực tế):"
      for C in app-blue app-green; do
        docker exec "$C" cat /proc/net/tcp 2>/dev/null | awk -v c="$C" '
          function hx(s,  i, v) { v = 0; for (i = 1; i <= 2; i++) v = v * 16 + index("0123456789ABCDEF", substr(s, i, 1)) - 1; return v }
          $3 ~ /:0599$/ && $4 == "01" {
          split($3, r, ":"); h = r[1]
          ip = hx(substr(h,7,2)) "." hx(substr(h,5,2)) "." hx(substr(h,3,2)) "." hx(substr(h,1,2))
          n[ip]++ } END { for (i in n) print "    " c ": " i " (" n[i] " kết nối)" }' || true
      done
    fi
    echo "Giao diện mạng ra CSDL: $IFACE"
    echo "IP công khai của VPS (phải có trong tường lửa Azure SQL): $(curl -4 -s -m 5 ifconfig.me || echo '?')"
    ;;
  rtt)
    N="${2:-20}"; IP=$(echo "$IPS" | head -1)
    echo "Bắt tay TCP tới $HOST ($IP):$PORT, $N lần"
    for _ in $(seq "$N"); do
      T0=$(date +%s%N)
      if timeout 5 bash -c "exec 3<>/dev/tcp/$IP/$PORT" 2>/dev/null; then awk -v a="$T0" -v b="$(date +%s%N)" 'BEGIN {printf "%.2f\n", (b - a) / 1e6}'
      else echo "lỗi kết nối" >&2; fi
      sleep 0.2
    done | stats
    ;;
  api)
    N="${2:-50}"; COLOR="${3:-$(grep -m1 -oE 'app-(blue|green)' nginx/conf.d/upstream.conf | cut -d- -f2)}"
    PORT_APP=$([ "$COLOR" = blue ] && echo 3001 || echo 3002)
    for P in "/api/articles?limit=10" "/api/tags"; do
      printf '%-24s ' "$P"
      for _ in $(seq "$N"); do
        curl -s -o /dev/null -m 10 -w '%{time_total}\n' "http://127.0.0.1:$PORT_APP$P" | awk '{printf "%.2f\n", $1*1000}'
      done | stats
    done
    ;;
  delay|loss)
    [ "$(id -u)" = 0 ] || { echo "Cần chạy bằng sudo"; exit 1; }
    [ "$PROVIDER" = sqlserver ] || { echo "Chỉ dùng cho CSDL ở xa (DB_PROVIDER=sqlserver)"; exit 1; }
    V="${2:?thiếu giá trị, ví dụ: delay 100 hoặc loss 5}"
    NETEM=$([ "$1" = delay ] && echo "delay ${V}ms" || echo "loss ${V}%")
    tc qdisc del dev "$IFACE" root 2>/dev/null || true
    # Hàng đợi prio 3 băng; chỉ gói tin TCP tới cổng CSDL vào băng 3 có netem, lưu lượng khác (SSH, web) không bị ảnh hưởng
    tc qdisc add dev "$IFACE" root handle 1: prio
    tc qdisc add dev "$IFACE" parent 1:3 handle 30: netem $NETEM
    tc filter add dev "$IFACE" protocol ip parent 1:0 prio 3 u32 \
      match ip protocol 6 0xff match ip dport "$PORT" 0xffff flowid 1:3
    echo "Đã thêm '$NETEM' cho gói tin TCP từ $IFACE tới cổng $PORT"
    ;;
  block)
    [ "$(id -u)" = 0 ] || { echo "Cần chạy bằng sudo"; exit 1; }
    [ "$PROVIDER" = sqlserver ] || { echo "Chỉ dùng cho CSDL ở xa (DB_PROVIDER=sqlserver)"; exit 1; }
    iptables -I DOCKER-USER -p tcp --dport "$PORT" -j REJECT --reject-with tcp-reset -m comment --comment datn-dbnet
    iptables -I OUTPUT      -p tcp --dport "$PORT" -j REJECT --reject-with tcp-reset -m comment --comment datn-dbnet
    echo "Đã chặn mọi kết nối TCP tới cổng $PORT (cả từ container lẫn từ host)"
    ;;
  clear)
    [ "$(id -u)" = 0 ] || { echo "Cần chạy bằng sudo"; exit 1; }
    tc qdisc del dev "$IFACE" root 2>/dev/null || true
    for CH in DOCKER-USER OUTPUT; do
      while iptables -S "$CH" | grep -q datn-dbnet; do
        iptables $(iptables -S "$CH" | grep -m1 datn-dbnet | sed 's/^-A/-D/')
      done
    done
    echo "Đã gỡ mọi sự cố mạng tới CSDL"
    ;;
  *) sed -n 2,10p "$0"; exit 1 ;;
esac
