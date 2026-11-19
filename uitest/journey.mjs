// Mô phỏng người dùng thật trên frontend Conduit trong lúc triển khai.
// Mỗi người dùng là một context trình duyệt, lặp hành trình: trang chủ → xem bài → bình luận (→ viết bài mỗi 5 vòng).
// Ghi từng bước ra CSV: thời điểm, người dùng, vòng, bước, thành công, thời gian, số lỗi API, chi tiết.
import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = (process.env.BASE_URL || 'http://nginx-proxy').replace(/\/$/, '');
const DURATION = Number(process.env.DURATION_S || 90);          // giây
const USERS = Number(process.env.USERS || 2);
const STEP_TIMEOUT = Number(process.env.STEP_TIMEOUT_MS || 5000); // quá thời gian này coi là thất bại
const THINK = Number(process.env.THINK_MS || 500);               // nghỉ giữa các bước
const PASSWORD = process.env.UI_PASSWORD || 'uitest-Pass1';
const OUT = process.env.OUT || '/results/ui.csv';
const API_LOG = OUT.replace(/\.csv$/, '') + '.api.csv';

const out = fs.createWriteStream(OUT);
out.write('ts_ms,user,iter,step,ok,ms,api_err,detail\n');
const apiOut = fs.createWriteStream(API_LOG);
apiOut.write('ts_ms,user,method,path,status\n');
const clean = (s) => String(s ?? '').replace(/[\r\n,]+/g, ' ').slice(0, 160);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, method = 'GET', body, token) {
  const res = await fetch(BASE + '/api' + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Token ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

// Chuẩn bị: tài khoản uitestN (tạo nếu chưa có) và một bài viết để bình luận
async function prepare(n) {
  const username = `uitest${n}`;
  const email = `uitest${n}@datn.local`;
  let r = await api('/users/login', 'POST', { user: { email, password: PASSWORD } });
  if (r.status !== 200) {
    r = await api('/users', 'POST', { user: { username, email, password: PASSWORD } });
    if (r.status >= 300) throw new Error(`không tạo được ${username}: ${r.status} ${JSON.stringify(r.data)}`);
  }
  const token = r.data.user.token;
  const a = await api('/articles', 'POST',
    { article: { title: `Bài thử nghiệm của ${username} ${Date.now()}`, description: 'Dùng cho đo hành trình người dùng',
                 body: 'Bài viết do script Playwright tạo để thử bình luận trong lúc triển khai.', tagList: ['uitest'] } }, token);
  if (a.status >= 300) throw new Error(`không tạo được bài viết: ${a.status}`);
  return { username, email, slug: a.data.article.slug };
}

async function runUser(browser, n, acct, endAt) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.setDefaultTimeout(STEP_TIMEOUT);
  let apiErr = 0;
  const onResp = (res) => {
    const u = new URL(res.url());
    if (!u.pathname.startsWith('/api/') && u.pathname !== '/health') return;
    if (res.status() >= 500) {
      apiErr++;
      apiOut.write(`${Date.now()},${n},${res.request().method()},${clean(u.pathname)},${res.status()}\n`);
    }
  };
  const onFail = (req) => {
    const u = new URL(req.url());
    if (!u.pathname.startsWith('/api/')) return;
    const why = req.failure()?.errorText || 'failed';
    if (why.includes('ERR_ABORTED')) return; // trình duyệt tự huỷ khi chuyển trang, không phải lỗi máy chủ
    apiErr++;
    apiOut.write(`${Date.now()},${n},${req.method()},${clean(u.pathname)},${clean(why)}\n`);
  };
  page.on('response', onResp);
  page.on('requestfailed', onFail);

  let iter = 0;
  async function step(name, fn) {
    const t0 = Date.now();
    const e0 = apiErr;
    let ok = 1, detail = '';
    try { await fn(); } catch (e) { ok = 0; detail = e.message.split('\n')[0]; }
    const errs = apiErr - e0;
    if (errs > 0 && ok) { ok = 0; detail = 'giao diện hiển thị nhưng có request API lỗi'; }
    out.write(`${t0},${n},${iter},${name},${ok},${Date.now() - t0},${errs},${clean(detail)}\n`);
    return ok;
  }

  // Đăng nhập qua giao diện, thử lại tới khi được (trước khi kịch bản bắt đầu)
  for (let i = 0; i < 10; i++) {
    const ok = await step('dang_nhap', async () => {
      await page.goto(BASE + '/login');
      await page.getByPlaceholder('Email').fill(acct.email);
      await page.getByPlaceholder('Mật khẩu').fill(PASSWORD);
      await page.locator('button[type=submit]').click();
      // đã đăng nhập: nút menu tài khoản (dropdown) có tên người dùng hiện trên thanh menu
      await page.locator('.user-menu-toggle', { hasText: acct.username }).first().waitFor();
    });
    if (ok) break;
    await sleep(1000);
  }

  while (Date.now() < endAt) {
    iter++;
    await step('trang_chu', async () => {
      await page.goto(BASE + '/');
      await page.locator('.article-preview a.preview-link').first().waitFor();
      await page.locator('.tag-list .tag-pill').first().waitFor();
    });
    await sleep(THINK);

    await step('xem_bai', async () => {
      await page.goto(BASE + '/article/' + acct.slug);
      await page.locator('.article-page h1').waitFor();
      await page.locator('.article-content').waitFor();
    });
    await sleep(THINK);

    await step('binh_luan', async () => {
      const text = `Bình luận ${n}-${iter}-${Date.now()}`;
      const box = page.getByPlaceholder('Viết bình luận...');
      // nếu bước trước lỗi, người dùng mở lại bài viết rồi mới bình luận
      if (!(await box.isVisible())) {
        await page.goto(BASE + '/article/' + acct.slug);
      }
      await box.fill(text);
      await page.getByRole('button', { name: 'Gửi bình luận' }).click();
      await page.locator('.card-text', { hasText: text }).waitFor();
    });
    await sleep(THINK);

    if (iter % 5 === 0) {
      await step('viet_bai', async () => {
        const title = `Bài mới ${n}-${iter}-${Date.now()}`;
        await page.goto(BASE + '/editor');
        await page.getByPlaceholder('Tiêu đề bài viết').fill(title);
        await page.getByPlaceholder('Bài viết nói về điều gì?').fill('Viết trong lúc triển khai');
        await page.getByPlaceholder('Nội dung bài viết (hỗ trợ Markdown)').fill('Nội dung bài viết thử nghiệm.');
        await page.getByRole('button', { name: 'Đăng bài' }).click();
        await page.locator('.article-page h1', { hasText: title }).waitFor();
      });
      await sleep(THINK);
    }
  }
  await ctx.close();
}

const accts = [];
for (let n = 1; n <= USERS; n++) accts.push(await prepare(n));
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const endAt = Date.now() + DURATION * 1000;
await Promise.all(accts.map((a, i) => runUser(browser, i + 1, a, endAt)));
await browser.close();
out.end(); apiOut.end();
console.log(`xong: ${OUT}`);
