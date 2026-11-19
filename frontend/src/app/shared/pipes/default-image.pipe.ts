import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'defaultImage', standalone: true })
export class DefaultImagePipe implements PipeTransform {
  transform(image: string | null | undefined): string {
    if (!image || /realworld\.io|herokuapp\.com/.test(image)) return '/assets/default-avatar.svg';
    return image;
  }
}
