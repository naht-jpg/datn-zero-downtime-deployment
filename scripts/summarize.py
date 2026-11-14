#!/usr/bin/env python3
"""Tổng hợp nhiều lần đo k6 (CSV) thành bảng so sánh theo nhóm kịch bản.

Nhóm = phần nhãn trước dấu '-' cuối cùng: bl-truoc-1, bl-truoc-2 → nhóm "bl-truoc".
Cách dùng: python3 scripts/summarize.py results/bl-truoc-*.csv results/bg-*.csv
"""
import csv
import os
import statistics
import sys
from collections import defaultdict


def analyse(path):
    reqs, durs = [], []
    with open(path, newline='') as fh:
        for r in csv.DictReader(fh):
            if r['metric_name'] == 'http_reqs':
                reqs.append((int(float(r['timestamp'])), (r['status'] or '0').startswith('2')))
            elif r['metric_name'] == 'http_req_duration':
                durs.append(float(r['metric_value']))
    reqs.sort()
    durs.sort()
    fails = sum(1 for _, ok in reqs if not ok)
    # các đợt lỗi liên tiếp: từ request thành công trước đó tới request thành công kế tiếp
    windows, last_ok, start = [], None, None
    for t, ok in reqs:
        if ok:
            if start is not None:
                windows.append((start, t))
                start = None
            last_ok = t
        elif start is None:
            start = last_ok if last_ok is not None else t
    if start is not None:
        windows.append((start, reqs[-1][0]))
    longest = max((b - a for a, b in windows), default=0)
    degraded = (windows[-1][1] - windows[0][0]) if windows else 0
    q = lambda p: durs[min(len(durs) - 1, round(p / 100 * (len(durs) - 1)))] if durs else 0
    return {'req': len(reqs), 'fail': fails, 'longest': longest, 'degraded': degraded,
            'p95': q(95), 'p99': q(99), 'max': durs[-1] if durs else 0}


rows = []
for path in sys.argv[1:]:
    label = os.path.splitext(os.path.basename(path))[0]
    rows.append((label.rsplit('-', 1)[0], label, analyse(path)))

cols = ['req', 'fail', 'longest', 'degraded', 'p95', 'p99', 'max']
head = f"{'Lần đo':<16}{'Request':>9}{'Lỗi':>7}{'Dài nhất':>11}{'Suy giảm':>11}{'p95':>8}{'p99':>8}{'max':>9}"
fmt = lambda m: (f"{m['req']:>9.0f}{m['fail']:>7.0f}{m['longest']:>9.0f}ms{m['degraded']:>9.0f}ms"
                 f"{m['p95']:>8.1f}{m['p99']:>8.1f}{m['max']:>9.1f}")
print('Đơn vị độ trễ: ms. "Dài nhất" = đợt mất dịch vụ liên tục dài nhất; "Suy giảm" = từ lỗi đầu tới lỗi cuối.\n')
print(head)
groups = defaultdict(list)
for g, label, m in rows:
    print(f'{label:<16}' + fmt(m))
    groups[g].append(m)

print('\nTỔNG HỢP THEO NHÓM (trung bình | nhỏ nhất – lớn nhất)')
for g, ms in groups.items():
    print(f'\n{g}  ({len(ms)} lần)')
    for c in cols:
        vals = [m[c] for m in ms]
        print(f'  {c:<9}: {statistics.mean(vals):>9.1f} | {min(vals):.1f} – {max(vals):.1f}')