import { useSyncExternalStore } from 'react';
import { Cloud, CloudOff, Loader2, UserRound } from 'lucide-react';
import { getCloudSyncStatus, subscribeCloudSync } from '../../net/cloudSync';
import { useOnlineStore } from '../../store/useOnlineStore';

/**
 * Main-menu account button (bottom navigation row): an invitation to sign in, or who is signed
 * in and whether the save is in the cloud. Opens "Mi perfil".
 */
export function AccountNavButton({
  onOpen,
  onIntent,
  language,
}: {
  onOpen: () => void;
  onIntent?: () => void;
  language: 'es' | 'en';
}) {
  const account = useOnlineStore((s) => s.account);
  const cloud = useSyncExternalStore(subscribeCloudSync, getCloudSyncStatus, getCloudSyncStatus);
  const es = language !== 'en';

  const icon = !account ? (
    <UserRound className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
  ) : cloud.state === 'syncing' ? (
    <Loader2 className="w-3.5 h-3.5 text-sky-300 animate-spin" aria-hidden="true" />
  ) : cloud.state === 'error' ? (
    <CloudOff className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
  ) : (
    <Cloud className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
  );

  const title = !account
    ? es
      ? 'Iniciar sesión: guarda tu historia y tu nivel en tu cuenta'
      : 'Sign in: keep your story and level in your account'
    : cloud.state === 'error'
      ? es
        ? `${account.displayName} · Sin conexión, se guardará al volver`
        : `${account.displayName} · Offline, will save later`
      : es
        ? `${account.displayName} · Progreso guardado en tu cuenta`
        : `${account.displayName} · Progress saved to your account`;

  return (
    <button
      type="button"
      onPointerEnter={onIntent}
      onFocus={onIntent}
      onClick={onOpen}
      title={title}
      aria-label={title}
      className="relative flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg bg-slate-950/85 hover:bg-slate-800/95 border border-white/10 hover:border-white/25 text-white font-extrabold text-[0.6875rem] cursor-pointer transition-colors min-w-0"
    >
      {icon}
      <span className="truncate max-w-full">{account ? account.displayName : es ? 'Entrar' : 'Sign in'}</span>
      {!account && (
        <span className="absolute -top-1.5 -right-1 px-1 py-px rounded-full text-[0.5rem] font-black leading-tight border bg-sky-400 text-slate-950 border-slate-950">
          {es ? 'Cuenta' : 'Account'}
        </span>
      )}
    </button>
  );
}
