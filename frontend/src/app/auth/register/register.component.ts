import { Component, ElementRef, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { finalize, timeout } from 'rxjs';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule],
  templateUrl: './register.component.html',
  styles: [`
    .register-container {
      max-width: 620px;
      margin: 0.5rem auto 0;
      padding: 1.75rem 2rem;
      border-radius: var(--radius-card);
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.12);
      background: rgba(255, 255, 255, 0.95);
      backdrop-filter: blur(10px);
      border: 1px solid rgba(255, 255, 255, 0.8);
    }
    .header-box { text-align: center; margin-bottom: 2rem; }
    .verify-badge {
      display: inline-block;
      background: #F4FBF7;
      color: var(--color-primary);
      border: 1px solid rgba(1, 92, 58, 0.2);
      padding: 0.35rem 0.9rem;
      border-radius: 20px;
      font-size: 0.85rem;
      font-weight: 700;
      margin-bottom: 0.75rem;
    }
    .subtitle { color: var(--color-text-muted); font-size: 0.92rem; margin-top: 0.5rem; }
    .form-row { display: flex; gap: 1rem; margin-bottom: 1.25rem; }
    .form-group { flex: 1; }
    .form-group.full { margin-bottom: 1.25rem; }
    label { display: block; margin-bottom: 0.4rem; font-weight: 600; font-size: 0.88rem; color: var(--color-text-main); }
    input, select {
      width: 100%;
      padding: 0.75rem;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-btn);
      box-sizing: border-box;
      font-size: 0.95rem;
      color: var(--color-text-main);
      transition: border-color 0.2s;
    }
    input:focus, select:focus { outline: none; border-color: var(--color-primary); box-shadow: 0 0 0 3px rgba(1, 92, 58, 0.15); }
    .password-input-wrapper { position: relative; display: flex; align-items: center; }
    .password-input-wrapper input { padding-right: 3rem; }
    .toggle-password-btn { position: absolute; right: 0.75rem; background: transparent !important; border: none !important; padding: 0.25rem !important; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: none !important; width: auto !important; height: auto !important; min-height: 0 !important; }
    .toggle-password-btn:hover svg { stroke: var(--color-primary); }
    .error { color: #d32f2f; font-size: 0.82rem; margin-top: 0.3rem; }
    .info-note {
      background: #F4FBF7;
      padding: 0.85rem;
      border-radius: 6px;
      font-size: 0.86rem;
      color: var(--color-text-muted);
      border-left: 4px solid var(--color-primary);
      margin-bottom: 1.5rem;
    }
    .btn-submit {
      width: 100%;
      padding: 0.85rem;
      background: var(--color-primary);
      color: white;
      border: none;
      border-radius: var(--radius-btn);
      font-size: 1rem;
      font-weight: 700;
      cursor: pointer;
      transition: background 0.2s;
      box-shadow: var(--shadow-sm);
    }
    .btn-submit:hover:not(:disabled) { background: var(--color-primary-dark); }
    .btn-submit:disabled { background: #9e9e9e; cursor: not-allowed; }
    .server-error {
      display: flex;
      align-items: flex-start;
      gap: 0.6rem;
      background: #fef2f2;
      color: #b91c1c;
      padding: 0.85rem 1rem;
      border-radius: 6px;
      margin-bottom: 1.5rem;
      font-weight: 600;
      font-size: 0.9rem;
      border: 1px solid #fecaca;
      line-height: 1.45;
    }
    .server-error:focus { outline: 2px solid #b91c1c; outline-offset: 2px; }
    .server-error a { color: #015C3A; font-weight: 700; text-decoration: underline; margin-left: 0.35rem; }
    .login-link { text-align: center; margin-top: 1.5rem; font-size: 0.95rem; color: var(--color-text-muted); font-weight: 500; }
    .login-link a { color: var(--color-primary); font-weight: 700; text-decoration: underline; }
    .login-link a:hover { color: var(--color-primary-dark); }
  `]
})
export class RegisterComponent {
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);

  @ViewChild('errorAlert') errorAlert?: ElementRef<HTMLDivElement>;

  showPassword = false;

  registerForm = this.fb.group({
    cnic: ['', [Validators.required, Validators.pattern('^[0-9]{13}$')]],
    registrationNumber: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    phoneNumber: ['', [Validators.required]],
    password: ['', [Validators.required, Validators.minLength(6)]]
  });

  serverError = '';
  showSignInLink = false;
  isLoading = false;

  onSubmit() {
    if (this.registerForm.invalid || this.isLoading) return;

    this.serverError = '';
    this.showSignInLink = false;
    this.isLoading = true;

    const data = this.registerForm.value;

    this.authService.registerStudent({
      firstName: '', // Handled server-side via verification
      lastName: '',  // Handled server-side via verification
      email: (data.email || '').trim(),
      password: data.password!,
      phoneNumber: (data.phoneNumber || '').trim(),
      registrationNumber: (data.registrationNumber || '').trim().toUpperCase().replace(/\s+/g, ' '),
      cnic: (data.cnic || '').replace(/\D/g, ''),
      gender: 0,
      dateOfBirth: '2000-01-01'
    }).pipe(
      timeout(15000),
      finalize(() => {
        this.isLoading = false;
      })
    ).subscribe({
      next: () => {
        this.router.navigate(['/student/profile']);
      },
      error: (err) => {
        this.registerForm.patchValue({ password: '' });
        this.registerForm.get('password')?.markAsUntouched();

        if (err?.name === 'TimeoutError' || err?.status === 0) {
          this.serverError = 'Cannot reach the server. Please try again.';
        } else if (err?.error?.errors) {
          const messages: string[] = [];
          if (Array.isArray(err.error.errors)) {
            for (const item of err.error.errors) {
              if (item?.msg) messages.push(item.msg);
              else if (typeof item === 'string') messages.push(item);
            }
          } else {
            for (const key of Object.keys(err.error.errors)) {
              const val = err.error.errors[key];
              if (Array.isArray(val)) messages.push(...val);
              else if (typeof val === 'string') messages.push(val);
            }
          }
          this.serverError = messages.join(' ') || err?.error?.message || 'Validation failed.';
        } else {
          this.serverError = err?.error?.message || 'Verification or registration failed. Please check your CNIC and Roll Number.';
        }

        if (err?.status === 409 && (err?.error?.code === 'ALREADY_REGISTERED' || this.serverError.toLowerCase().includes('already registered'))) {
          this.showSignInLink = true;
        }

        setTimeout(() => this.errorAlert?.nativeElement?.focus(), 0);
      }
    });
  }
}
