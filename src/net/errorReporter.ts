import { getDefaultServerUrl } from './onlineStorage';

/**
 * Lightweight client error reporter & structured diagnostic logger.
 * Captures uncaught window errors, unhandled promise rejections, React ErrorBoundary
 * faults, and game loop crashes with bounded ring buffer + batched remote delivery.
 */
export interface ClientErrorRecord {
  ts: number;
  context: string;
  message: string;
  stack?: string;
  transitionLog?: string[];
}

const MAX_RECENT_ERRORS = 40;
const recentRing: (ClientErrorRecord | undefined)[] = new Array(MAX_RECENT_ERRORS);
let ringHead = 0;
let ringCount = 0;
let installed = false;
let lastPostAt = 0;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const pendingRemoteBatch: ClientErrorRecord[] = [];
// Enabled automatically ONLY in production browser builds: `npm run dev` and tests never post
// developer errors to the server (they show in the console instead).
const buildEnv = (import.meta as { env?: { DEV?: boolean; PROD?: boolean; MODE?: string } }).env;
const remoteTelemetryEnabled =
  typeof window !== 'undefined' && Boolean(buildEnv?.PROD) && buildEnv?.MODE !== 'test';
let lastWarnKey = '';
let lastWarnAt = 0;

function flushRemoteBatch(): void {
  flushTimer = null;
  if (
    !remoteTelemetryEnabled ||
    pendingRemoteBatch.length === 0 ||
    typeof window === 'undefined' ||
    typeof fetch !== 'function'
  ) {
    pendingRemoteBatch.length = 0;
    return;
  }
  const batch = pendingRemoteBatch.splice(0, 8);
  lastPostAt = Date.now();
  try {
    const serverBase = getDefaultServerUrl().replace(/\/+$/, '');
    if (serverBase && serverBase.startsWith('http')) {
      const lead = batch[0];
      const combinedMessage =
        batch.length === 1
          ? lead.message
          : `${lead.message} (+${batch.length - 1} more: ${batch.slice(1).map((b) => b.context).join(', ')})`.slice(0, 300);
      const stackParts: string[] = [];
      if (lead.stack) stackParts.push(lead.stack);
      if (lead.transitionLog && lead.transitionLog.length > 0) {
        stackParts.push(`transitions: ${lead.transitionLog.slice(-10).join(' -> ')}`);
      }
      void fetch(`${serverBase}/api/telemetry/client-error`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: lead.context,
          context: lead.context,
          message: combinedMessage,
          source: lead.context,
          stack: stackParts.join('\n').slice(0, 800) || undefined,
        }),
        keepalive: true,
      }).catch(() => undefined);
    }
  } catch {
    // Never recurse from error reporting
  }
}

/** Readable message for anything thrown: rejected promises and events are often plain objects. */
function describeError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  if (err === null || err === undefined) return 'Unknown error';
  if (typeof err === 'object') {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string') return msg;
    try {
      return JSON.stringify(err).slice(0, 300);
    } catch {
      return Object.prototype.toString.call(err);
    }
  }
  return String(err as number | boolean | bigint | symbol);
}

export function reportClientError(
  context: string,
  err: unknown,
  sendRemote: boolean = false,
  transitionLog?: readonly string[],
): void {
  const message = describeError(err);
  const stack = err instanceof Error ? err.stack?.slice(0, 600) : undefined;
  const now = Date.now();
  const entry: ClientErrorRecord = {
    ts: now,
    context: context.slice(0, 60),
    message: message.slice(0, 300),
    stack,
    transitionLog: transitionLog ? transitionLog.slice(-12) : undefined,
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

  if (sendRemote && remoteTelemetryEnabled && typeof window !== 'undefined' && typeof fetch === 'function') {
    if (pendingRemoteBatch.length < 16) {
      pendingRemoteBatch.push(entry);
    }
    const elapsed = now - lastPostAt;
    if (elapsed >= 4000) {
      flushRemoteBatch();
    } else if (flushTimer === null) {
      flushTimer = setTimeout(flushRemoteBatch, Math.max(250, 4000 - elapsed));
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
