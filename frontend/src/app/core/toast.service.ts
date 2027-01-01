import { Injectable, signal } from '@angular/core';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastOptions {
  title?: string;
  duration?: number;
}

export interface ToastItem {
  id: number;
  type: ToastType;
  title?: string;
  message: string;
  duration: number;
  remaining: number;
  paused: boolean;
  startedAt: number;
  timerId?: ReturnType<typeof setTimeout>;
}

const MAX_TOASTS = 4;

@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  private readonly _toasts = signal<ToastItem[]>([]);
  readonly toasts = this._toasts.asReadonly();

  success(message: string, opts?: ToastOptions): number {
    return this.show('success', message, { duration: 4000, ...opts });
  }

  error(message: string, opts?: ToastOptions): number {
    return this.show('error', message, { duration: 6000, ...opts });
  }

  warning(message: string, opts?: ToastOptions): number {
    return this.show('warning', message, { duration: 4000, ...opts });
  }

  info(message: string, opts?: ToastOptions): number {
    return this.show('info', message, { duration: 4000, ...opts });
  }

  show(type: ToastType, message: string, opts?: ToastOptions): number {
    const duration = Math.max(500, opts?.duration ?? (type === 'error' ? 6000 : 4000));
    const id = this.nextId++;
    const item: ToastItem = {
      id,
      type,
      title: opts?.title,
      message,
      duration,
      remaining: duration,
      paused: false,
      startedAt: Date.now(),
    };
    item.timerId = setTimeout(() => this.dismiss(id), duration);

    this._toasts.update((list) => {
      const next = [...list, item];
      if (next.length > MAX_TOASTS) {
        const removed = next.shift();
        if (removed?.timerId) clearTimeout(removed.timerId);
      }
      return next;
    });

    return id;
  }

  pause(id: number): void {
    this._toasts.update((list) =>
      list.map((t) => {
        if (t.id !== id || t.paused) return t;
        if (t.timerId) clearTimeout(t.timerId);
        const elapsed = Date.now() - t.startedAt;
        return {
          ...t,
          paused: true,
          remaining: Math.max(0, t.remaining - elapsed),
          timerId: undefined,
        };
      })
    );
  }

  resume(id: number): void {
    this._toasts.update((list) =>
      list.map((t) => {
        if (t.id !== id || !t.paused) return t;
        const rem = Math.max(100, t.remaining);
        const timerId = setTimeout(() => this.dismiss(id), rem);
        return {
          ...t,
          paused: false,
          startedAt: Date.now(),
          timerId,
        };
      })
    );
  }

  dismiss(id: number): void {
    this._toasts.update((list) => {
      const target = list.find((t) => t.id === id);
      if (target?.timerId) clearTimeout(target.timerId);
      return list.filter((t) => t.id !== id);
    });
  }
}
