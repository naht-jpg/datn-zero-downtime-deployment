import { Pipe, PipeTransform } from '@angular/core';
import { avatarUrl } from '../avatar';

/** Dùng: `image | defaultImage: username`. Chưa có ảnh hoặc ảnh hỏng thì trả về ảnh tạo tại chỗ theo tên. */
@Pipe({ name: 'defaultImage', standalone: true })
export class DefaultImagePipe implements PipeTransform {
  transform(image: string | null | undefined, username: string | null | undefined = ''): string {
    return avatarUrl(image, username || '');
  }
}
