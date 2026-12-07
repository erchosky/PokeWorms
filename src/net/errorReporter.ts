import { getDefaultServerUrl } from './onlineStorage';

/**
 * Lightweight client error reporter & structured diagnostic logger.
 * Captures uncaught window errors, unhandled promise rejections, and explicit
 * recoverable failures using a bounded ring buffer and deduplicated warnings.
 * Only forwards remote telemetry when explicitly enabled (never silently offline).
 */
export interface ClientErrorRecord {
  ts: number;
  context: string;
  message: string;
  stack?: string;
}

const MAX_RECENT_ERRORS = 40;
const recentRing: (ClientErrorRecord | undefined)[] = new Array(MAX_RECENT_ERRORS);
let ringHead = 0;
let ringCount = 0;
let installed = false;
let lastPostAt = 0;
let remoteTelemetryEnabled = false;
let lastWarnKey = '';
let lastWarnAt = 0;

export function setRemoteErrorTelemetryEnabled(enabled: boolean): void {
  remoteTelemetryEnabled = enabled;
}

export function reportClientError(
  context: string,
  err: unknown,
  sendRemote: boolean = false,
): void {
  const message =
    err instanceof Error ? err.message : typeof err === 'string' ? err : String(err ?? 'Unknown error');
  const stack = err instanceof Error ? err.stack?.slice(0, 600) : undefined;
  const now = Date.now();
  const entry: ClientErrorRecord = {
    ts: now,
    context: context.slice(0, 60),
    message: message.slice(0, 300),
    stack,
  };
  recentRing[ringHead] = entry;
  ringHead = (ringHead + 1) % MAX_RECENT_ERRORS;
  if (ringCount < MAX_RECENT_ERRORS) ringCount++;

  const warnKey = `${entry.context}:${entry.message}`;
  if (
    (warnKey !== lastWarnKey || now - lastWarnAt > 5000) &&
    typeof console !== 'undefined' &&
    typeof console.warn === 'function'
  ) {
    lastWarnKey = warnKey;
    lastWarnAt = now;
    console.warn(`[PokéWorms:${entry.context}]`, entry.message);
  }

  if (
    sendRemote &&
    remoteTelemetryEnabled &&
    typeof window !== 'undefined' &&
    typeof fetch === 'function'
  ) {
    if (now - lastPostAt < 4000) return;
    lastPostAt = now;
    try {
      const serverBase = getDefaultServerUrl().replace(/\/+$/, '');
      if (serverBase && serverBase.startsWith('http')) {
        void fetch(`${serverBase}/api/telemetry/client-error`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: entry.context,
            context: entry.context,
            message: entry.message,
            source: entry.context,
            stack: entry.stack,
          }),
          keepalive: true,
        }).catch(() => undefined);
      }
    } catch {
      // Never recurse from error reporting
    }
  }
}

export function getRecentClientErrors(): ClientErrorRecord[] {
  const out: ClientErrorRecord[] = [];
  const start = ringCount < MAX_RECENT_ERRORS ? 0 : ringHead;
  for (let i = 0; i < ringCount; i++) {
    const rec = recentRing[(start + i) % MAX_RECENT_ERRORS];
    if (rec) out.push(rec);
  }
  return out;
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
