/**
 * Lightweight client error reporter & structured diagnostic logger.
 * Captures uncaught window errors, unhandled promise rejections, and explicit
 * recoverable failures so silent catches leave an inspectable trace and can be
 * forwarded to `/api/telemetry/client-error` in production.
 */
export interface ClientErrorRecord {
  ts: number;
  context: string;
  message: string;
  stack?: string;
}

const MAX_RECENT_ERRORS = 40;
const recentErrors: ClientErrorRecord[] = [];
let installed = false;
let lastPostAt = 0;

export function reportClientError(context: string, err: unknown, sendRemote: boolean = false): void {
  const message =
    err instanceof Error ? err.message : typeof err === 'string' ? err : String(err ?? 'Unknown error');
  const stack = err instanceof Error ? err.stack?.slice(0, 600) : undefined;
  const entry: ClientErrorRecord = {
    ts: Date.now(),
    context,
    message: message.slice(0, 300),
    stack,
  };
  recentErrors.push(entry);
  if (recentErrors.length > MAX_RECENT_ERRORS) {
    recentErrors.shift();
  }
  if (typeof console !== 'undefined' && typeof console.warn === 'function') {
    console.warn(`[PokéWorms:${context}]`, message);
  }
  if (sendRemote && typeof window !== 'undefined' && typeof fetch === 'function') {
    const now = Date.now();
    if (now - lastPostAt < 4000) return;
    lastPostAt = now;
    try {
      const origin = window.location.origin;
      if (origin && origin.startsWith('http')) {
        void fetch(`${origin}/api/telemetry/client-error`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            context: entry.context,
            message: entry.message,
            stack: entry.stack,
            ua: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 160) : '',
          }),
          keepalive: true,
        }).catch(() => undefined);
      }
    } catch {
      // Never recurse from error reporting
    }
  }
}

export function getRecentClientErrors(): readonly ClientErrorRecord[] {
  return recentErrors;
}

export function installGlobalErrorHandlers(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (ev) => {
    reportClientError('window.error', ev.error ?? ev.message, true);
  });
  window.addEventListener('unhandledrejection', (ev) => {
    reportClientError('unhandledrejection', ev.reason, true);
  });
}
