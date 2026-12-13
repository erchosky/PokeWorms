import { memo } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useOnlineStore } from '../store/useOnlineStore';

export const ToastContainer = memo(function ToastContainer() {
  const toasts = useOnlineStore((s) => s.toasts);
  const dismissToast = useOnlineStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      className="toast-stack pointer-events-none fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] short:bottom-auto short:top-[max(0.5rem,env(safe-area-inset-top))] short:max-w-xs"
      aria-live="polite"
      aria-relevant="additions text"
    >
      {toasts.map((t) => {
        const isErr = t.kind === 'error';
        const isOk = t.kind === 'success';
        return (
          <div
            key={t.id}
            role={isErr ? 'alert' : 'status'}
            className={`pointer-events-auto animate-fade-in-up flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl comic-border-sm text-xs sm:text-sm font-bold shadow-lg ${
              isErr
                ? 'bg-rose-950/95 text-rose-100 border-rose-500'
                : isOk
                  ? 'bg-emerald-950/95 text-emerald-100 border-emerald-500'
                  : 'bg-slate-900/95 text-slate-100 border-sky-500'
            }`}
          >
            {isErr ? (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            ) : isOk ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Cerrar notificación"
              className="p-0.5 rounded text-slate-300 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
});
