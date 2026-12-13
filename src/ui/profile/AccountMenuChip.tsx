import { useSyncExternalStore } from 'react';
import { Cloud, CloudOff, Loader2, UserRound } from 'lucide-react';
import { getCloudSyncStatus, subscribeCloudSync } from '../../net/cloudSync';
import { getRankTierForElo, RANK_TIERS } from '../../net/protocol';
import { useOnlineStore } from '../../store/useOnlineStore';

/**
 * Main-menu account strip: who is signed in and whether the save is in the cloud, or an
 * invitation to sign in. Opens "Mi perfil".
 */
export function AccountMenuChip({ onOpen, language }: { onOpen: () => void; language: 'es' | 'en' }) {
  const account = useOnlineStore((s) => s.account);
  const cloud = useSyncExternalStore(subscribeCloudSync, getCloudSyncStatus, getCloudSyncStatus);
  const es = language !== 'en';

  if (!account) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="trainer-account w-full flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/85 hover:bg-slate-900/95 border border-sky-400/40 hover:border-sky-300/80 text-left cursor-pointer transition-colors"
      >
        <UserRound className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
        <span className="min-w-0 leading-tight">
          <span className="block text-[0.75rem] font-black text-white">
            {es ? 'Mi perfil · Iniciar sesión' : 'My profile · Sign in'}
          </span>
          <span className="block text-[0.625rem] font-bold text-slate-400 truncate">
            {es ? 'Guarda tu historia y tu nivel en tu cuenta' : 'Keep your story and level in your account'}
          </span>
        </span>
      </button>
    );
  }

  const best = [account.stats1v1, account.stats4v4]
    .filter((s) => s.wins + s.losses + s.draws > 0)
    .map((s) => getRankTierForElo(s.elo))
    .sort((a, b) => RANK_TIERS.indexOf(b) - RANK_TIERS.indexOf(a))[0];

  return (
    <button
      type="button"
      onClick={onOpen}
      className="trainer-account w-full flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/85 hover:bg-slate-900/95 border border-white/10 hover:border-white/25 text-left cursor-pointer transition-colors"
      title={es ? 'Ver mi perfil y mi cuenta' : 'My profile and account'}
    >
      {cloud.state === 'syncing' ? (
        <Loader2 className="w-4 h-4 text-sky-300 animate-spin shrink-0" aria-hidden="true" />
      ) : cloud.state === 'error' ? (
        <CloudOff className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
      ) : (
        <Cloud className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
      )}
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block text-[0.75rem] font-black text-white truncate">{account.displayName}</span>
        <span className="block text-[0.625rem] font-bold text-slate-400 truncate">
          {cloud.state === 'error'
            ? es ? 'Sin conexión · se guardará al volver' : 'Offline · will save later'
            : es ? 'Progreso guardado en tu cuenta' : 'Progress saved to your account'}
        </span>
      </span>
      {best && (
        <span
          className="px-1.5 py-px rounded-md border text-[0.625rem] font-black shrink-0"
          style={{ borderColor: best.color, color: best.color }}
        >
          {best.label}
        </span>
      )}
    </button>
  );
}
