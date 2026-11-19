import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, UntypedFormGroup } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { combineLatest } from 'rxjs';
import { Errors } from '../../../../core/models/errors.model';
import { ArticlesService } from '../../services/articles.service';
import { UserService } from '../../../../core/auth/services/user.service';
import { ListErrorsComponent } from '../../../../shared/components/list-errors.component';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { computed } from '@angular/core';
import { MarkdownPipe } from '../../../../shared/pipes/markdown.pipe';
import { readingMinutes, wordCount } from '../../../extras/text.utils';
import { HttpEventType } from '@angular/common/http';
import { checkImageFile, ImageApiService, UploadedImage } from '../../../../shared/image-api.service';

interface ArticleForm {
  title: FormControl<string>;
  description: FormControl<string>;
  body: FormControl<string>;
}

@Component({
  selector: 'app-editor-page',
  templateUrl: './editor.component.html',
  imports: [ListErrorsComponent, ReactiveFormsModule, MarkdownPipe, AsyncPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class EditorComponent implements OnInit {
  tagList = signal<string[]>([]);
  articleForm: UntypedFormGroup = new FormGroup<ArticleForm>({
    title: new FormControl('', { nonNullable: true }),
    description: new FormControl('', { nonNullable: true }),
    body: new FormControl('', { nonNullable: true }),
  });
  tagField = new FormControl<string>('', { nonNullable: true });

  errors = signal<Errors | null>(null);
  isSubmitting = signal(false);
  destroyRef = inject(DestroyRef);
  preview = signal(false);
  body = toSignal(this.articleForm.get('body')!.valueChanges, { initialValue: '' as string });
  words = computed(() => wordCount(this.body() || ''));
  minutes = computed(() => readingMinutes(this.body() || ''));

  // v3.1.0: ảnh trong bài và ảnh bìa
  private images = inject(ImageApiService);
  /** null: chưa biết; false: backend chưa có API ảnh (404) nên ẩn các nút ảnh */
  imageApi = signal<boolean | null>(null);
  coverImage = signal<string | null>(null);
  private coverChanged = false;
  uploading = signal(false);
  uploadPercent = signal(0);
  uploadError = signal('');

  constructor(
    private readonly articleService: ArticlesService,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly userService: UserService,
  ) {}

  ngOnInit() {
    if (this.route.snapshot.params['slug']) {
      combineLatest([this.articleService.get(this.route.snapshot.params['slug']), this.userService.getCurrentUser()])
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(([article, { user }]) => {
          if (user.username === article.author.username) {
            this.tagList.set(article.tagList);
            this.articleForm.patchValue(article);
            this.coverImage.set(article.coverImage ?? null);
          } else {
            void this.router.navigate(['/']);
          }
        });
    }
  }

  addTag() {
    // retrieve tag control
    const tag = this.tagField.value;
    // only add tag if it does not exist yet
    if (tag != null && tag.trim() !== '' && this.tagList().indexOf(tag) < 0) {
      this.tagList.update(tags => [...tags, tag]);
    }
    // clear the input
    this.tagField.reset('');
  }

  removeTag(tagName: string): void {
    this.tagList.update(tags => tags.filter(tag => tag !== tagName));
  }

  submitForm(): void {
    this.isSubmitting.set(true);
    // update any single tag
    this.addTag();

    const slug = this.route.snapshot.params['slug'];
    const articleData = {
      ...this.articleForm.value,
      tagList: this.tagList(),
      // chỉ gửi khi có thay đổi để backend cũ (chưa có ảnh bìa) không bị ảnh hưởng
      ...(this.coverChanged ? { coverImage: this.coverImage() } : {}),
    };

    const observable = slug
      ? this.articleService.update({ ...articleData, slug })
      : this.articleService.create(articleData);

    observable.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: article => this.router.navigate(['/article/', article.slug]),
      error: err => {
        this.errors.set(err);
        this.isSubmitting.set(false);
      },
    });
  }

  pickCover(input: HTMLInputElement): void {
    this.upload(input, img => {
      this.coverImage.set(img.url);
      this.coverChanged = true;
    });
  }

  removeCover(): void {
    this.coverImage.set(null);
    this.coverChanged = true;
  }

  /** Tải ảnh lên rồi chèn ![mô tả](/api/images/<id>) vào vị trí con trỏ trong ô nội dung. */
  insertImage(input: HTMLInputElement, area: HTMLTextAreaElement): void {
    const start = area.selectionStart ?? area.value.length;
    const end = area.selectionEnd ?? start;
    const alt = (input.files?.[0]?.name || 'ảnh').replace(/\.[^.]+$/, '').replace(/[[\]()]/g, '').slice(0, 60) || 'ảnh';
    this.upload(input, img => {
      const control = this.articleForm.get('body')!;
      const value: string = control.value || '';
      const before = value.slice(0, start);
      const text = `${before && !before.endsWith('\n') ? '\n' : ''}![${alt}](${img.url})\n`;
      control.setValue(before + text + value.slice(end));
      const pos = before.length + text.length;
      setTimeout(() => {
        area.focus();
        area.setSelectionRange(pos, pos);
      });
    });
  }

  private upload(input: HTMLInputElement, done: (img: UploadedImage) => void): void {
    const file = input.files?.[0];
    input.value = '';
    const problem = checkImageFile(file);
    if (problem || !file) {
      this.uploadError.set(problem || '');
      return;
    }
    this.uploadError.set('');
    this.uploading.set(true);
    this.uploadPercent.set(0);
    this.images
      .upload(file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ev => {
          if (ev.type === HttpEventType.UploadProgress && ev.total) {
            this.uploadPercent.set(Math.round((100 * ev.loaded) / ev.total));
          } else if (ev.type === HttpEventType.Response && ev.body) {
            this.uploading.set(false);
            this.imageApi.set(true);
            done(ev.body.image);
          }
        },
        error: err => {
          this.uploading.set(false);
          if (err?.status === 404) {
            this.imageApi.set(false);
            this.uploadError.set('Máy chủ hiện tại chưa hỗ trợ tải ảnh lên.');
          } else if (err?.status === 413) {
            this.uploadError.set('Ảnh quá lớn, tối đa 2 MB.');
          } else if (err?.status === 415) {
            this.uploadError.set('Chỉ nhận ảnh JPEG, PNG, WebP hoặc GIF.');
          } else {
            this.uploadError.set('Tải ảnh lên không thành công, vui lòng thử lại.');
          }
        },
      });
  }
}
