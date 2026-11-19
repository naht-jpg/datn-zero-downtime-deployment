import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UserService } from '../../core/auth/services/user.service';
import { ListErrorsComponent } from '../../shared/components/list-errors.component';
import { Errors } from '../../core/models/errors.model';
import { UiStateService } from '../../core/ui/ui-state.service';
import { FontSizePref, PageSizePref, PreferencesService, ThemePref } from '../../core/preferences.service';
import { LibraryService } from '../extras/library.service';
import { DefaultImagePipe } from '../../shared/pipes/default-image.pipe';
import { onAvatarError } from '../../shared/avatar';
import { checkImageFile, ImageApiService } from '../../shared/image-api.service';

interface ProfileForm {
  image: FormControl<string>;
  username: FormControl<string>;
  bio: FormControl<string>;
}
interface AccountForm {
  email: FormControl<string>;
  password: FormControl<string>;
  confirm: FormControl<string>;
}

/** Mật khẩu mới: để trống là không đổi; nếu nhập thì tối thiểu 8 ký tự và hai ô phải khớp. */
function passwordRules(group: AbstractControl): ValidationErrors | null {
  const pass = group.get('password')?.value || '';
  const confirm = group.get('confirm')?.value || '';
  if (!pass && !confirm) return null;
  if (pass.length < 8) return { tooShort: true };
  if (pass !== confirm) return { mismatch: true };
  return null;
}

export const SETTINGS_SECTIONS = [
  ['ho-so', 'Hồ sơ', 'ion-person'],
  ['tai-khoan', 'Tài khoản', 'ion-key'],
  ['giao-dien', 'Giao diện', 'ion-paintbrush'],
  ['doc-bai', 'Đọc bài', 'ion-ios-book'],
  ['thong-bao', 'Thông báo', 'ion-ios-bell'],
  ['du-lieu', 'Dữ liệu và phiên đăng nhập', 'ion-ios-cog'],
] as const;

@Component({
  selector: 'app-settings-page',
  templateUrl: './settings.component.html',
  imports: [ListErrorsComponent, ReactiveFormsModule, DefaultImagePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SettingsComponent implements OnInit {
  private readonly userService = inject(UserService);
  private readonly ui = inject(UiStateService);
  private readonly images = inject(ImageApiService);
  private readonly destroyRef = inject(DestroyRef);
  readonly prefs = inject(PreferencesService);
  readonly library = inject(LibraryService);
  readonly onAvatarError = onAvatarError;
  readonly sections = SETTINGS_SECTIONS;

  readonly themes: [ThemePref, string][] = [
    ['light', 'Sáng'],
    ['dark', 'Tối'],
    ['system', 'Theo hệ thống'],
  ];
  readonly fontSizes: [FontSizePref, string][] = [
    ['sm', 'Nhỏ'],
    ['md', 'Vừa'],
    ['lg', 'Lớn'],
  ];
  readonly pageSizes: PageSizePref[] = [10, 20, 50];

  profileForm = new FormGroup<ProfileForm>({
    image: new FormControl('', { nonNullable: true }),
    username: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    bio: new FormControl('', { nonNullable: true }),
  });
  accountForm = new FormGroup<AccountForm>(
    {
      email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
      password: new FormControl('', { nonNullable: true }),
      confirm: new FormControl('', { nonNullable: true }),
    },
    { validators: passwordRules },
  );

  profileErrors = signal<Errors | null>(null);
  accountErrors = signal<Errors | null>(null);
  savingProfile = signal(false);
  savingAccount = signal(false);
  username = signal('');
  imagePreview = signal('');

  /** null: chưa biết; false: máy chủ chưa có API ảnh (404) nên hiện ô nhập đường dẫn như cũ. */
  imageApi = signal<boolean | null>(null);
  showUrlInput = signal(false);
  uploading = signal(false);
  uploadPercent = signal(0);
  uploadError = signal('');

  ngOnInit(): void {
    const user = this.userService.getCurrentUserSync();
    if (user) {
      this.profileForm.patchValue({ image: user.image ?? '', username: user.username, bio: user.bio ?? '' });
      this.accountForm.patchValue({ email: user.email });
      this.username.set(user.username);
      this.imagePreview.set(user.image ?? '');
    }
    this.profileForm.controls.image.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(v => this.imagePreview.set(v));
  }

  jump(id: string): void {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- Hồ sơ ----------

  onPickImage(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const problem = checkImageFile(file);
    if (problem) {
      this.uploadError.set(problem);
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
            this.imageApi.set(true);
            this.uploading.set(false);
            this.profileForm.patchValue({ image: ev.body.image.url });
            this.profileForm.markAsDirty();
            this.ui.toast('Đã tải ảnh lên. Bấm "Lưu hồ sơ" để dùng ảnh này.', 'info');
          }
        },
        error: err => {
          this.uploading.set(false);
          if (err?.status === 404) {
            this.imageApi.set(false);
            this.showUrlInput.set(true);
            this.uploadError.set('Máy chủ hiện tại chưa hỗ trợ tải ảnh lên. Hãy dán đường dẫn ảnh vào ô bên dưới.');
          } else if (err?.status === 413) {
            this.uploadError.set('Ảnh quá lớn, tối đa 2 MB.');
          } else if (err?.status === 415) {
            this.uploadError.set('Chỉ nhận ảnh JPEG, PNG, WebP hoặc GIF.');
          } else {
            this.uploadError.set(this.firstError(err) || 'Tải ảnh lên không thành công, vui lòng thử lại.');
          }
        },
      });
  }

  removeImage(): void {
    this.profileForm.patchValue({ image: '' });
    this.profileForm.markAsDirty();
  }

  saveProfile(): void {
    if (this.profileForm.invalid || this.savingProfile()) return;
    this.savingProfile.set(true);
    this.profileErrors.set(null);
    const v = this.profileForm.getRawValue();
    this.userService
      .update({ image: v.image.trim(), username: v.username.trim(), bio: v.bio })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ user }) => {
          this.savingProfile.set(false);
          this.username.set(user.username);
          this.profileForm.markAsPristine();
          this.ui.toast('Đã lưu cài đặt.', 'ok');
        },
        error: err => {
          this.savingProfile.set(false);
          this.profileErrors.set(err);
        },
      });
  }

  // ---------- Tài khoản ----------

  saveAccount(): void {
    if (this.accountForm.invalid || this.savingAccount()) return;
    this.savingAccount.set(true);
    this.accountErrors.set(null);
    const v = this.accountForm.getRawValue();
    this.userService
      .update({ email: v.email.trim(), ...(v.password ? { password: v.password } : {}) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.savingAccount.set(false);
          this.accountForm.patchValue({ password: '', confirm: '' });
          this.accountForm.markAsPristine();
          this.ui.toast('Đã lưu cài đặt.', 'ok');
        },
        error: err => {
          this.savingAccount.set(false);
          this.accountErrors.set(err);
        },
      });
  }

  // ---------- Giao diện, đọc bài, thông báo (lưu trong trình duyệt) ----------

  setTheme(theme: ThemePref): void {
    this.prefs.update({ theme });
    this.saved();
  }
  setFontSize(fontSize: FontSizePref): void {
    this.prefs.update({ fontSize });
    this.saved();
  }
  setPageSize(pageSize: PageSizePref): void {
    this.prefs.update({ pageSize });
    this.saved();
  }
  setPoll(on: boolean): void {
    this.prefs.update({ pollNotifications: on });
    this.saved();
  }
  setFeedNotifier(on: boolean): void {
    this.prefs.update({ feedNotifier: on });
    this.saved();
  }

  // ---------- Dữ liệu ----------

  clearHistory(): void {
    this.library.clearHistory();
    this.ui.toast('Đã xoá lịch sử "Đã xem gần đây".', 'ok');
  }

  logout(): void {
    this.userService.logout();
    this.ui.toast('Đã đăng xuất.', 'ok', 2500);
  }

  private saved(): void {
    this.ui.toast('Đã lưu cài đặt.', 'ok', 2000);
  }

  private firstError(err: any): string {
    const errs = err?.errors;
    if (!errs || typeof errs !== 'object') return '';
    const [k, v] = Object.entries(errs)[0] || [];
    return k ? `${k}: ${Array.isArray(v) ? v.join(', ') : v}` : '';
  }
}
