#!/usr/bin/env bash
# Rollback thủ công: chuyển traffic về phiên bản dự phòng
set -euo pipefail
cd "$(dirname "$0")/.."
LOG_FILE="deploy/deploy.log"
ACTIVE=$(grep -m1 -oE 'app-(blue|green)' nginx/conf.d/upstream.conf | cut -d- -f2)
STANDBY=$([ "$ACTIVE" = blue ] && echo green || echo blue)
TAG=$(grep "^$(echo "$STANDBY" | tr a-z A-Z)_TAG=" .env | cut -d= -f2)

echo "$(date '+%F %T') [ROLLBACK] thủ công: app-$ACTIVE → app-$STANDBY ($TAG)" | tee -a "$LOG_FILE"
T0=$(date +%s%N)
./scripts/switch.sh "$STANDBY"
echo "$(date '+%F %T') [ROLLBACK] hoàn tất sau $(( ($(date +%s%N) - T0) / 1000000 )) ms" | tee -a "$LOG_FILE"