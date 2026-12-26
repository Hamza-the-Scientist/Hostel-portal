import { Component, ElementRef, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { finalize, timeout } from 'rxjs';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-student-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule],
  templateUrl: './student-login.component.html',
  styles: [`
    .login-container { max-width: 420px; width: 100%; margin: 0.5rem auto 0; padding: 1.75rem 2rem; border-radius: var(--radius-card); box-shadow: 0 20px 40px rgba(0, 0, 0, 0.12); background: rgba(255, 255, 255, 0.95); backdrop-filter: blur(10px); color: var(--color-text-main); border: 1px solid rgba(255, 255, 255, 0.8); }
    .form-group { margin-bottom: 1rem; }
    label { display: block; margin-bottom: 0.4rem; font-weight: 600; color: var(--color-text-main); }
    input { width: 100%; padding: 0.7rem 0.9rem; border: 1.5px solid var(--color-border); border-radius: var(--radius-btn); box-sizing: border-box; font-size: 0.95rem; color: var(--color-text-main); }
    input:focus { outline: none; border-color: var(--color-primary); box-shadow: 0 0 0 3px rgba(1, 92, 58, 0.15); }
    .password-input-wrapper { position: relative; display: flex; align-items: center; }
    .password-input-wrapper input { padding-right: 3rem; }
    .toggle-password-btn { position: absolute; right: 0.75rem; background: transparent !important; border: none !important; padding: 0.25rem !important; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: none !important; width: auto !important; height: auto !important; min-height: 0 !important; }
    .toggle-password-btn:hover svg { stroke: var(--color-primary); }
    .error { color: #dc3545; font-size: 0.85rem; margin-top: 0.25rem; }
    .btn-submit { width: 100%; padding: 0.8rem; background: var(--color-primary); color: white; border: none; border-radius: var(--radius-btn); font-size: 1rem; font-weight: 700; cursor: pointer; transition: background 0.2s ease; margin-top: 0.25rem; box-shadow: var(--shadow-sm); }
    .btn-submit:hover:not(:disabled) { background: var(--color-primary-dark); }
    .btn-submit:disabled { background: #94A3B8; cursor: not-allowed; }
    .server-error { display: flex; align-items: flex-start; gap: 0.55rem; background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; border-radius: var(--radius-btn); padding: 0.75rem 0.9rem; margin-bottom: 1rem; font-weight: 600; font-size: 0.9rem; line-height: 1.4; }
    .server-error:focus { outline: 2px solid #b91c1c; outline-offset: 2px; }
    .auth-subtext { text-align: center; margin-top: 1.25rem; font-size: 0.9rem; color: var(--color-text-muted); }
    .auth-subtext p { color: var(--color-text-muted); margin: 0.35rem 0; font-weight: 500; }
    .auth-subtext a { color: var(--color-primary); font-weight: 700; text-decoration: underline; }
    .auth-subtext a:hover { color: var(--color-primary-dark); }
  `]
})
export class StudentLoginComponent {
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);

  @ViewChild('errorAlert') errorAlert?: ElementRef<HTMLDivElement>;

  showPassword = false;

  loginForm = this.fb.group({
    cnic: ['', [Validators.required, Validators.pattern('^[0-9]{13}$')]],
    password: ['', [Validators.required]]
  });

  serverError = '';
  isLoading = false;

  onSubmit() {
    if (this.loginForm.invalid || this.isLoading) return;

    this.serverError = '';
    this.isLoading = true;

    const cleanCnic = (this.loginForm.value.cnic || '').replace(/\D/g, '');

    this.authService.loginStudent({
      cnic: cleanCnic,
      password: this.loginForm.value.password!
    }).pipe(
      timeout(15000),
      finalize(() => {
        this.isLoading = false;
      })
    ).subscribe({
      next: () => {
        this.router.navigate(['/student/dashboard']);
      },
      error: (err) => {
        this.loginForm.patchValue({ password: '' });
        this.loginForm.get('password')?.markAsUntouched();

        if (err?.name === 'TimeoutError' || err?.status === 0) {
          this.serverError = 'Cannot reach the server. Please try again.';
        } else {
          this.serverError = err?.error?.message || 'Invalid CNIC or password.';
        }

        setTimeout(() => this.errorAlert?.nativeElement?.focus(), 0);
      }
    });
  }
}
