import { FormEvent, useState } from 'react';
import { Bell, Check, Copy, LogIn, Play, Send, Trash2, UserCheck, UserPlus, Users, X } from 'lucide-react';
import { getRankTierForElo } from '../../../net/protocol';
import { useOnlineStore } from '../../../store/useOnlineStore';
import { WormPreviewCanvas } from '../../WormPreviewCanvas';
import { PRESENCE_META } from './presenceMeta';
import { roomModeLabel } from '../../../net/onlineTeams';

export function FriendsTabPanel({
  onGoToAccount,
}: {
  onGoToAccount: () => void;
}) {
  const account = useOnlineStore((s) => s.account);
  const friendsOverview = useOnlineStore((s) => s.friendsOverview);
  const busy = useOnlineStore((s) => s.busy);
  const sendFriendRequest = useOnlineStore((s) => s.sendFriendRequest);
  const respondFriendRequest = useOnlineStore((s) => s.respondFriendRequest);
  const removeFriend = useOnlineStore((s) => s.removeFriend);
  const acceptInvite = useOnlineStore((s) => s.acceptInvite);
  const dismissInvite = useOnlineStore((s) => s.dismissInvite);
  const joinPartyByCode = useOnlineStore((s) => s.joinPartyByCode);
  const joinRoomByCode = useOnlineStore((s) => s.joinRoomByCode);

  const [targetInput, setTargetInput] = useState('');
  const [copied, setCopied] = useState(false);

  if (!account) {
    return (
      <div className="bg-slate-900/90 p-8 rounded-2xl comic-border text-center space-y-4">
        <Users className="w-12 h-12 text-fuchsia-400 mx-auto" />
        <h2 className="text-2xl font-black text-white">Lista de Amigos e Invitaciones</h2>
        <p className="text-sm text-slate-300 max-w-md mx-auto">
          Crea una cuenta gratuita o inicia sesión para añadir colegas por apodo o código, ver
          cuándo están conectados e invitarlos con 1 clic a tu grupo 4vs4 o sala 1vs1.
        </p>
        <button
          type="button"
          onClick={onGoToAccount}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm comic-border-sm cursor-pointer"
        >
          <LogIn className="w-4 h-4" /> Iniciar Sesión / Crear Cuenta
        </button>
      </div>
    );
  }

  const handleAddFriend = async (e: FormEvent) => {
    e.preventDefault();
    if (!targetInput.trim()) return;
    await sendFriendRequest(targetInput);
    setTargetInput('');
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(account.friendCode).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-4">
      {/* Incoming Game Invites */}
      {friendsOverview.invites.length > 0 && (
        <div className="bg-gradient-to-r from-fuchsia-950/90 to-indigo-950/90 p-4 rounded-2xl border-2 border-fuchsia-400 space-y-2.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-fuchsia-300 inline-flex items-center gap-1.5">
            <Bell className="w-4 h-4 animate-bounce" /> Invitaciones de Partida
          </h3>
          <div className="space-y-2">
            {friendsOverview.invites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-900/90 border border-fuchsia-500/40"
              >
                <div className="flex items-center gap-3">
                  <WormPreviewCanvas skinId={inv.fromSkinId} size={42} celebrating />
                  <div>
                    <p className="text-sm font-black text-white">
                      {inv.fromName} te invita a{' '}
                      <span className="text-amber-300">
                        {inv.kind === 'party' ? 'su Grupo' : 'su Sala'} {roomModeLabel(inv.mode)}
                      </span>
                    </p>
                    <p className="text-[0.6875rem] font-bold text-slate-400">Código: {inv.code}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void acceptInvite(inv)}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs comic-border-sm cursor-pointer"
                  >
                    Unirse ahora
                  </button>
                  <button
                    type="button"
                    onClick={() => void dismissInvite(inv.id)}
                    aria-label={`Descartar invitación de ${inv.fromName}`}
                    className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Friend + Your Friend Code */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <form
          onSubmit={handleAddFriend}
          className="bg-slate-900/90 p-4 rounded-2xl comic-border space-y-2.5"
        >
          <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
            <UserPlus className="w-4 h-4" /> Añadir Colega
          </h3>
          <div className="flex gap-2">
            <input
              type="text"
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              placeholder="Usuario o código (ej. PKW-4829)"
              className="flex-1 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-white"
            />
            <button
              type="submit"
              disabled={busy || !targetInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs comic-border-sm cursor-pointer disabled:opacity-40"
            >
              <Send className="w-3.5 h-3.5" /> Enviar
            </button>
          </div>
        </form>

        <div className="bg-slate-900/90 p-4 rounded-2xl comic-border flex items-center justify-between gap-3">
          <div>
            <span className="text-xs font-black uppercase text-slate-400 block">
              Tu Código de Amigo
            </span>
            <span className="text-2xl font-black text-amber-300 tracking-wider">
              {account.friendCode}
            </span>
            <span className="text-[0.6875rem] font-bold text-slate-400 block">
              Usuario: @{account.username}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs comic-border-sm cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copiado' : 'Copiar'}
          </button>
        </div>
      </div>

      {/* Incoming Friend Requests */}
      {friendsOverview.incomingRequests.length > 0 && (
        <div className="bg-slate-900/90 p-4 rounded-2xl comic-border space-y-2.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
            Solicitudes Pendientes ({friendsOverview.incomingRequests.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {friendsOverview.incomingRequests.map((req) => (
              <div
                key={req.userId}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-800/80 border border-amber-400/40"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <WormPreviewCanvas skinId={req.skinId} size={40} animate={false} />
                  <div className="min-w-0">
                    <p className="font-black text-sm text-white truncate">{req.displayName}</p>
                    <p className="text-[0.6875rem] font-bold text-slate-400">@{req.username}</p>
                  </div>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void respondFriendRequest(req.userId, true)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer"
                  >
                    Aceptar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void respondFriendRequest(req.userId, false)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-rose-600 text-white font-bold text-xs cursor-pointer"
                  >
                    No
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Friends List */}
      <div className="bg-slate-900/90 p-4 rounded-2xl comic-border space-y-3">
        <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
          <UserCheck className="w-4 h-4" /> Tus Amigos ({friendsOverview.friends.length})
        </h3>
        {friendsOverview.friends.length === 0 ? (
          <p className="text-xs font-bold text-slate-300 p-4 text-center border border-dashed border-slate-700 rounded-xl">
            Todavía no tienes amigos añadidos. ¡Comparte tu código {account.friendCode} o busca a tus colegas arriba!
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {friendsOverview.friends.map((f) => {
              const pm = PRESENCE_META[f.presence];
              const tier4v4 = getRankTierForElo(f.elo4v4);
              const canJoinFriend = Boolean(f.joinableKind && f.joinableCode);
              return (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-800/80 border border-slate-700"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative shrink-0">
                      <WormPreviewCanvas
                        skinId={f.skinId}
                        size={46}
                        animate={false}
                      />
                      <span
                        title={pm.label}
                        className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-slate-900 ${pm.dot}`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-sm text-white truncate">
                          {f.displayName}
                        </span>
                        <span
                          className="px-1.5 py-0.5 rounded text-[0.625rem] font-black bg-slate-950"
                          style={{ color: tier4v4.color }}
                        >
                          {tier4v4.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[0.6875rem] font-bold mt-0.5">
                        <span className={`w-2 h-2 rounded-full ${pm.dot}`} />
                        <span className={pm.text}>
                          {f.presenceDetail || pm.label}
                        </span>
                      </div>
                      <p className="text-[0.625rem] font-bold text-slate-300 mt-0.5">
                        1v1: {f.elo1v1} ELO · 4v4: {f.elo4v4} ELO
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {canJoinFriend && f.joinableCode && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void (f.joinableKind === 'party'
                            ? joinPartyByCode(f.joinableCode!)
                            : joinRoomByCode(f.joinableCode!))
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50"
                      >
                        <Play className="w-3 h-3 fill-slate-950" aria-hidden="true" /> Unirse
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void removeFriend(f.id)}
                      aria-label={`Eliminar a ${f.displayName} de amigos`}
                      title="Eliminar amigo"
                      className="p-2 rounded-lg bg-slate-900 hover:bg-rose-600/80 text-slate-300 hover:text-white cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
