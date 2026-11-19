#!/usr/bin/env python3
"""Tổng hợp kết quả đo hành trình người dùng (Playwright) từ các file results/<nhãn>.ui.csv.

Cách dùng: python3 scripts/uisummary.py results/ui-bl-[0-9].ui.csv results/ui-bg-[0-9].ui.csv ...
Bước "dang_nhap" là bước chuẩn bị trước kịch bản nên không tính.
"""
import csv, os, re, sys
from collections import defaultdict

SLOW_MS = int(os.environ.get('SLOW_MS', 1000))
STEPS = ['trang_chu', 'xem_bai', 'binh_luan', 'viet_bai']


def load(path):
    rows = []
    with open(path, newline='', encoding='utf-8') as f:
        for r in csv.DictReader(f):
            if r['step'] == 'dang_nhap':
                continue
            r['ts_ms'] = int(r['ts_ms']); r['ms'] = int(r['ms']); r['ok'] = r['ok'] == '1'
            rows.append(r)
    api = path[:-4] + '.api.csv'
    n_api = 0
    if os.path.exists(api):
        with open(api, encoding='utf-8') as f:
            n_api = max(0, sum(1 for _ in f) - 1)
    return rows, n_api


def stats(rows, n_api):
    fail = [r for r in rows if not r['ok']]
    slow = [r for r in rows if r['ok'] and r['ms'] > SLOW_MS]
    trips = {(r['user'], r['iter']) for r in rows}
    bad_trips = {(r['user'], r['iter']) for r in fail}
    span = 0.0
    if fail:
        span = (max(r['ts_ms'] + r['ms'] for r in fail) - min(r['ts_ms'] for r in fail)) / 1000
    per = {s: (sum(1 for r in rows if r['step'] == s and not r['ok']), sum(1 for r in rows if r['step'] == s)) for s in STEPS}
    return {
        'buoc': len(rows), 'loi': len(fail), 'tyle': 100 * len(fail) / len(rows) if rows else 0,
        'cham': len(slow), 'luot': len(trips), 'luot_loi': len(bad_trips), 'api': n_api, 'span': span, 'per': per,
    }


def main(paths):
    if not paths:
        print(__doc__); sys.exit(1)
    res = {}
    for p in paths:
        label = os.path.basename(p)[:-len('.ui.csv')] if p.endswith('.ui.csv') else os.path.basename(p)
        res[label] = stats(*load(p))

    print(f'Đơn vị thời gian: giây. "Chậm" = bước thành công nhưng lâu hơn {SLOW_MS} ms. '
          '"Lượt lỗi" = số lượt hành trình có ít nhất một bước thất bại.\n')
    hdr = f'{"Lần đo":<18}{"Bước":>6}{"Lỗi":>6}{"Tỷ lệ":>8}{"Chậm":>6}{"Lượt":>6}{"Lượt lỗi":>10}{"Lỗi API":>9}{"Thời gian lỗi":>15}   Lỗi theo bước (trang chủ / xem bài / bình luận / viết bài)'
    print(hdr)
    for label, s in res.items():
        per = ' / '.join(f'{s["per"][k][0]}/{s["per"][k][1]}' for k in STEPS)
        print(f'{label:<18}{s["buoc"]:>6}{s["loi"]:>6}{s["tyle"]:>7.1f}%{s["cham"]:>6}{s["luot"]:>6}{s["luot_loi"]:>10}{s["api"]:>9}{s["span"]:>15.1f}   {per}')

    groups = defaultdict(list)
    for label, s in res.items():
        groups[re.sub(r'-\d+$', '', label)].append(s)
    print('\nTỔNG HỢP THEO NHÓM (trung bình | nhỏ nhất – lớn nhất)')
    for g, lst in groups.items():
        print(f'\n{g}  ({len(lst)} lần)')
        for key, name in [('loi', 'bước lỗi'), ('tyle', 'tỷ lệ lỗi %'), ('cham', 'bước chậm'),
                          ('luot_loi', 'lượt lỗi'), ('api', 'lỗi API'), ('span', 'thời gian lỗi (s)')]:
            v = [x[key] for x in lst]
            print(f'  {name:<18}: {sum(v)/len(v):8.1f} | {min(v):.1f} – {max(v):.1f}')


if __name__ == '__main__':
    main(sys.argv[1:])
