import { FormEvent, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  History,
  LogIn,
  LogOut,
  Loader2,
  MailPlus,
  Medal,
  Play,
  Send,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { POKEMON_SKINS } from '../data/pokemonSkins';
import { getRankTierForElo, PresenceStatus } from '../net/protocol';
import { isRememberSessionEnabled, setRememberSessionEnabled } from '../net/onlineStorage';
import { useOnlineStore } from '../store/useOnlineStore';
import { WormPreviewCanvas } from './WormPreviewCanvas';

const PRESENCE_META: Record<
  PresenceStatus,
  { label: string; dot: string; text: string }
> = {
  in_match: { label: 'En combate', dot: 'bg-rose-400', text: 'text-rose-300' },
  in_lobby: { label: 'En sala', dot: 'bg-amber-400', text: 'text-amber-300' },
  in_party: { label: 'En grupo', dot: 'bg-fuchsia-400', text: 'text-fuchsia-300' },
  online: { label: 'En línea', dot: 'bg-emerald-400', text: 'text-emerald-300' },
  offline: { label: 'Desconectado', dot: 'bg-slate-500', text: 'text-slate-300' },
};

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
                        {inv.kind === 'party' ? 'su Grupo' : 'su Sala'} {inv.mode.toUpperCase()}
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

export function RankingTabPanel() {
  const leaderboardMode = useOnlineStore((s) => s.leaderboardMode);
  const leaderboard = useOnlineStore((s) => s.leaderboard);
  const setLeaderboardMode = useOnlineStore((s) => s.setLeaderboardMode);

  return (
    <div className="bg-slate-900/90 p-5 rounded-2xl comic-border space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-white inline-flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-400" /> Clasificación Oficial ELO
          </h2>
          <p className="text-xs font-semibold text-slate-300">
            Solo las partidas Ranked emparejadas entre humanos suman o restan puntos ELO.
          </p>
        </div>

        <div className="flex gap-2">
          {(['1v1', '4v4'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setLeaderboardMode(m)}
              className={`px-4 py-2 rounded-xl text-xs font-black comic-border-sm cursor-pointer ${
                leaderboardMode === m
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Ranking {m.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Ranked Season Rewards Tier Ladder */}
      <div className="bg-slate-950/75 p-3.5 rounded-2xl border border-amber-500/35 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-black uppercase text-amber-300">
            🏆 Recompensas de Temporada Ranked
          </span>
          <span className="text-[0.6875rem] text-slate-400">
            Basadas en tu liga máxima al cerrar la temporada
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[0.7rem]">
          {[
            { tier: 'Bronce / Plata', elo: '1000+', reward: '🎨 Estela Ascuas', color: 'border-orange-500/40 text-orange-200' },
            { tier: 'Oro', elo: '1250+', reward: '💎 Lápida Cristal', color: 'border-amber-400/50 text-amber-200' },
            { tier: 'Platino / Maestro', elo: '1500+', reward: '⚡ Estela Plasma', color: 'border-cyan-400/50 text-cyan-200' },
            { tier: 'Campeón', elo: '1800+', reward: '👑 Lápida Corona + Título', color: 'border-fuchsia-400/60 text-fuchsia-200' },
          ].map((r) => (
            <div key={r.tier} className={`p-2 rounded-xl bg-slate-900/90 border ${r.color}`}>
              <div className="font-black">{r.tier}</div>
              <div className="text-[0.625rem] opacity-80">{r.elo} ELO</div>
              <div className="mt-1 font-bold text-white">{r.reward}</div>
            </div>
          ))}
        </div>
      </div>

      {leaderboard.length === 0 ? (
        <div className="p-8 text-center text-sm font-bold text-slate-400 border border-dashed border-slate-800 rounded-xl">
          Aún no hay entrenadores registrados en el ranking. ¡Crea tu cuenta y juega tu primer combate!
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-800/90 text-[0.6875rem] uppercase text-slate-300 font-black">
              <tr>
                <th className="px-3 py-2.5">#</th>
                <th className="px-3 py-2.5">Entrenador</th>
                <th className="px-3 py-2.5">Liga</th>
                <th className="px-3 py-2.5 text-center">ELO</th>
                <th className="px-3 py-2.5 text-center">V / D / E</th>
                <th className="px-3 py-2.5 text-center">% Vic.</th>
                <th className="px-3 py-2.5 text-right">KOs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {leaderboard.map((row) => {
                const isMe = Boolean(row.isMe);
                return (
                  <tr
                    key={`${row.rank}_${row.displayName}`}
                    className={
                      isMe
                        ? 'bg-amber-400/10'
                        : 'hover:bg-slate-800/40'
                    }
                  >
                    <td className="px-3 py-2.5 font-black text-amber-300">
                      {row.rank <= 3 ? (
                        <span className="inline-flex items-center gap-1">
                          <Medal
                            className={`w-4 h-4 ${
                              row.rank === 1
                                ? 'text-amber-400'
                                : row.rank === 2
                                  ? 'text-slate-300'
                                  : 'text-orange-400'
                            }`}
                          />
                          {row.rank}
                        </span>
                      ) : (
                        `#${row.rank}`
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <WormPreviewCanvas skinId={row.skinId} size={34} animate={false} />
                        <div>
                          <span className="font-black text-white block leading-tight">
                            {row.displayName}{' '}
                            {isMe && <span className="text-[0.625rem] text-amber-300">(TÚ)</span>}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className="px-2 py-0.5 rounded-lg text-xs font-black bg-slate-950 border border-slate-700"
                        style={{ color: row.tier.color }}
                      >
                        {row.tier.label}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-center font-black text-white tabular-nums">
                      {row.elo}
                    </td>
                    <td className="px-3 py-2.5 text-center text-xs font-bold tabular-nums">
                      <span className="text-emerald-400">{row.wins}</span> /{' '}
                      <span className="text-rose-400">{row.losses}</span> /{' '}
                      <span className="text-slate-400">{row.draws}</span>
                    </td>
                    <td className="px-3 py-2.5 text-center text-xs font-black text-sky-300 tabular-nums">
                      {row.winRate}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-black text-amber-300 tabular-nums">
                      {row.totalKos}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Shows the one-time recovery code until the player confirms they saved it. */
function RecoveryCodeNotice() {
  const code = useOnlineStore((s) => s.pendingRecoveryCode);
  const dismiss = useOnlineStore((s) => s.dismissRecoveryCode);
  const [copied, setCopied] = useState(false);
  if (!code) return null;
  return (
    <div
      role="alert"
      className="max-w-lg mx-auto bg-amber-400/95 text-slate-950 p-4 rounded-2xl comic-border space-y-2"
    >
      <h3 className="text-sm font-black">🔑 Tu código de recuperación (guárdalo ahora)</h3>
      <p className="text-xs font-bold">
        Si olvidas la contraseña, con tu usuario y este código podrás poner una nueva. Solo se muestra
        esta vez: apúntalo o haz una captura.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="px-3 py-2 rounded-lg bg-slate-950 text-amber-300 font-black tracking-wider text-sm select-all">
          {code}
        </code>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(code).then(() => setCopied(true));
          }}
          className="px-3 py-2 rounded-lg bg-slate-900 text-white font-black text-xs cursor-pointer"
        >
          {copied ? '¡Copiado!' : 'Copiar'}
        </button>
        <button
          type="button"
          onClick={dismiss}
          className="px-3 py-2 rounded-lg bg-emerald-600 text-white font-black text-xs cursor-pointer"
        >
          Ya lo he guardado
        </button>
      </div>
    </div>
  );
}

export function AccountTabPanel() {
  const account = useOnlineStore((s) => s.account);
  const recentMatches = useOnlineStore((s) => s.recentMatches);
  const busy = useOnlineStore((s) => s.busy);
  const playerName = useOnlineStore((s) => s.playerName);
  const registerAccount = useOnlineStore((s) => s.registerAccount);
  const loginAccount = useOnlineStore((s) => s.loginAccount);
  const logoutAccount = useOnlineStore((s) => s.logoutAccount);
  const logoutAllSessions = useOnlineStore((s) => s.logoutAllSessions);
  const deleteAccount = useOnlineStore((s) => s.deleteAccount);
  const [deletePw, setDeletePw] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const changePassword = useOnlineStore((s) => s.changePassword);
  const recoverAccount = useOnlineStore((s) => s.recoverAccount);
  const regenerateRecoveryCode = useOnlineStore((s) => s.regenerateRecoveryCode);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [rememberSession, setRememberSession] = useState(() => isRememberSessionEnabled());
  const [regenPw, setRegenPw] = useState('');

  const [mode, setMode] = useState<'login' | 'register' | 'recover'>('register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState(playerName);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setRememberSessionEnabled(rememberSession);
    if (mode === 'register') {
      await registerAccount(username, password, displayName);
    } else if (mode === 'recover') {
      if (await recoverAccount(username, recoveryInput, password)) {
        setRecoveryInput('');
        setPassword('');
      }
    } else {
      await loginAccount(username, password);
    }
  };

  if (!account) {
    return (
      <div className="max-w-lg mx-auto bg-slate-900/90 p-6 rounded-2xl comic-border space-y-4">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`flex-1 py-2.5 rounded-xl font-black text-xs cursor-pointer ${
              mode === 'register'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            Crear Cuenta Nueva
          </button>
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`flex-1 py-2.5 rounded-xl font-black text-xs cursor-pointer ${
              mode !== 'register'
                ? 'bg-sky-400 text-slate-950'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            Ya tengo Cuenta
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-black text-slate-300">Usuario único</span>
            <input
              type="text"
              required
              minLength={3}
              maxLength={18}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="ej. ash_kanto"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm font-bold text-white"
            />
          </label>

          {mode === 'register' && (
            <label className="block space-y-1">
              <span className="text-xs font-black text-slate-300">Apodo visible</span>
              <input
                type="text"
                maxLength={18}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Tu nombre en combate"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm font-bold text-white"
              />
            </label>
          )}

          {mode === 'recover' && (
            <label className="block space-y-1">
              <span className="text-xs font-black text-slate-300">Código de recuperación</span>
              <input
                type="text"
                required
                autoComplete="off"
                value={recoveryInput}
                onChange={(e) => setRecoveryInput(e.target.value)}
                placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm font-bold text-white tracking-wider"
              />
            </label>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-black text-slate-300">
              {mode === 'recover' ? 'Contraseña nueva' : 'Contraseña'}
            </span>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres seguros"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm font-bold text-white"
            />
          </label>

          <label className="flex items-center gap-2 text-xs font-bold text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={rememberSession}
              onChange={(e) => setRememberSession(e.target.checked)}
              className="w-4 h-4 accent-emerald-500"
            />
            Mantener sesión iniciada en este dispositivo (no lo marques en ordenadores compartidos)
          </label>

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm comic-border-sm cursor-pointer disabled:opacity-50"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {mode === 'register'
              ? 'Registrar Cuenta & Activar Ranking'
              : mode === 'recover'
                ? 'Poner contraseña nueva'
                : 'Iniciar Sesión'}
          </button>
          {mode !== 'register' && (
            <button
              type="button"
              onClick={() => setMode(mode === 'recover' ? 'login' : 'recover')}
              className="w-full text-xs font-bold text-sky-300 hover:text-sky-200 underline cursor-pointer"
            >
              {mode === 'recover' ? 'Volver a iniciar sesión' : '¿Olvidaste tu contraseña?'}
            </button>
          )}
        </form>
      </div>
    );
  }

  const tier1 = getRankTierForElo(account.stats1v1.elo);
  const tier4 = getRankTierForElo(account.stats4v4.elo);

  return (
    <div className="space-y-4">
      <div className="bg-slate-900/90 p-5 rounded-2xl comic-border flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-2xl bg-slate-800 border-2 border-amber-400 flex items-center justify-center">
            <WormPreviewCanvas skinId={account.skinId} size={70} celebrating />
          </div>
          <div>
            <h2 className="text-2xl font-black text-white">{account.displayName}</h2>
            <p className="text-xs font-bold text-slate-400">
              @{account.username} · Código amigo:{' '}
              <strong className="text-amber-300">{account.friendCode}</strong>
            </p>
            <p className="text-xs font-bold text-slate-300 mt-1">
              {POKEMON_SKINS.find((s) => s.id === account.skinId)?.name} ·{' '}
              {account.matchesPlayed} partidas · {account.totalKos} KOs ·{' '}
              {account.totalDamage.toLocaleString('es-ES')} daño total
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void logoutAllSessions()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-black text-xs border border-slate-600 cursor-pointer"
          >
            Cerrar todas las sesiones
          </button>
          <button
            type="button"
            onClick={() => void logoutAccount()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white font-black text-xs comic-border-sm cursor-pointer"
          >
            <LogOut className="w-4 h-4" /> Cerrar Sesión
          </button>
        </div>
      </div>

      <RecoveryCodeNotice />

      {/* Security: Recovery code (forgotten-password safety net) */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (await regenerateRecoveryCode(regenPw)) setRegenPw('');
        }}
        className="bg-slate-900/90 p-4 rounded-2xl comic-border space-y-2.5"
      >
        <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
          Seguridad · Código de recuperación
        </h3>
        <p className="text-xs text-slate-300">
          Sirve para entrar si olvidas la contraseña. Generar uno nuevo invalida el anterior.
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            required
            value={regenPw}
            onChange={(e) => setRegenPw(e.target.value)}
            placeholder="Tu contraseña actual"
            className="flex-1 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-white"
          />
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs comic-border-sm cursor-pointer disabled:opacity-50"
          >
            Generar código nuevo
          </button>
        </div>
      </form>

      {/* Security: Change Password */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await changePassword(currentPw, newPw);
          setCurrentPw('');
          setNewPw('');
        }}
        className="bg-slate-900/90 p-4 rounded-2xl comic-border space-y-2.5"
      >
        <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
          Seguridad · Cambiar Contraseña (cierra otras sesiones)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="password"
            required
            minLength={8}
            value={currentPw}
            onChange={(e) => setCurrentPw(e.target.value)}
            placeholder="Contraseña actual"
            className="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-white"
          />
          <input
            type="password"
            required
            minLength={8}
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            placeholder="Nueva contraseña (mín. 8)"
            className="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-white"
          />
          <button
            type="submit"
            disabled={busy || currentPw.length < 8 || newPw.length < 8}
            className="px-4 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-xs comic-border-sm cursor-pointer disabled:opacity-40"
          >
            Actualizar Contraseña
          </button>
        </div>
      </form>

      {/* Privacy / GDPR: Permanent Account Deletion */}
      <div className="bg-rose-950/35 p-4 rounded-2xl border border-rose-500/40 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-rose-300">
              Privacidad (RGPD) · Eliminar Cuenta
            </h3>
            <p className="text-[0.6875rem] text-slate-400">
              Elimina permanentemente tu cuenta, sesiones, amigos, historial, reportes y datos asociados.
            </p>
            <p className="text-[0.6875rem] text-slate-400">
              Con cuenta registrada, el servidor guarda un resumen de tus partidas (también offline: resultado, daño,
              KOs, mapa y equipo) para estadísticas y equilibrado del juego. Se borra junto con tu cuenta.
            </p>
          </div>
          {!confirmDelete && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="px-3.5 py-1.5 rounded-xl bg-rose-700/80 hover:bg-rose-600 text-white font-black text-xs cursor-pointer"
            >
              Eliminar cuenta...
            </button>
          )}
        </div>
        {confirmDelete && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await deleteAccount(deletePw);
              setDeletePw('');
              setConfirmDelete(false);
            }}
            className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1"
          >
            <input
              type="password"
              required
              minLength={8}
              value={deletePw}
              onChange={(e) => setDeletePw(e.target.value)}
              placeholder="Confirma tu contraseña"
              className="px-3 py-2 rounded-xl bg-slate-900 border border-rose-500/60 text-xs font-bold text-white"
            />
            <button
              type="submit"
              disabled={busy || deletePw.length < 8}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs comic-border-sm cursor-pointer disabled:opacity-40"
            >
              Confirmar eliminación definitiva
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDelete(false);
                setDeletePw('');
              }}
              className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 font-black text-xs cursor-pointer"
            >
              Cancelar
            </button>
          </form>
        )}
      </div>

      {/* ELO Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[
          { label: 'Ranking 1 vs 1', stats: account.stats1v1, tier: tier1 },
          { label: 'Ranking 4 vs 4', stats: account.stats4v4, tier: tier4 },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-slate-900/90 p-4 rounded-2xl comic-border flex items-center justify-between"
          >
            <div>
              <span className="text-xs font-black uppercase text-slate-400">{card.label}</span>
              <p className="text-3xl font-black text-white tabular-nums mt-0.5">
                {card.stats.elo}{' '}
                <span className="text-sm font-black" style={{ color: card.tier.color }}>
                  ELO
                </span>
              </p>
              <p className="text-xs font-bold text-slate-400 mt-1">
                <span className="text-emerald-400">{card.stats.wins}V</span> ·{' '}
                <span className="text-rose-400">{card.stats.losses}D</span> ·{' '}
                <span>{card.stats.draws}E</span>
              </p>
            </div>
            <div
              className="px-3.5 py-2 rounded-xl bg-slate-950 border-2 text-sm font-black"
              style={{ borderColor: card.tier.color, color: card.tier.color }}
            >
              {card.tier.label}
            </div>
          </div>
        ))}
      </div>

      {/* Recent Matches */}
      <div className="bg-slate-900/90 p-4 rounded-2xl comic-border space-y-2.5">
        <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
          <History className="w-4 h-4" /> Historial Reciente
        </h3>
        {recentMatches.length === 0 ? (
          <p className="text-xs font-bold text-slate-300 text-center p-4">
            Aún no has completado partidas clasificatorias con esta cuenta.
          </p>
        ) : (
          <div className="space-y-1.5">
            {recentMatches.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-800/80 text-xs font-bold"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded font-black text-[0.625rem] uppercase ${
                      m.outcome === 'win'
                        ? 'bg-emerald-500 text-slate-950'
                        : m.outcome === 'loss'
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-600 text-white'
                    }`}
                  >
                    {m.outcome === 'win' ? 'Victoria' : m.outcome === 'loss' ? 'Derrota' : 'Empate'}
                  </span>
                  <span className="text-amber-300 font-black">{m.mode.toUpperCase()}</span>
                  <span className="text-slate-400">
                    {m.damageDealt} daño · {m.kos} KOs
                  </span>
                </div>
                <span
                  className={`font-black tabular-nums ${
                    m.eloDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {m.eloBefore} → {m.eloAfter} ({m.eloDelta >= 0 ? `+${m.eloDelta}` : m.eloDelta})
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
