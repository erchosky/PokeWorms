import { useState } from 'react';
import { MailPlus } from 'lucide-react';
import { useOnlineStore } from '../../../store/useOnlineStore';
import { PRESENCE_META } from './presenceMeta';

export function InviteFriendsStrip() {
  const account = useOnlineStore((s) => s.account);
  const friendsOverview = useOnlineStore((s) => s.friendsOverview);
  const inviteFriendToCurrent = useOnlineStore((s) => s.inviteFriendToCurrent);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});

  if (!account || friendsOverview.friends.length === 0) return null;

  const handleInvite = async (fid: string) => {
    await inviteFriendToCurrent(fid);
    setSentIds((s) => ({ ...s, [fid]: true }));
    window.setTimeout(() => {
      setSentIds((s) => ({ ...s, [fid]: false }));
    }, 3000);
  };

  return (
    <div className="bg-slate-900/90 rounded-2xl comic-border p-3.5 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-black uppercase tracking-wider text-fuchsia-300 inline-flex items-center gap-1.5">
          <MailPlus className="w-4 h-4" /> Invitar Amigos a esta Sala/Grupo
        </span>
        <span className="text-[0.6875rem] font-bold text-slate-400">
          {friendsOverview.friends.filter((f) => f.presence !== 'offline').length} en línea
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {friendsOverview.friends.map((f) => {
          const pm = PRESENCE_META[f.presence];
          const sent = Boolean(sentIds[f.id]);
          return (
            <div
              key={f.id}
              className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-800/90 border border-slate-700 text-xs"
            >
              <span className={`w-2 h-2 rounded-full ${pm.dot}`} />
              <span className="font-black text-white">{f.displayName}</span>
              <span className={`text-[0.625rem] font-bold ${pm.text}`}>{pm.label}</span>
              <button
                type="button"
                disabled={sent}
                onClick={() => void handleInvite(f.id)}
                className="px-2 py-0.5 rounded-lg bg-fuchsia-500 hover:bg-fuchsia-400 disabled:bg-emerald-600 text-white font-black text-[0.625rem] cursor-pointer"
              >
                {sent ? '¡Enviada!' : 'Invitar'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
