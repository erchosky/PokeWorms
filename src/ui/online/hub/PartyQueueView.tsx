import { FormEvent, memo, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Crown,
  Link2,
  Loader2,
  QrCode,
  Radio,
  Send,
  Share2,
  Swords,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { POKEMON_SKINS } from '../../../data/pokemonSkins';
import { soundEngine } from '../../../audio/SoundEngine';
import { getLoadedOnlineClient } from '../../../net/onlineRuntime';
import { ConfirmDialog } from '../../ModalDialog';
import { useOnlineStore } from '../../../store/useOnlineStore';
import { PingBars } from '../../OnlineMatchOverlay';
import { InviteFriendsStrip } from '../../OnlineSocialPanels';
import { QrCodeSvg } from '../../QrCodeSvg';
import { WormPreviewCanvas } from '../../WormPreviewCanvas';
import { formatRoomCode, formatMmSs, buildInviteUrl } from './hubFormat';

// ==================== VIEW 2: PARTY / MATCHMAKING QUEUE ====================

/** Isolated countdown display so PartyQueueView never re-renders 4x/sec during ready-check! */
export const ReadyCheckCountdown = memo(function ReadyCheckCountdown({
  expiresAt,
}: {
  expiresAt: number;
}) {
  const [secLeft, setSecLeft] = useState(() =>
    Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)),
  );
  useEffect(() => {
    const update = () => {
      const next = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setSecLeft((prev) => (prev === next ? prev : next));
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [expiresAt]);

  return (
    <>
      <div className="text-4xl font-black text-amber-300 tabular-nums">{secLeft}s</div>
      <div className="h-3 w-full rounded-full bg-slate-800 border-2 border-black overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-emerald-400 to-amber-400 transition-[width] duration-200"
          style={{ width: `${Math.min(100, (secLeft / 10) * 100)}%` }}
        />
      </div>
    </>
  );
});

export const PartyQueueView = memo(function PartyQueueView() {
  const party = useOnlineStore((s) => s.party);
  const playerId = useOnlineStore((s) => s.playerId);
  const playerName = useOnlineStore((s) => s.playerName);
  const playerSkinId = useOnlineStore((s) => s.playerSkinId);
  const chatMessages = useOnlineStore((s) => s.partyChatMessages);
  const updateProfile = useOnlineStore((s) => s.updateProfile);
  const setPartyMode = useOnlineStore((s) => s.setPartyMode);
  const setPartyQueueType = useOnlineStore((s) => s.setPartyQueueType);
  const startPartyQueue = useOnlineStore((s) => s.startPartyQueue);
  const cancelPartyQueue = useOnlineStore((s) => s.cancelPartyQueue);
  const acceptReadyCheck = useOnlineStore((s) => s.acceptReadyCheck);
  const declineReadyCheck = useOnlineStore((s) => s.declineReadyCheck);
  const launchPartyWithBots = useOnlineStore((s) => s.launchPartyWithBots);
  const kickPartyMember = useOnlineStore((s) => s.kickPartyMember);
  const leaveParty = useOnlineStore((s) => s.leaveParty);
  const sendChat = useOnlineStore((s) => s.sendChat);
  const pushToast = useOnlineStore((s) => s.pushToast);

  const [chatInput, setChatInput] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [pendingPartyKick, setPendingPartyKick] = useState<{ playerId: string; name: string } | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [waitAnchor, setWaitAnchor] = useState<{ base: number; at: number }>(() => ({
    base: 0,
    at: Date.now(),
  }));

  const isSearching = party?.queueState === 'searching';
  const isReadyCheck = party?.queueState === 'ready_check' && Boolean(party.readyCheck);
  const serverWait = party?.queueStatus?.waitSeconds ?? 0;

  // Tick 1/sec ONLY while searching (ready-check timer is isolated in ReadyCheckCountdown!)
  useEffect(() => {
    if (!isSearching) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setClockNow(now);
      setWaitAnchor((prev) =>
        prev.base === serverWait ? prev : { base: serverWait, at: now },
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [isSearching, serverWait]);

  const localWaitSec = isSearching
    ? Math.max(
        serverWait,
        waitAnchor.base + Math.max(0, Math.floor((clockNow - waitAnchor.at) / 1000)),
      )
    : 0;

  if (!party) return null;

  const myPartySession = getLoadedOnlineClient()?.getPartySessionId() ?? null;
  const isLeader = party.leaderSessionId === myPartySession;
  const slots = Array.from({ length: party.mode === '1v1' ? 1 : 4 }, (_, i) => party.members[i] ?? null);
  const inviteUrl = buildInviteUrl('grupo', party.partyCode);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const neededPlayers = party.queueStatus?.neededPlayers ?? (party.mode === '1v1' ? 2 : 8);
  const queuedPlayers = Math.min(
    neededPlayers,
    party.queueStatus?.queuedPlayers ?? party.members.length,
  );
  const rc = party.readyCheck;
  const hasAcceptedReady = Boolean(rc?.myAccepted);

  const copyText = (key: string, text: string, label: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    pushToast('success', `${label} copiado al portapapeles.`);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleShare = async () => {
    if (!canNativeShare) {
      copyText('link', inviteUrl, 'Enlace del grupo');
      return;
    }
    try {
      await navigator.share({
        title: 'PokéWorms · ¡Únete a mi escuadrón!',
        text: `Entra a mi grupo ${party.mode.toUpperCase()} con el código ${party.partyCode}`,
        url: inviteUrl,
      });
    } catch {
      // cancelled
    }
  };

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sendChat(chatInput, 'all');
    setChatInput('');
  };

  return (
    <div className="relative w-full h-full bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 overflow-y-auto overscroll-contain custom-scroll safe-screen">
      {/* 10s "Aceptar Partida" Ready-Check Modal! */}
      {isReadyCheck && rc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ready-check-title"
          className="fixed inset-0 z-40 bg-slate-950/90 backdrop-blur-xs flex items-center justify-center safe-screen overflow-y-auto"
        >
          <div className="animate-pop-in max-w-md w-full bg-slate-900 rounded-3xl comic-border p-6 text-center space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400 text-slate-950 font-black text-xs uppercase">
              ¡PARTIDA ENCONTRADA! · {rc.mode.toUpperCase()} · {rc.queueType.toUpperCase()}
            </span>
            <h2 id="ready-check-title" className="text-3xl font-black text-white comic-outline-sm">
              ¿Listo para el combate?
            </h2>

            {/* Countdown Progress Bar (isolated timer) */}
            <div className="space-y-1.5">
              <ReadyCheckCountdown expiresAt={rc.expiresAt} />
              <p className="text-xs font-bold text-slate-300">
                Aceptados:{' '}
                <strong className="text-emerald-300">
                  {rc.acceptedCount} / {rc.totalPlayers}
                </strong>
              </p>
            </div>

            {/* Visual Slots */}
            <div className="flex items-center justify-center gap-1.5 flex-wrap">
              {Array.from({ length: rc.totalPlayers }, (_, idx) => {
                const filled = idx < rc.acceptedCount;
                return (
                  <span
                    key={`rc-slot-${idx}`}
                    className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center text-xs font-black ${
                      filled
                        ? 'bg-emerald-400 border-emerald-200 text-slate-950'
                        : 'bg-slate-800 border-slate-600 text-slate-400'
                    }`}
                  >
                    {filled ? '✓' : '·'}
                  </span>
                );
              })}
            </div>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                disabled={hasAcceptedReady}
                onClick={acceptReadyCheck}
                className="flex-1 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-emerald-800 disabled:text-emerald-200 text-slate-950 font-black text-base comic-border-sm cursor-pointer"
              >
                {hasAcceptedReady ? '¡Aceptada! Esperando...' : 'ACEPTAR PARTIDA'}
              </button>
              {!hasAcceptedReady && (
                <button
                  type="button"
                  onClick={declineReadyCheck}
                  className="px-4 py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-black text-sm comic-border-sm cursor-pointer"
                >
                  Rechazar
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="max-w-4xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 p-4 rounded-2xl comic-border">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void leaveParty()}
              aria-label="Salir del grupo"
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <div>
              <span className="text-xs font-black uppercase text-fuchsia-300">
                Matchmaking {party.mode.toUpperCase()} ·{' '}
                {party.queueType === 'ranked' ? '🏆 Ranked (ELO)' : 'Casual'}
              </span>
              <h1 className="text-xl sm:text-2xl font-black text-white">
                {party.mode === '4v4'
                  ? 'Escuadrón 4vs4 (Mismo equipo)'
                  : 'Cola Individual 1vs1'}
              </h1>
            </div>
          </div>

          {party.mode === '4v4' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => copyText('code', party.partyCode, 'Código del grupo')}
                aria-label={`Copiar código de grupo ${party.partyCode}`}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-black comic-border-sm cursor-pointer"
              >
                <Users className="w-4 h-4" aria-hidden="true" />
                <span className="font-mono text-base tracking-widest">
                  {formatRoomCode(party.partyCode)}
                </span>
                {copiedKey === 'code' ? (
                  <Check className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4 opacity-90" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                aria-label="Compartir enlace del grupo"
                className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-600 cursor-pointer"
                title="Compartir enlace"
              >
                {canNativeShare ? (
                  <Share2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Link2 className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowQr((v) => !v)}
                aria-expanded={showQr}
                aria-label="Mostrar código QR del grupo"
                className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-600 cursor-pointer"
                title="QR para móvil"
              >
                <QrCode className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {showQr && party.mode === '4v4' && (
          <div className="animate-fade-in-up bg-slate-900/95 p-4 rounded-2xl comic-border flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <QrCodeSvg value={inviteUrl} size={120} label={`QR para grupo ${party.partyCode}`} />
              <div className="space-y-1">
                <p className="text-sm font-black text-fuchsia-300">
                  Escanea para unirte al escuadrón 4vs4
                </p>
                <p className="text-xs font-mono text-slate-300 break-all">{inviteUrl}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowQr(false)}
              aria-label="Cerrar QR"
              className="p-2 rounded-xl bg-slate-800 text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Squad Slots (2 columns on mobile!) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {slots.map((m, idx) =>
            m ? (
              <div
                key={m.sessionId}
                className="bg-slate-900/90 p-3.5 rounded-2xl comic-border flex flex-col items-center text-center gap-1.5"
              >
                <WormPreviewCanvas skinId={m.skinId} size={58} celebrating={isSearching} animate={isSearching} />
                <div className="flex items-center gap-1">
                  {m.isLeader && <Crown className="w-4 h-4 text-amber-400" aria-hidden="true" />}
                  <span className="font-black text-white text-sm truncate max-w-[7.5rem]">{m.name}</span>
                </div>
                {m.tier && (
                  <span
                    className="px-2 py-0.5 rounded bg-slate-950 border text-[0.625rem] font-black"
                    style={{ borderColor: m.tier.color, color: m.tier.color }}
                  >
                    {m.tier.label} · {m.elo ?? 1000}
                  </span>
                )}
                <div className="flex items-center gap-2 text-[0.6875rem] font-bold text-slate-300">
                  <span>{POKEMON_SKINS.find((s) => s.id === m.skinId)?.name}</span>
                  <PingBars ms={m.pingMs} compact />
                  {isLeader && !isSearching && !isReadyCheck && m.playerId !== playerId && (
                    <button
                      type="button"
                      onClick={() => setPendingPartyKick({ playerId: m.playerId, name: m.name })}
                      title={`Expulsar a ${m.name} del grupo`}
                      aria-label={`Expulsar a ${m.name} del grupo`}
                      className="p-1 rounded bg-rose-900/70 hover:bg-rose-600 text-rose-200 hover:text-white border border-rose-500/60 cursor-pointer"
                    >
                      <UserMinus className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div
                key={`empty_party_${idx}`}
                className="bg-slate-900/45 p-4 rounded-2xl border-2 border-dashed border-slate-700 flex flex-col items-center justify-center text-center gap-1.5 min-h-[9.0625rem]"
              >
                <UserPlus className="w-6 h-6 text-slate-400" aria-hidden="true" />
                <span className="text-xs font-bold text-slate-300">
                  Código <strong className="font-mono text-fuchsia-300">{party.partyCode}</strong>
                </span>
                <span className="text-[0.6875rem] text-slate-300">
                  (o se rellena con randoms)
                </span>
              </div>
            ),
          )}
        </div>

        <InviteFriendsStrip />

        {/* Queue Search Panel */}
        <div className="bg-slate-900/90 p-5 rounded-2xl comic-border space-y-4">
          {isSearching ? (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-400/20 border border-amber-400 flex items-center justify-center shrink-0">
                    <Loader2 className="w-6 h-6 text-amber-300 animate-spin" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-lg font-black text-amber-300 flex items-center gap-2 flex-wrap">
                      <Radio className="w-4 h-4 animate-pulse" aria-hidden="true" />
                      <span>
                        Buscando {party.queueType === 'ranked' ? 'Ranked' : 'Casual'}{' '}
                        ({party.mode.toUpperCase()})
                      </span>
                      <span className="font-mono px-2 py-0.5 rounded-lg bg-slate-950 text-white text-sm">
                        {formatMmSs(localWaitSec)}
                      </span>
                    </h2>
                    <p className="text-xs font-bold text-slate-200 mt-0.5 flex flex-wrap items-center gap-2">
                      <span>
                        Jugadores:{' '}
                        <strong className="text-emerald-300">
                          {queuedPlayers} / {neededPlayers}
                        </strong>
                      </span>
                      {party.queueStatus?.eloRange && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/25 text-indigo-200 text-[0.6875rem]">
                          Margen ±{party.queueStatus.eloRange} ELO
                        </span>
                      )}
                      {typeof party.queueStatus?.estimatedWaitSeconds === 'number' && (
                        <span className="text-slate-300">
                          Est. ~{party.queueStatus.estimatedWaitSeconds}s
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                {isLeader && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={launchPartyWithBots}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm comic-border-sm cursor-pointer"
                      title="Lanza inmediatamente en modo Casual con bots"
                    >
                      <Bot className="w-4 h-4" aria-hidden="true" /> ¡Lanzar con Bots! (Casual)
                    </button>
                    <button
                      type="button"
                      onClick={cancelPartyQueue}
                      className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-sm comic-border-sm cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>

              {/* Visual Filling Slots Bar */}
              <div className="flex items-center gap-2 flex-wrap">
                {Array.from({ length: neededPlayers }, (_, idx) => {
                  const filled = idx < queuedPlayers;
                  return (
                    <div
                      key={`q-slot-${idx}`}
                      className={`h-8 flex-1 min-w-[2.125rem] rounded-xl border-2 flex items-center justify-center text-xs font-black transition-all ${
                        filled
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                          : 'bg-slate-800/60 border-slate-700 text-slate-400'
                      }`}
                    >
                      {filled ? '✓' : `P${idx + 1}`}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-black uppercase text-slate-300">Modo:</span>
                  {(['4v4', '1v1'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      disabled={!isLeader || (m === '1v1' && party.members.length > 1)}
                      onClick={() => setPartyMode(m)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer disabled:opacity-40 ${
                        party.mode === m
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {m === '4v4' ? '4 vs 4' : '1 vs 1'}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-black uppercase text-slate-300">Cola:</span>
                  {(['ranked', 'casual'] as const).map((qt) => (
                    <button
                      key={qt}
                      type="button"
                      disabled={!isLeader}
                      onClick={() => setPartyQueueType(qt)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer disabled:opacity-40 ${
                        party.queueType === qt
                          ? qt === 'ranked'
                            ? 'bg-emerald-400 text-slate-950'
                            : 'bg-sky-400 text-slate-950'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {qt === 'ranked' ? '🏆 Ranked' : 'Casual'}
                    </button>
                  ))}
                </div>
              </div>

              {isLeader ? (
                <button
                  type="button"
                  onClick={startPartyQueue}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 text-slate-950 font-black text-base comic-border-sm cursor-pointer"
                >
                  <Swords className="w-5 h-5" aria-hidden="true" /> Buscar{' '}
                  {party.queueType === 'ranked' ? 'Ranked' : 'Casual'} {party.mode.toUpperCase()}
                </button>
              ) : (
                <span className="text-xs font-bold text-slate-300">
                  Esperando a que el líder inicie la búsqueda...
                </span>
              )}
            </div>
          )}
        </div>

        {/* Skin & Chat Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-slate-900/90 rounded-2xl comic-border p-4 space-y-2.5">
            <h3 className="text-xs font-black uppercase text-amber-300">
              Cambiar tu Poké-Worm
            </h3>
            <div className="grid grid-cols-5 gap-1.5 max-h-48 overflow-y-auto custom-scroll pr-1">
              {POKEMON_SKINS.map((sk) => (
                <button
                  key={sk.id}
                  type="button"
                  disabled={isSearching}
                  onClick={() => {
                    soundEngine.playUi('pick_worm');
                    soundEngine.playCry(sk.id);
                    void updateProfile(playerName, sk.id);
                  }}
                  aria-label={`Elegir ${sk.name}`}
                  className={`p-1 rounded-xl border flex flex-col items-center cursor-pointer disabled:opacity-40 ${
                    playerSkinId === sk.id
                      ? 'bg-amber-400/20 border-amber-400'
                      : 'bg-slate-800/70 border-slate-700'
                  }`}
                >
                  <WormPreviewCanvas skinId={sk.id} size={36} animate={playerSkinId === sk.id} />
                  <span className="text-[0.5625rem] font-black text-slate-200 truncate w-full text-center">
                    {sk.name.replace('worm', '')}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="bg-slate-900/90 rounded-2xl comic-border p-4 flex flex-col h-52">
            <h3 className="text-xs font-black uppercase text-amber-300 mb-2">
              Chat del Grupo
            </h3>
            <div className="flex-1 overflow-y-auto custom-scroll space-y-1 text-xs">
              {chatMessages.map((m) => (
                <div key={m.id}>
                  {m.system ? (
                    <span className="text-slate-300 italic">{m.text}</span>
                  ) : (
                    <>
                      <span className="font-black text-fuchsia-300">{m.senderName}: </span>
                      <span className="text-slate-100">{m.text}</span>
                    </>
                  )}
                </div>
              ))}
            </div>
            <form onSubmit={handleChatSubmit} className="flex gap-1.5 mt-2">
              <input
                type="text"
                maxLength={140}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                }}
                placeholder="Habla con tus colegas..."
                aria-label="Escribir mensaje en el chat del grupo"
                className="flex-1 px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white"
              />
              <button
                type="submit"
                aria-label="Enviar mensaje"
                className="px-3 py-1.5 rounded-xl bg-fuchsia-500 hover:bg-fuchsia-400 text-white font-black cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingPartyKick)}
        title="Expulsar del grupo"
        message={pendingPartyKick ? `¿Expulsar a ${pendingPartyKick.name} del grupo?` : ''}
        confirmLabel="Expulsar"
        danger
        onCancel={() => setPendingPartyKick(null)}
        onConfirm={() => {
          if (pendingPartyKick) kickPartyMember(pendingPartyKick.playerId);
          setPendingPartyKick(null);
        }}
      />
    </div>
  );
});
