import {
  Component,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { StudentPhotoService } from '../../core/student-photo.service';

@Component({
  selector: 'app-student-avatar',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div
      class="student-avatar-wrap"
      [class.student-avatar-wrap--square]="square"
      [style.width.px]="size"
      [style.height.px]="size"
      [style.fontSize.px]="fontSize()"
    >
      <img
        *ngIf="imageUrl() && !loadFailed(); else initialsTpl"
        [src]="imageUrl()!"
        [alt]="name || 'Student'"
        class="student-avatar-img"
        (error)="onImgError()"
      />
      <ng-template #initialsTpl>
        <span class="student-avatar-initials">{{ initials() }}</span>
      </ng-template>
    </div>
  `,
  styles: [`
    .student-avatar-wrap {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      overflow: hidden;
      background: linear-gradient(135deg, #013828 0%, #015C3A 100%);
      color: #D4AF37;
      font-weight: 700;
      flex-shrink: 0;
      border: 1.5px solid rgba(212, 175, 55, 0.45);
      user-select: none;
    }
    .student-avatar-wrap--square {
      border-radius: 12px;
    }
    .student-avatar-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .student-avatar-initials {
      line-height: 1;
      letter-spacing: 0.4px;
    }
  `],
})
export class StudentAvatarComponent implements OnChanges, OnDestroy {
  private photoService = inject(StudentPhotoService);

  /** Omit studentId for the logged-in student (uses /api/students/documents/Photo/file). */
  @Input() studentId?: number | null;
  @Input() name = '';
  @Input() hasPhoto?: boolean;
  @Input() photoVersion?: number | string | null;
  @Input() size = 36;
  @Input() square = false;

  imageUrl = signal<string | null>(null);
  loadFailed = signal<boolean>(false);

  private nameSig = signal<string>('');
  private sub: Subscription | null = null;
  private activeLoadedKey: {
    studentId?: number | null;
    version: number | string | null;
    size: 'thumb' | 'full';
  } | null = null;

  initials = computed(() => {
    const parts = (this.nameSig() || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'S';
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  });

  fontSize = computed(() => Math.max(11, Math.round(this.size * 0.38)));

  constructor() {
    // React automatically when the logged-in student's photoVersion changes after upload
    effect(() => {
      if (!this.studentId) {
        const myHas = this.photoService.myHasPhoto();
        const myVer = this.photoService.myPhotoVersion();
        if (myHas && myVer) {
          this.loadPhoto(myHas, myVer);
        }
      }
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['name']) {
      this.nameSig.set(this.name || '');
    }
    const effectiveHas = this.studentId ? !!this.hasPhoto : (this.hasPhoto ?? this.photoService.myHasPhoto());
    const effectiveVer = this.studentId ? (this.photoVersion ?? 0) : (this.photoVersion ?? this.photoService.myPhotoVersion());
    this.loadPhoto(effectiveHas, effectiveVer);
  }

  private loadPhoto(hasPhoto: boolean, version: number | string | null) {
    if (!hasPhoto) {
      this.releasePrevious();
      this.imageUrl.set(null);
      this.loadFailed.set(false);
      return;
    }

    const sizeKind: 'thumb' | 'full' = this.size <= 160 ? 'thumb' : 'full';
    if (
      this.activeLoadedKey &&
      this.activeLoadedKey.studentId === (this.studentId ?? null) &&
      this.activeLoadedKey.version === version &&
      this.activeLoadedKey.size === sizeKind
    ) {
      return;
    }

    this.sub?.unsubscribe();
    this.loadFailed.set(false);

    const reqId = this.studentId ?? null;
    this.sub = this.photoService.getObjectUrl(reqId, version, sizeKind).subscribe({
      next: (url) => {
        this.releasePrevious();
        this.activeLoadedKey = { studentId: reqId, version, size: sizeKind };
        this.imageUrl.set(url);
      },
      error: () => {
        this.imageUrl.set(null);
        this.loadFailed.set(true);
      },
    });
  }

  onImgError() {
    this.loadFailed.set(true);
  }

  private releasePrevious() {
    if (this.activeLoadedKey) {
      this.photoService.releaseKey(
        this.activeLoadedKey.studentId,
        this.activeLoadedKey.version,
        this.activeLoadedKey.size
      );
      this.activeLoadedKey = null;
    }
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.releasePrevious();
  }
}
