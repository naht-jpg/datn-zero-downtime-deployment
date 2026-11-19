/** Số từ và thời gian đọc ước tính (khoảng 200 từ mỗi phút). */
export function wordCount(text: string): number {
  return (text || '').trim().split(/\s+/).filter(Boolean).length;
}
export function readingMinutes(text: string): number {
  return Math.max(1, Math.round(wordCount(text) / 200));
}
