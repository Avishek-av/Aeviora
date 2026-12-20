import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import type { ToastMessage } from '../types';

interface ToastHostProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastHost({ toasts, onDismiss }: ToastHostProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const tone = toast.tone ?? 'success';
        const icon =
          tone === 'error' ? (
            <AlertCircle className="w-4 h-4 text-[#8F3E2E] shrink-0" />
          ) : tone === 'info' ? (
            <Info className="w-4 h-4 text-[#6E5641] shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#4A392B] shrink-0" />
          );

        return (
          <div
            key={toast.id}
            className="flex items-start gap-3 px-4 py-3 stone-card border rounded-lg text-sm text-[#231D19]"
          >
            <div className="mt-0.5">{icon}</div>
            <p className="flex-1 leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="text-[#85786B] hover:text-[#231D19] transition-colors p-0.5"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
