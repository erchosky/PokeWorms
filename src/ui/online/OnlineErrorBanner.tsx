import React from 'react';
import { RefreshCw, WifiOff, ServerCrash, Users } from 'lucide-react';
import { AppLanguage, tr } from '../../i18n';

interface Props {
  error: string | null;
  language: AppLanguage;
  onRetry?: () => void;
  retrying?: boolean;
  onDismiss?: () => void;
}

export function classifyOnlineError(raw: string, lang: AppLanguage): {
  kind: 'offline' | 'server_down' | 'room_full' | 'generic';
  message: string;
} {
  const lower = raw.toLowerCase();
  if (
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    lower.includes('offline') ||
    lower.includes('network') ||
    lower.includes('internet') ||
    lower.includes('sin conexión')
  ) {
    return { kind: 'offline', message: tr('online.err.offline', lang) };
  }
  if (lower.includes('full') || lower.includes('llena') || lower.includes('maxclients')) {
    return { kind: 'room_full', message: tr('online.err.roomFull', lang) };
  }
  if (
    lower.includes('econnrefused') ||
    lower.includes('timeout') ||
    lower.includes('failed to fetch') ||
    lower.includes('unreachable') ||
    lower.includes('websocket') ||
    lower.includes('502') ||
    lower.includes('503')
  ) {
    return { kind: 'server_down', message: tr('online.err.serverDown', lang) };
  }
  return { kind: 'generic', message: raw || tr('online.err.generic', lang) };
}

export const OnlineErrorBanner: React.FC<Props> = ({ error, language, onRetry, retrying, onDismiss }) => {
  if (!error) return null;
  const info = classifyOnlineError(error, language);
  const Icon =
    info.kind === 'offline' ? WifiOff : info.kind === 'room_full' ? Users : ServerCrash;

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-rose-950/90 border-2 border-rose-500 text-rose-100 shadow-lg"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <Icon className="w-5 h-5 text-rose-300 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-black">{info.message}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {onRetry && (
          <button
            type="button"
            disabled={retrying}
            aria-busy={retrying}
            onClick={onRetry}
            className="min-h-11 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer transition-transform active:scale-95"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true" />
            {tr('online.retry', language)}
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={tr('confirm.cancel', language)}
            className="px-2.5 py-1.5 rounded-xl bg-rose-900/80 hover:bg-rose-800 text-xs font-bold text-rose-100 cursor-pointer"
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
};
