// Ảnh đại diện tạo tại chỗ (SVG data URI) khi người dùng chưa có ảnh hoặc ảnh cũ đã hỏng.
// Màu nền chọn theo băm của tên nên cùng một tên luôn ra cùng một ảnh; không gọi dịch vụ bên ngoài.

// 12 màu đủ đậm để chữ trắng đạt tương phản ≥ 4.5:1
const COLORS = [
  '#2e7d32', '#1565c0', '#6a1b9a', '#c62828', '#00695c', '#ad1457',
  '#4527a0', '#bf360c', '#283593', '#37474f', '#0277bd', '#5d4037',
];

const BROKEN = /realworld\.io|herokuapp\.com/;
const cache = new Map<string, string>();

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function initials(username: string): string {
  const parts = username.trim().split(/[\s._-]+/).filter(Boolean);
  const raw = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] || '?').slice(0, 2);
  return raw.toLocaleUpperCase('vi');
}

/** Ảnh SVG gồm nền màu theo tên và 1–2 chữ cái đầu. */
export function generatedAvatar(username: string): string {
  const name = username || '?';
  const hit = cache.get(name);
  if (hit) return hit;
  const bg = COLORS[hash(name) % COLORS.length];
  const text = initials(name).replace(/[<>&"']/g, '');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" fill="${bg}"/>` +
    `<text x="32" y="32" dy=".35em" text-anchor="middle" font-family="Source Sans Pro,Arial,sans-serif" ` +
    `font-size="${text.length > 1 ? 26 : 30}" font-weight="600" fill="#fff">${text}</text></svg>`;
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  cache.set(name, url);
  return url;
}

/** Trả về ảnh của người dùng, hoặc ảnh tạo tại chỗ nếu chưa có ảnh / ảnh thuộc dịch vụ cũ đã ngừng. */
export function avatarUrl(image: string | null | undefined, username: string): string {
  if (!image || !image.trim() || BROKEN.test(image)) return generatedAvatar(username);
  return image;
}

/** Dùng cho (error) của thẻ <img>: ảnh hỏng thì chuyển sang ảnh tạo tại chỗ (chỉ một lần). */
export function onAvatarError(ev: Event, username: string): void {
  const img = ev.target as HTMLImageElement | null;
  if (!img || img.dataset['fallback']) return;
  img.dataset['fallback'] = '1';
  img.src = generatedAvatar(username);
}
