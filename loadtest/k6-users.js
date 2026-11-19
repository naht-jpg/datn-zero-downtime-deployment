// Mô phỏng nhiều người dùng thật cùng lúc trên mạng xã hội Conduit.
// Mỗi VU là một tài khoản đã nạp sẵn (seed.js), đăng nhập một lần rồi lặp các phiên sử dụng có thời gian nghỉ như người thật:
// xem trang chủ, bảng tin, đọc bài, bình luận, thích, theo dõi, xem hồ sơ, tìm kiếm, viết bài,
// và (v3.0.0) xem thông báo, lưu đọc sau, xem xu hướng, báo cáo vi phạm.
// Mỗi request gắn tag action (thao tác), kind (doc = đọc, ghi = gửi dữ liệu) và user (số thứ tự người dùng),
// để scripts/impact.py tính được bao nhiêu người dùng bị ảnh hưởng và bao nhiêu thao tác ghi bị mất.
import http from 'k6/http';
import exec from 'k6/execution';
import { sleep } from 'k6';
import { COMMENTS, makeArticle, pick, rnd, username } from './vn-data.js';

const BASE = (__ENV.BASE_URL || 'http://nginx-proxy') + '/api';
const PASS = __ENV.SEED_PASSWORD || 'seed-Pass1';
const SEED_USERS = Number(__ENV.SEED_USERS || 200);
const THINK = Number(__ENV.THINK_S || 2); // thời gian nghỉ trung bình giữa hai thao tác (giây)

export const options = {
  scenarios: {
    users: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: __ENV.RAMP || '15s', target: Number(__ENV.VUS || 100) },
        { duration: __ENV.DURATION || '2m', target: Number(__ENV.VUS || 100) },
      ],
      gracefulRampDown: '5s',
    },
  },
  summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)', 'max'],
};

let token = null; // mỗi VU giữ phiên đăng nhập của mình
let me = '';
let seen = []; // các bài vừa thấy, dùng cho thao tác tiếp theo

function tags(action, kind) {
  return { tags: { action, kind, user: String(exec.vu.idInTest), name: action } };
}
function params(action, kind) {
  const p = tags(action, kind);
  p.headers = { 'Content-Type': 'application/json' };
  if (token) p.headers.Authorization = `Token ${token}`;
  p.timeout = '10s';
  return p;
}
function think() {
  sleep(THINK * (0.5 + Math.random()));
}
function remember(res) {
  try {
    const list = res.json('articles');
    if (list && list.length) seen = list.map((a) => ({ slug: a.slug, author: a.author.username }));
  } catch (_) {
    /* phản hồi lỗi: giữ danh sách cũ */
  }
}

function ensureLogin() {
  if (token) return true;
  // VU thứ n dùng tài khoản thứ n (quay vòng nếu số VU lớn hơn số tài khoản đã nạp)
  me = username(((exec.vu.idInTest - 1) % SEED_USERS) + 1);
  const r = http.post(`${BASE}/users/login`, JSON.stringify({ user: { email: `${me}@datn.local`, password: PASS } }), params('dang_nhap', 'ghi'));
  if (r.status === 200) token = r.json('user.token');
  return !!token;
}

const actions = [
  // [tên, trọng số, hàm]
  ['trang_chu', 30, () => {
    const res = http.batch([
      ['GET', `${BASE}/articles?limit=10&offset=${rnd(5) * 10}`, null, params('trang_chu', 'doc')],
      ['GET', `${BASE}/tags`, null, params('trang_chu', 'doc')],
    ]);
    remember(res[0]);
  }],
  ['bang_tin', 10, () => remember(http.get(`${BASE}/articles/feed?limit=10`, params('bang_tin', 'doc')))],
  ['xem_bai', 25, () => {
    if (!seen.length) return;
    const a = pick(seen);
    http.batch([
      ['GET', `${BASE}/articles/${a.slug}`, null, params('xem_bai', 'doc')],
      ['GET', `${BASE}/articles/${a.slug}/comments`, null, params('xem_bai', 'doc')],
    ]);
  }],
  ['binh_luan', 10, () => {
    if (!seen.length) return;
    http.post(`${BASE}/articles/${pick(seen).slug}/comments`, JSON.stringify({ comment: { body: pick(COMMENTS) } }), params('binh_luan', 'ghi'));
  }],
  ['thich', 10, () => {
    if (!seen.length) return;
    http.post(`${BASE}/articles/${pick(seen).slug}/favorite`, null, params('thich', 'ghi'));
  }],
  ['theo_doi', 4, () => {
    if (!seen.length) return;
    const who = pick(seen).author;
    if (who !== me) http.post(`${BASE}/profiles/${who}/follow`, null, params('theo_doi', 'ghi'));
  }],
  ['ho_so', 6, () => {
    if (!seen.length) return;
    const who = pick(seen).author;
    http.batch([
      ['GET', `${BASE}/profiles/${who}`, null, params('ho_so', 'doc')],
      ['GET', `${BASE}/articles?author=${encodeURIComponent(who)}&limit=5`, null, params('ho_so', 'doc')],
    ]);
  }],
  ['tim_kiem', 3, () => http.get(`${BASE}/articles?limit=100`, params('tim_kiem', 'doc'))],
  // Các thao tác dùng bảng mới của v3.0.0 (trên v2 trả 404, không tính là lỗi)
  ['thong_bao', 5, () => {
    http.get(`${BASE}/notifications/unread-count`, params('thong_bao', 'doc'));
    if (Math.random() < 0.3) http.get(`${BASE}/notifications?limit=20`, params('thong_bao', 'doc'));
    if (Math.random() < 0.1) http.post(`${BASE}/notifications/read`, null, params('thong_bao', 'ghi'));
  }],
  ['luu_bai', 4, () => {
    if (!seen.length) return;
    http.post(`${BASE}/articles/${pick(seen).slug}/bookmark`, null, params('luu_bai', 'ghi'));
  }],
  ['xu_huong', 3, () => http.get(`${BASE}/articles/trending?period=24h&limit=10`, params('xu_huong', 'doc'))],
  ['bao_cao', 0.3, () => {
    if (!seen.length) return;
    http.post(`${BASE}/reports`, JSON.stringify({ report: { reason: 'spam', articleSlug: pick(seen).slug } }), params('bao_cao', 'ghi'));
  }],
  ['viet_bai', 2, () => {
    const now = new Date();
    const stamp = `(${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')})`;
    http.post(`${BASE}/articles`, JSON.stringify({ article: makeArticle(null, stamp) }), params('viet_bai', 'ghi'));
  }],
];
const totalWeight = actions.reduce((s, a) => s + a[1], 0);

export default function () {
  if (!ensureLogin()) {
    sleep(2);
    return;
  }
  // phiên mở đầu bằng trang chủ, sau đó chọn ngẫu nhiên theo trọng số
  if (!seen.length) actions[0][2]();
  let x = Math.random() * totalWeight;
  for (const [, w, fn] of actions) {
    if ((x -= w) <= 0) {
      fn();
      break;
    }
  }
  think();
}
