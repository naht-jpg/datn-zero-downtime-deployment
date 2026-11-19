// Dữ liệu tiếng Việt dùng chung cho script nạp dữ liệu và mô phỏng người dùng
export const NAMES = ['an', 'binh', 'chi', 'dung', 'giang', 'hai', 'hanh', 'hieu', 'hoa', 'hung', 'huong', 'khanh',
  'khoa', 'lan', 'linh', 'long', 'mai', 'minh', 'my', 'nam', 'ngoc', 'nhung', 'phong', 'phuong', 'quan', 'quynh',
  'son', 'tam', 'thao', 'thanh', 'thu', 'trang', 'trung', 'tuan', 'uyen', 'van', 'viet', 'vy', 'yen', 'duc'];

export const TOPICS = {
  'cong-nghe': ['lập trình Python cho người mới', 'Docker và container', 'trí tuệ nhân tạo trong đời sống', 'bảo mật tài khoản mạng xã hội',
    'chọn laptop cho sinh viên', 'học Git trong một tuần', 'triển khai web lên VPS', 'tự học JavaScript'],
  'du-lich': ['Đà Lạt mùa hoa dã quỳ', 'phượt Hà Giang', 'Phú Quốc tự túc', 'Hội An về đêm', 'Sa Pa mùa lúa chín', 'Côn Đảo ba ngày hai đêm'],
  'am-thuc': ['phở Hà Nội', 'bánh mì Sài Gòn', 'cơm tấm sườn bì chả', 'bún bò Huế', 'cà phê muối', 'các món chay dễ nấu'],
  'hoc-tap': ['ôn thi cuối kỳ hiệu quả', 'viết báo cáo đồ án', 'học tiếng Anh mỗi ngày', 'quản lý thời gian', 'làm việc nhóm'],
  'suc-khoe': ['chạy bộ buổi sáng', 'ngủ đủ giấc', 'uống đủ nước', 'tập yoga tại nhà', 'giảm thời gian dùng điện thoại'],
  'tai-chinh': ['quản lý chi tiêu sinh viên', 'tiết kiệm 20% thu nhập', 'lập ngân sách tháng', 'đầu tư cho bản thân'],
};
export const TAGS = Object.keys(TOPICS);
const PREFIX = ['Kinh nghiệm', 'Hướng dẫn', 'Chia sẻ về', 'Những điều cần biết về', 'Góc nhìn về', 'Ghi chép:', '5 mẹo cho'];
const SENTENCES = [
  'Bài viết này tổng hợp những gì mình rút ra sau một thời gian trải nghiệm thực tế.',
  'Điều quan trọng nhất là bắt đầu từ những việc nhỏ và duy trì đều đặn.',
  'Nhiều bạn thường bỏ qua bước chuẩn bị, dẫn tới mất thời gian về sau.',
  'Mình đã thử nhiều cách khác nhau và cách dưới đây là hiệu quả nhất.',
  'Nếu có thắc mắc, các bạn cứ để lại bình luận bên dưới nhé.',
  'Chi phí không quá cao nếu biết lên kế hoạch từ sớm.',
  'Hãy kiên nhẫn, kết quả sẽ đến sau vài tuần.',
  'Mỗi người có hoàn cảnh khác nhau, nên hãy điều chỉnh cho phù hợp với mình.',
  'Một lưu ý nhỏ là nên ghi chép lại để dễ theo dõi tiến độ.',
  'Cảm ơn các bạn đã đọc tới đây.',
];
export const COMMENTS = ['Bài viết rất hữu ích, cảm ơn bạn!', 'Mình cũng từng gặp trường hợp này.', 'Cho mình hỏi thêm về phần cuối với ạ.',
  'Hay quá, lưu lại để đọc sau.', 'Mình thử rồi, hiệu quả thật.', 'Bạn có thể viết thêm phần 2 không?', 'Chuẩn luôn!',
  'Thông tin chi tiết, dễ hiểu.', 'Cảm ơn đã chia sẻ kinh nghiệm.', 'Mình nghĩ còn một cách khác nữa là…'];

export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const rnd = (n) => Math.floor(Math.random() * n);

export function username(i) {
  return `${NAMES[i % NAMES.length]}${String(i).padStart(3, '0')}`;
}

// used: tập tiêu đề đã dùng của cùng tác giả (slug của backend = tiêu đề + mã tác giả, nên không được trùng)
// suffix: thêm vào cuối tiêu đề khi không theo dõi được các tiêu đề đã dùng
export function makeArticle(used, suffix) {
  let t, topic, title;
  for (let k = 0; k < 20; k++) {
    t = pick(TAGS);
    topic = pick(TOPICS[t]);
    title = `${pick(PREFIX)} ${topic}`;
    if (!used || !used.has(title)) break;
  }
  if (used && used.has(title)) title += ` (phần ${used.size + 1})`;
  if (used) used.add(title);
  if (suffix) title += ` ${suffix}`;
  const paras = [];
  for (let p = 0; p < 3 + rnd(3); p++) {
    const s = [];
    for (let k = 0; k < 3 + rnd(3); k++) s.push(pick(SENTENCES));
    paras.push(s.join(' '));
  }
  return {
    title,
    description: `Chia sẻ ngắn về ${topic}.`,
    body: `## ${topic[0].toUpperCase() + topic.slice(1)}\n\n${paras.join('\n\n')}\n\n- Ý chính 1\n- Ý chính 2\n- Ý chính 3`,
    tagList: [t, ...(Math.random() < 0.3 ? [pick(TAGS)] : [])].filter((v, i, arr) => arr.indexOf(v) === i),
  };
}
