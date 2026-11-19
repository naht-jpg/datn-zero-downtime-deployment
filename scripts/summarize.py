#!/usr/bin/env python3
"""Tổng hợp nhiều lần đo k6 (CSV) thành bảng so sánh theo nhóm kịch bản.

Nhóm = phần nhãn trước dấu '-' cuối cùng: tb-5xx-1, tb-5xx-2 → nhóm "tb-5xx".
Nếu có file <nhãn>.deploy.txt cạnh file CSV, in thêm bảng kết quả triển khai
(hoàn tất hay huỷ, dừng ở bước nào, thời gian phát hiện, thời gian đưa traffic về bản cũ).
Cách dùng: python3 scripts/summarize.py results/tb-*.csv
"""
import csv
import os
import re
import statistics
import sys
from collections import defaultdict
from datetime import datetime

SLOW_MS = 1000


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
    q = lambda p: durs[min(len(durs) - 1, round(p / 100 * (len(durs) - 1)))] if durs else 0
    return {'req': len(reqs), 'fail': fails,
            'longest': max((b - a for a, b in windows), default=0),
            'degraded': (windows[-1][1] - windows[0][0]) if windows else 0,
            'slow': sum(1 for x in durs if x > SLOW_MS),
            'p95': q(95), 'p99': q(99), 'max': durs[-1] if durs else 0}


STATES = ['INIT', 'MIGRATING', 'DEPLOYING', 'HEALTH_CHECKING', 'SWITCHING', 'VERIFYING', 'MONITORING', 'CANARY', 'ROLLING_BACK']
LINE = re.compile(r'^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) \[([A-Z_]+)\] (.*)$')


def deploy_outcome(path):
    """Đọc nhật ký deploy.sh hoặc rollback.sh. Trả None nếu không có."""
    if not os.path.exists(path):
        return None
    text = open(path, encoding='utf-8', errors='replace').read()
    ev = [(datetime.strptime(m.group(1), '%Y-%m-%d %H:%M:%S'), m.group(2), m.group(3))
          for m in map(LINE.match, text.splitlines()) if m]
    out = {'kq': '?', 'buoc': '', 'phat_hien': '', 've_ban_cu': '', 'tong': ''}
    m = re.search(r'ROLLBACK\] thủ công.*?(\d+) ?ms', text) or re.search(r'rollback.*?(\d+) ?ms', text, re.I)
    if not ev:
        if '[BASELINE]' in text:
            out['kq'] = 'BASELINE'
        elif m:
            out.update(kq='ROLLBACK THỦ CÔNG', ve_ban_cu=m.group(1))
        return out
    rb = re.search(r'\[ROLLBACK\] hoàn tất sau (\d+) ?ms', text)
    if rb and not any(e[1] in ('COMPLETED', 'FAILED') for e in ev):
        out.update(kq='ROLLBACK THỦ CÔNG', ve_ban_cu=rb.group(1))
        return out
    final = next((e for e in ev if e[1] in ('COMPLETED', 'FAILED')), None)
    if final:
        out['kq'] = 'HOÀN TẤT' if final[1] == 'COMPLETED' else 'HUỶ'
        out['tong'] = str(int((final[0] - ev[0][0]).total_seconds()))
        if final[1] == 'FAILED':
            before = [e[1] for e in ev if e[0] <= final[0] and e[1] in STATES and e[1] != 'ROLLING_BACK']
            out['buoc'] = before[-1] if before else ''
    m = re.search(r'phát hiện sau (\d+)s', text)
    if m:
        out['phat_hien'] = m.group(1)
    m = re.search(r'traffic đã về app-\w+ sau (\d+) ms', text)
    if m:
        out['ve_ban_cu'] = m.group(1)
    return out


rows = []
for path in sys.argv[1:]:
    label = os.path.splitext(os.path.basename(path))[0]
    dep = deploy_outcome(os.path.join(os.path.dirname(path), label + '.deploy.txt'))
    rows.append((label.rsplit('-', 1)[0], label, analyse(path), dep))

print(f'Đơn vị: ms. "Dài nhất" = đợt mất dịch vụ liên tục dài nhất; "Suy giảm" = từ lỗi đầu tới lỗi cuối; '
      f'"Chậm" = số request trên {SLOW_MS} ms.\n')
print(f"{'Lần đo':<18}{'Request':>8}{'Lỗi':>6}{'Dài nhất':>10}{'Suy giảm':>10}{'Chậm':>6}{'p95':>8}{'p99':>8}{'max':>8}")
groups = defaultdict(list)
for g, label, m, _ in rows:
    print(f"{label:<18}{m['req']:>8}{m['fail']:>6}{m['longest']:>10}{m['degraded']:>10}{m['slow']:>6}"
          f"{m['p95']:>8.1f}{m['p99']:>8.1f}{m['max']:>8.1f}")
    groups[g].append(m)

if any(d for *_, d in rows):
    print(f"\n{'Lần đo':<18}{'Kết quả':<19}{'Dừng ở bước':<17}{'Phát hiện (s)':>14}{'Về bản cũ (ms)':>16}{'Tổng (s)':>10}")
    for _, label, _, d in rows:
        if d:
            print(f"{label:<18}{d['kq']:<19}{d['buoc']:<17}{d['phat_hien']:>14}{d['ve_ban_cu']:>16}{d['tong']:>10}")

print('\nTỔNG HỢP THEO NHÓM (trung bình | nhỏ nhất – lớn nhất)')
for g, ms in groups.items():
    print(f'\n{g}  ({len(ms)} lần)')
    for c in ['req', 'fail', 'longest', 'degraded', 'slow', 'p95', 'p99', 'max']:
        vals = [m[c] for m in ms]
        print(f'  {c:<9}: {statistics.mean(vals):>9.1f} | {min(vals):.1f} – {max(vals):.1f}')