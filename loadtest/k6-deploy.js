// Tạo tải ổn định trong lúc triển khai: số request mỗi giây cố định, không phụ thuộc độ trễ
import http from 'k6/http';
import { check } from 'k6';

const BASE = __ENV.BASE_URL || 'http://nginx-proxy';

export const options = {
  scenarios: {
    steady: {
      executor: 'constant-arrival-rate',
      rate: Number(__ENV.RATE || 50),   // request mỗi giây
      timeUnit: '1s',
      duration: __ENV.DURATION || '3m',
      preAllocatedVUs: 20,
      maxVUs: 100,
    },
  },
  thresholds: { http_req_failed: ['rate==0'] },
  summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)', 'max'],
};

export default function () {
  // 80% đọc danh sách tag, 20% đọc danh sách bài viết
  const isTags = Math.random() < 0.8;
  const url = isTags ? `${BASE}/api/tags` : `${BASE}/api/articles?limit=10`;
  const res = http.get(url, { timeout: '5s', tags: { name: isTags ? 'tags' : 'articles' } });
  check(res, { 'mã 200': (r) => r.status === 200 });
}