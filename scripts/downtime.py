#!/usr/bin/env python3
"""Phân tích kết quả k6 (CSV, K6_CSV_TIME_FORMAT=unix_milli).

Đợt gián đoạn = từ request thành công cuối cùng trước đợt lỗi đến request thành công
đầu tiên sau đợt lỗi. Giai đoạn suy giảm = từ trước lỗi đầu tiên đến sau lỗi cuối cùng,
gồm cả các request thành công xen kẽ.
Cách dùng: python3 scripts/downtime.py results/<file>.csv
"""
import csv
import sys
from collections import Counter
from datetime import datetime


def fmt(ms):
    return datetime.fromtimestamp(ms / 1000).strftime('%H:%M:%S.%f')[:-3]


def pct(sorted_vals, p):
    if not sorted_vals:
        return 0.0
    k = max(0, min(len(sorted_vals) - 1, round(p / 100 * (len(sorted_vals) - 1))))
    return sorted_vals[k]


reqs, durs = [], []
with open(sys.argv[1], newline='') as fh:
    for r in csv.DictReader(fh):
        if r['metric_name'] == 'http_reqs':
            reqs.append((int(float(r['timestamp'])), r['status'] or '0'))
        elif r['metric_name'] == 'http_req_duration':
            durs.append(float(r['metric_value']))

if not reqs:
    sys.exit('Không có dòng http_reqs trong file CSV')

reqs.sort()
ok = lambda s: s.startswith('2')
codes = Counter(s for _, s in reqs)
fails = [(t, s) for t, s in reqs if not ok(s)]
dur_s = sorted(durs)
span = (reqs[-1][0] - reqs[0][0]) / 1000

print(f'Thời gian chạy     : {fmt(reqs[0][0])} → {fmt(reqs[-1][0])} ({span:.1f} s)')
print(f'Tổng request       : {len(reqs)}  (≈ {len(reqs) / span:.1f} request/giây)' if span else f'Tổng request: {len(reqs)}')
print(f'Thành công / lỗi   : {len(reqs) - len(fails)} / {len(fails)}  ({len(fails) * 100 / len(reqs):.3f}% lỗi)')
print('Mã trạng thái      : ' + ', '.join(f'{k}×{v}' for k, v in sorted(codes.items())))
print(f'Độ trễ (ms)        : avg {sum(dur_s) / len(dur_s):.1f} | p50 {pct(dur_s, 50):.1f} | p95 {pct(dur_s, 95):.1f} | '
      f'p99 {pct(dur_s, 99):.1f} | max {dur_s[-1]:.1f}')

# Gom các đợt lỗi liên tiếp
windows, last_ok, cur = [], None, None
for t, s in reqs:
    if ok(s):
        if cur:
            cur['end_ok'] = t
            windows.append(cur)
            cur = None
        last_ok = t
    else:
        if not cur:
            cur = {'start_ok': last_ok, 'first_fail': t, 'n': 0}
        cur['n'] += 1
        cur['last_fail'] = t
if cur:
    cur['end_ok'] = None
    windows.append(cur)

if not windows:
    print('Khoảng gián đoạn   : 0 (không có request lỗi)')
else:
    print(f'Số đợt gián đoạn   : {len(windows)}')
    total, rows = 0, []
    for i, w in enumerate(windows, 1):
        a = w['start_ok'] if w['start_ok'] is not None else w['first_fail']
        b = w['end_ok'] if w['end_ok'] is not None else w['last_fail']
        total += b - a
        tail = '' if w['end_ok'] is not None else ' (chưa phục hồi khi kết thúc đo)'
        rows.append((b - a, f'  Đợt {i}: {fmt(a)} → {fmt(b)} = {b - a} ms, {w["n"]} request lỗi{tail}'))
    if len(rows) > 10:
        print('  (nhiều đợt, chỉ in 5 đợt dài nhất)')
        rows = sorted(rows, reverse=True)[:5]
    for _, line in rows:
        print(line)
    longest = max((w['end_ok'] or w['last_fail']) - (w['start_ok'] or w['first_fail']) for w in windows)
    print(f'Gián đoạn dài nhất : {longest} ms (liên tục không có request thành công) | tổng: {total} ms')
    # Giai đoạn suy giảm: từ request thành công cuối cùng trước lỗi đầu tiên
    # tới request thành công đầu tiên sau lỗi cuối cùng (có thể xen kẽ request thành công)
    a = windows[0]['start_ok'] if windows[0]['start_ok'] is not None else windows[0]['first_fail']
    b = windows[-1]['end_ok'] if windows[-1]['end_ok'] is not None else windows[-1]['last_fail']
    inside = [s for t, s in reqs if a < t < b]
    bad = sum(1 for s in inside if not ok(s))
    print(f'Giai đoạn suy giảm : {fmt(a)} → {fmt(b)} = {b - a} ms; trong giai đoạn này '
          f'{bad}/{len(inside)} request lỗi ({bad * 100 / max(1, len(inside)):.1f}%)')
    print('Lỗi theo từng giây :')
    for sec, n in sorted(Counter(fmt(t)[:8] for t, _ in fails).items()):
        print(f'  {sec}  {n}')