// Nạp dữ liệu lớn qua API (không đụng trực tiếp vào cơ sở dữ liệu).
// PHASE=users:    tạo SEED_USERS tài khoản, mỗi tài khoản viết ARTICLES_PER_USER bài.
// PHASE=interact: mỗi tài khoản bình luận, thích, theo dõi ngẫu nhiên.
// Tài khoản: <tên><số 3 chữ số>@datn.local, mật khẩu SEED_PASSWORD (mặc định seed-Pass1). Chạy lại nhiều lần không lỗi.
import http from 'k6/http';
import exec from 'k6/execution';
import { check } from 'k6';
import { COMMENTS, makeArticle, pick, rnd, username } from './vn-data.js';

const BASE = (__ENV.BASE_URL || 'http://nginx-proxy') + '/api';
const N = Number(__ENV.SEED_USERS || 200);
const PER = Number(__ENV.ARTICLES_PER_USER || 8);
const PHASE = __ENV.PHASE || 'users';
const PASS = __ENV.SEED_PASSWORD || 'seed-Pass1';
const C = Number(__ENV.COMMENTS_PER_USER || 30);
const F = Number(__ENV.FAVORITES_PER_USER || 40);
const FL = Number(__ENV.FOLLOWS_PER_USER || 10);
const V = Number(__ENV.VIEWS_PER_USER || 50);      // v3: lượt xem
const B = Number(__ENV.BOOKMARKS_PER_USER || 8);   // v3: đọc sau
const REPORT_EVERY = Number(__ENV.REPORT_EVERY || 10); // v3: cứ N tài khoản thì một tài khoản gửi báo cáo

export const options = {
  scenarios: { seed: { executor: 'shared-iterations', vus: Number(__ENV.SEED_VUS || 10), iterations: N, maxDuration: '60m' } },
  summaryTrendStats: ['avg', 'p(95)', 'max'],
};

const J = { headers: { 'Content-Type': 'application/json' } };
const auth = (t) => ({ headers: { 'Content-Type': 'application/json', Authorization: `Token ${t}` } });

function login(u) {
  const email = `${u}@datn.local`;
  let r = http.post(`${BASE}/users/login`, JSON.stringify({ user: { email, password: PASS } }), J);
  if (r.status !== 200) {
    r = http.post(`${BASE}/users`, JSON.stringify({ user: { username: u, email, password: PASS } }), J);
  }
  return r.status < 300 ? r.json('user.token') : null;
}

export default function () {
  const i = exec.scenario.iterationInTest + 1;
  const u = username(i);
  const token = login(u);
  if (!check(token, { 'đăng nhập/đăng ký được': (t) => !!t })) return;

  if (PHASE === 'users') {
    http.put(`${BASE}/user`, JSON.stringify({ user: { bio: `Xin chào, mình là ${u}.`, image: `https://api.dicebear.com/9.x/thumbs/svg?seed=${u}` } }), auth(token));
    const used = new Set();
    for (let k = 0; k < PER; k++) {
      const r = http.post(`${BASE}/articles`, JSON.stringify({ article: makeArticle(used) }), auth(token));
      check(r, { 'tạo bài': (x) => x.status === 201 || x.status === 200 });
    }
    return;
  }

  // PHASE=interact: lấy ngẫu nhiên các trang bài viết rồi bình luận, thích, theo dõi
  const total = http.get(`${BASE}/articles?limit=1`).json('articlesCount') || 0;
  const pool = [];
  for (let p = 0; p < 3 && total > 0; p++) {
    const r = http.get(`${BASE}/articles?limit=50&offset=${rnd(Math.max(1, total - 50))}`);
    if (r.status === 200) pool.push(...r.json('articles'));
  }
  if (!pool.length) return;
  for (let k = 0; k < C; k++) {
    const a = pick(pool);
    http.post(`${BASE}/articles/${a.slug}/comments`, JSON.stringify({ comment: { body: pick(COMMENTS) } }), auth(token));
  }
  for (let k = 0; k < F; k++) http.post(`${BASE}/articles/${pick(pool).slug}/favorite`, null, auth(token));
  for (let k = 0; k < FL; k++) {
    const who = pick(pool).author.username;
    if (who !== u) http.post(`${BASE}/profiles/${who}/follow`, null, auth(token));
  }
  // Các bảng của v3.0.0 (trên v2 các API này trả 404, không ảnh hưởng gì)
  for (let k = 0; k < V; k++) http.get(`${BASE}/articles/${pick(pool).slug}`, auth(token));
  for (let k = 0; k < B; k++) http.post(`${BASE}/articles/${pick(pool).slug}/bookmark`, null, auth(token));
  if (i % REPORT_EVERY === 0) {
    const reason = pick(['spam', 'xuc_pham', 'sai_su_that', 'ban_quyen', 'khac']);
    http.post(`${BASE}/reports`, JSON.stringify({ report: { reason, articleSlug: pick(pool).slug, detail: 'Báo cáo từ dữ liệu thử nghiệm' } }), auth(token));
  }
}
