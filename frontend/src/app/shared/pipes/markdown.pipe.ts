import { inject, Pipe, PipeTransform, SecurityContext } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

@Pipe({
  name: 'markdown',
  standalone: true,
})
export class MarkdownPipe implements PipeTransform {
  domSanitizer = inject(DomSanitizer);
  async transform(content: string): Promise<SafeHtml> {
    const { marked } = await import('marked');
    // lọc HTML trước (bỏ script, thuộc tính nguy hiểm...), sau đó chỉ thêm thuộc tính cố định cho ảnh:
    // tải ảnh khi cuộn tới. Chuỗi "<img " chỉ còn ở thẻ thật vì chữ trong nội dung đã được mã hoá thành &lt;
    const clean = this.domSanitizer.sanitize(SecurityContext.HTML, marked.parse(content || '') as string) || '';
    return this.domSanitizer.bypassSecurityTrustHtml(clean.replace(/<img /g, '<img loading="lazy" decoding="async" '));
  }
}
