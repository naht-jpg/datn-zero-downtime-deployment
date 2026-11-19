#!/usr/bin/env python3
"""Tác động tới người dùng khi triển khai, tính từ file CSV của k6 chạy loadtest/k6-users.js.

Cách dùng: python3 scripts/impact.py results/us-bl-[0-9].csv results/us-bg-[0-9].csv ...

Một request "lỗi" là request không nhận được phản hồi (status 0) hoặc nhận 5xx. Mã 4xx không tính
vì đó là lỗi nghiệp vụ (ví dụ thích lại bài đã thích), không do triển khai gây ra.
"Chậm" là request mất hơn SLOW_MS (mặc định 1000 ms).
"Thao tác ghi bị mất" là request gửi dữ liệu (bình luận, thích, theo dõi, viết bài, lưu đọc sau, báo cáo) bị lỗi: người dùng bấm gửi nhưng dữ liệu không được lưu.
"""
import csv, os, re, sys
from collections import defaultdict
from urllib.parse import parse_qs

SLOW_MS = float(os.environ.get('SLOW_MS', 1000))
WRITE_ACTIONS = ['binh_luan', 'thich', 'theo_doi', 'viet_bai', 'luu_bai', 'bao_cao']


def parse(path):
    reqs = []   # (ts, user, action, kind, failed)
    slow_users, slow_n = set(), 0
    with open(path, newline='') as f:
        for r in csv.DictReader(f):
            m = r['metric_name']
            if m not in ('http_reqs', 'http_req_duration'):
                continue
            t = {k: v[0] for k, v in parse_qs(r.get('extra_tags') or '').items()}
            user, action, kind = t.get('user', '?'), t.get('action', r.get('name', '?')), t.get('kind', '?')
            if m == 'http_reqs':
                st = int(r['status'] or 0)
                reqs.append((int(float(r['timestamp'])), user, action, kind, st == 0 or st >= 500))
            elif float(r['metric_value']) > SLOW_MS and action != 'dang_nhap':
                slow_n += 1
                slow_users.add(user)
    return reqs, slow_users, slow_n


def stats(path):
    reqs, slow_users, slow_n = parse(path)
    users = {u for _, u, *_ in reqs}
    failed = [x for x in reqs if x[4]]
    bad_users = {x[1] for x in failed}
    per = defaultdict(lambda: [0, 0])
    for _, _, a, k, bad in reqs:
        per[a][1] += 1
        per[a][0] += bad
    writes = [x for x in reqs if x[3] == 'ghi' and x[2] != 'dang_nhap']
    lost = [x for x in writes if x[4]]
    span = (max(x[0] for x in failed) - min(x[0] for x in failed)) / 1000 if failed else 0.0
    return {
        'users': len(users), 'bad_users': len(bad_users), 'bad_pct': 100 * len(bad_users) / len(users) if users else 0,
        'slow_users': len(slow_users), 'slow_pct': 100 * len(slow_users) / len(users) if users else 0, 'slow': slow_n,
        'req': len(reqs), 'fail': len(failed), 'writes': len(writes), 'lost': len(lost),
        'read_fail': sum(1 for x in failed if x[3] == 'doc'), 'span': span, 'per': dict(per),
    }


def main(paths):
    if not paths:
        print(__doc__); sys.exit(1)
    res = {os.path.basename(p)[:-4]: stats(p) for p in paths}
    print('Tác động tới người dùng. "Người dùng lỗi" = số người gặp ít nhất một request lỗi; '
          f'"Người dùng chậm" = gặp ít nhất một request trên {SLOW_MS:.0f} ms; "Ghi bị mất" = dữ liệu người dùng gửi nhưng không được lưu.\n')
    print(f'{"Lần đo":<18}{"Người dùng":>11}{"Người dùng lỗi":>17}{"Người dùng chậm":>18}{"Request":>9}{"Lỗi":>6}'
          f'{"Ghi":>6}{"Ghi bị mất":>12}{"Đọc lỗi":>9}{"Thời gian lỗi":>15}')
    for k, s in res.items():
        print(f'{k:<18}{s["users"]:>11}{s["bad_users"]:>8} ({s["bad_pct"]:5.1f}%){s["slow_users"]:>9} ({s["slow_pct"]:5.1f}%)'
              f'{s["req"]:>9}{s["fail"]:>6}{s["writes"]:>6}{s["lost"]:>12}{s["read_fail"]:>9}{s["span"]:>14.1f}s')

    print('\nThao tác ghi bị mất theo loại (bình luận / thích / theo dõi / viết bài / lưu đọc sau / báo cáo):')
    for k, s in res.items():
        print(f'  {k:<18}' + ' / '.join(f'{s["per"].get(a, [0, 0])[0]}/{s["per"].get(a, [0, 0])[1]}' for a in WRITE_ACTIONS))

    groups = defaultdict(list)
    for k, s in res.items():
        groups[re.sub(r'-\d+$', '', k)].append(s)
    print('\nTỔNG HỢP THEO NHÓM (trung bình | nhỏ nhất – lớn nhất)')
    for g, lst in groups.items():
        print(f'\n{g}  ({len(lst)} lần)')
        for key, name in [('users', 'người dùng'), ('bad_users', 'người dùng lỗi'), ('bad_pct', '% người dùng lỗi'),
                          ('slow_users', 'người dùng chậm'), ('slow_pct', '% người dùng chậm'), ('fail', 'request lỗi'),
                          ('lost', 'ghi bị mất'), ('span', 'thời gian lỗi (s)')]:
            v = [x[key] for x in lst]
            print(f'  {name:<18}: {sum(v) / len(v):8.1f} | {min(v):.1f} – {max(v):.1f}')


if __name__ == '__main__':
    main(sys.argv[1:])
