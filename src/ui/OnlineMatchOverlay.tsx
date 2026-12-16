import { FormEvent, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Flag,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  Smile,
  UserCheck,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { ChatChannel, QUICK_EMOTES, QuickEmoteId } from '../net/protocol';
import { useGameStore } from '../store/useGameStore';
import { useOnlineStore } from '../store/useOnlineStore';
import { onlineTeamStyle, roomModeLabel } from '../net/teams';
import { formatRoomCode } from './online/hub/hubFormat';

export function PingBars({
  ms,
  compact = false,
}: {
  ms?: number;
  compact?: boolean;
}) {
  const val = typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? Math.round(ms) : null;
  const bars = val === null ? 0 : val < 70 ? 3 : val < 150 ? 2 : 1;
  const color =
    val === null
      ? 'bg-slate-600'
      : val < 70
        ? 'bg-emerald-400'
        : val < 150
          ? 'bg-amber-400'
          : 'bg-rose-500';
  return (
    <span
      className="inline-flex items-end gap-0.5"
      title={val !== null ? `Ping: ${val} ms` : 'Midiendo ping...'}
      aria-label={val !== null ? `Ping ${val} milisegundos` : 'Midiendo ping'}
    >
      <span className={`w-1 h-1.5 rounded-xs ${bars >= 1 ? color : 'bg-slate-700'}`} />
      <span className={`w-1 h-2.5 rounded-xs ${bars >= 2 ? color : 'bg-slate-700'}`} />
      <span className={`w-1 h-3.5 rounded-xs ${bars >= 3 ? color : 'bg-slate-700'}`} />
      {!compact && val !== null && (
        <span className="ml-1 text-[0.625rem] font-mono font-bold text-slate-300 tabular-nums">
          {val}ms
        </span>
      )}
    </span>
  );
}

export interface OnlineMatchOverlayProps {
  isLocalPlayersTurn: boolean;
  activeWormName: string;
  activeWormOwnerName?: string;
  activeWormOwnerPlayerId?: string;
  activeWormBotControlled: boolean;
  turnsUntilMyTurn: number | null;
  onGetEmoteTarget?: () => { x: number; y: number } | undefined;
}

const OnlineChatSection = memo(function OnlineChatSection({
  chatOpen,
  setChatOpen,
}: {
  chatOpen: boolean;
  setChatOpen: (open: boolean) => void;
}) {
  const playerId = useOnlineStore((s) => s.playerId);
  const chatMessages = useOnlineStore((s) => s.chatMessages);
  const mutedPlayerIds = useOnlineStore((s) => s.mutedPlayerIds);
  const sendChat = useOnlineStore((s) => s.sendChat);
  const toggleMutePlayer = useOnlineStore((s) => s.toggleMutePlayer);
  const reportPlayer = useOnlineStore((s) => s.reportPlayer);

  const [chatChannel, setChatChannel] = useState<ChatChannel>('all');
  const [chatText, setChatText] = useState('');
  const [recentChatVisible, setRecentChatVisible] = useState(false);
  const fadeTimerRef = useRef<number | null>(null);
  const lastMsgIdRef = useRef<string | null>(
    chatMessages.length > 0 ? chatMessages[chatMessages.length - 1].id : null,
  );

  const latestMsgId = chatMessages.length > 0 ? chatMessages[chatMessages.length - 1].id : null;
  useEffect(() => {
    if (latestMsgId && latestMsgId !== lastMsgIdRef.current) {
      setRecentChatVisible(true);
      if (fadeTimerRef.current !== null) window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = window.setTimeout(() => {
        setRecentChatVisible(false);
      }, 7000);
    }
    lastMsgIdRef.current = latestMsgId;
    return () => {
      if (fadeTimerRef.current !== null) window.clearTimeout(fadeTimerRef.current);
    };
  }, [latestMsgId]);

  const handleChatSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      if (!chatText.trim()) return;
      sendChat(chatText, chatChannel);
      setChatText('');
    },
    [chatText, chatChannel, sendChat],
  );

  const mutedSet = useMemo(() => new Set(mutedPlayerIds), [mutedPlayerIds]);
  const visibleMessages = useMemo(() => {
    if (mutedSet.size === 0) return chatMessages.slice(-16);
    return chatMessages.filter((m) => !m.senderId || !mutedSet.has(m.senderId)).slice(-16);
  }, [chatMessages, mutedSet]);

  return (
    <>
      {!chatOpen && recentChatVisible && visibleMessages.length > 0 && (
        <div
          onClick={() => setChatOpen(true)}
          className="network-notice pointer-events-auto w-72 bg-slate-950/90 hover:bg-slate-950/95 rounded-xl border border-slate-700/80 px-3 py-2 space-y-1 text-xs transition-opacity cursor-pointer"
        >
          {visibleMessages.slice(-4).map((m) => (
            <div key={m.id} className="leading-snug truncate">
              {m.system ? (
                <span className="text-slate-300 italic">{m.text}</span>
              ) : (
                <>
                  {m.channel === 'team' && (
                    <span className="mr-1 px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[0.5625rem] font-black">
                      EQUIPO
                    </span>
                  )}
                  <span
                    className={`font-black ${
                      onlineTeamStyle(m.teamIndex).textClass
                    }`}
                  >
                    {m.senderName}:{' '}
                  </span>
                  <span className="text-slate-100">{m.text}</span>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {chatOpen && (
        <div className="network-sheet pointer-events-auto w-80 max-w-[calc(100vw-1.5rem)] bg-slate-900/95 rounded-2xl comic-border-sm p-3 short:p-2 flex flex-col gap-2 short:gap-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {(['all', 'team'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChatChannel(ch)}
                  className={`px-2 py-0.5 rounded-md text-[0.625rem] font-black uppercase cursor-pointer ${
                    chatChannel === ch
                      ? ch === 'team'
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {ch === 'all' ? 'General' : 'Solo Equipo'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              aria-label="Cerrar chat"
              className="text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="max-h-40 short:max-h-20 overflow-y-auto overscroll-contain custom-scroll space-y-1.5 text-xs">
            {visibleMessages.length === 0 && (
              <p className="text-slate-400 italic text-[0.6875rem]">
                Sin mensajes aún. ¡Tira un vacile limpio!
              </p>
            )}
            {visibleMessages.map((m) => {
              const senderId = m.senderId;
              const isOther = !m.system && Boolean(senderId) && senderId !== playerId;
              const isMuted = Boolean(senderId && mutedSet.has(senderId));
              return (
                <div key={m.id} className="leading-snug flex items-start justify-between gap-1.5">
                  <div className="min-w-0 flex-1 break-words">
                    {m.system ? (
                      <span className="text-slate-300 italic">{m.text}</span>
                    ) : (
                      <>
                        {m.channel === 'team' && (
                          <span className="mr-1 px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[0.5625rem] font-black">
                            EQUIPO
                          </span>
                        )}
                        <span
                          className={`font-black ${
                            onlineTeamStyle(m.teamIndex).textClass
                          }`}
                        >
                          {m.senderName}:{' '}
                        </span>
                        <span className="text-slate-100">{m.text}</span>
                      </>
                    )}
                  </div>
                  {isOther && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => senderId && toggleMutePlayer(senderId)}
                        aria-label={`Silenciar a ${m.senderName}`}
                        title={isMuted ? 'Quitar silencio' : 'Silenciar jugador'}
                        className="p-0.5 text-slate-400 hover:text-amber-300 cursor-pointer"
                      >
                        {isMuted ? (
                          <Volume2 className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <VolumeX className="w-3 h-3" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void reportPlayer(m.senderName, 'Chat inapropiado', senderId)
                        }
                        aria-label={`Reportar a ${m.senderName}`}
                        title="Reportar jugador"
                        className="p-0.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <form onSubmit={handleChatSubmit} className="flex gap-1.5">
            <input
              type="text"
              maxLength={140}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setChatOpen(false);
                }
              }}
              placeholder={
                chatChannel === 'team' ? 'Mensaje a tu equipo...' : 'Mensaje a todos...'
              }
              aria-label="Escribir mensaje en el chat"
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white"
            />
            <button
              type="submit"
              aria-label="Enviar mensaje"
              className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </form>
        </div>
      )}
    </>
  );
});

export const OnlineMatchOverlay = memo(function OnlineMatchOverlay({
  isLocalPlayersTurn,
  activeWormName,
  activeWormOwnerName,
  activeWormOwnerPlayerId,
  activeWormBotControlled,
  turnsUntilMyTurn,
  onGetEmoteTarget,
}: OnlineMatchOverlayProps) {
  const lobby = useOnlineStore((s) => s.lobby);
  const playerId = useOnlineStore((s) => s.playerId);
  const isSpectating = useOnlineStore((s) => s.isSpectating);
  const chatCount = useOnlineStore((s) => s.chatMessages.length);
  const myPingMs = useOnlineStore((s) => s.myPingMs);
  const reconnecting = useOnlineStore((s) => s.reconnecting);
  const sendEmote = useOnlineStore((s) => s.sendEmote);
  const voteSurrender = useOnlineStore((s) => s.voteSurrender);
  const reclaimControl = useOnlineStore((s) => s.reclaimControl);

  const arsenalOpen = useGameStore(s => s.arsenalOpen);
  const [chatOpen, setChatOpen] = useState(false);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [confirmSurrender, setConfirmSurrender] = useState(false);

  useEffect(() => {
    if (!confirmSurrender) return;
    const id = window.setTimeout(() => setConfirmSurrender(false), 4500);
    return () => window.clearTimeout(id);
  }, [confirmSurrender]);

  const handleEmotePick = useCallback(
    (id: QuickEmoteId) => {
      const target = onGetEmoteTarget?.();
      sendEmote(id, target?.x, target?.y);
      setEmoteOpen(false);
    },
    [onGetEmoteTarget, sendEmote],
  );

  const myPlayer = lobby?.players.find((p) => p.playerId === playerId);
  const activeTournamentMatch = lobby?.tournament?.active
    ? lobby.tournament.matches.find((m) => m.matchId === lobby.tournament?.currentMatchId)
    : null;
  const isWatchingOnly =
    isSpectating ||
    !myPlayer ||
    Boolean(
      activeTournamentMatch &&
        activeTournamentMatch.playerAId !== playerId &&
        activeTournamentMatch.playerBId !== playerId,
    );
  const myTeamIndex = activeTournamentMatch
    ? activeTournamentMatch.playerAId === playerId
      ? 0
      : activeTournamentMatch.playerBId === playerId
        ? 1
        : undefined
    : myPlayer?.teamIndex;
  const canSurrender = Boolean(
    !isWatchingOnly && lobby && lobby.phase === 'playing' && myTeamIndex !== undefined,
  );
  const activeSurrender =
    myTeamIndex !== undefined
      ? lobby?.surrenderVotes?.[myTeamIndex] ??
        (lobby?.surrenderVote?.teamIndex === myTeamIndex ? lobby.surrenderVote : null)
      : null;
  const alreadyVotedSurrender = Boolean(activeSurrender?.votes.includes(playerId));
  const isMyWormCoveredByAfkBot =
    Boolean(playerId) &&
    activeWormOwnerPlayerId === playerId &&
    activeWormBotControlled;

  if (arsenalOpen) return null;

  return (
    <div data-expanded={chatOpen || emoteOpen || undefined} className="network-overlay pointer-events-none fixed top-[calc(max(0.5rem,env(safe-area-inset-top))+3.5rem)] left-[max(0.75rem,env(safe-area-inset-left))] short:top-[calc(max(0.5rem,env(safe-area-inset-top))+3rem)] z-20 flex flex-col items-start gap-2 max-w-[calc(100vw-1.5rem)]">
      {/* Turn Status + Ping + Reconnecting Badge */}
      <div className="network-turn pointer-events-auto flex flex-wrap items-center gap-1.5">
        <div
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-black comic-border-sm ${
            isLocalPlayersTurn
              ? 'bg-emerald-400 text-slate-950'
              : 'bg-slate-900/92 text-slate-100'
          }`}
        >
          <Wifi className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>
            {isWatchingOnly
              ? '👁️ Modo Espectador'
              : isLocalPlayersTurn
                ? '¡ES TU TURNO!'
                : activeWormBotControlled && activeWormOwnerName
                  ? `🤖 CPU cubriendo a ${activeWormOwnerName}`
                  : activeWormBotControlled
                  ? `Turno CPU (${activeWormName})`
                  : `Turno de ${activeWormOwnerName ?? activeWormName}`}
          </span>
          {!isLocalPlayersTurn &&
            typeof turnsUntilMyTurn === 'number' &&
            turnsUntilMyTurn > 0 && (
              <span className="short:hidden px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/60 text-amber-200 text-[0.625rem] font-black">
                Tu turno en {turnsUntilMyTurn}
              </span>
            )}
          {lobby?.roomCode && (
            <span className="short:hidden px-1.5 py-0.5 rounded bg-slate-950/35 text-[0.625rem] font-mono">
              {roomModeLabel(lobby.settings.mode)} · {formatRoomCode(lobby.roomCode)}
            </span>
          )}
          <PingBars ms={myPingMs} />
        </div>

        {isMyWormCoveredByAfkBot && (
          <button
            type="button"
            onClick={reclaimControl}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black comic-border-sm cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Retomar control
          </button>
        )}

        {reconnecting && (
          <div
            role="status"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black comic-border-sm"
          >
            <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            Reconectando...
          </div>
        )}
      </div>

      {/* Action Buttons: Chat, Emotes/Pings, Surrender */}
      <div className="network-actions pointer-events-auto flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            setEmoteOpen(false);
            setChatOpen(v => !v);
          }}
          aria-expanded={chatOpen}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900/92 hover:bg-slate-800 text-xs font-extrabold text-sky-300 border border-slate-700 cursor-pointer"
        >
          <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
          Chat <span className="short:hidden">({chatCount})</span>
        </button>

        {!isWatchingOnly && (
          <button
            type="button"
            onClick={() => {
              setChatOpen(false);
              setEmoteOpen(v => !v);
            }}
            aria-expanded={emoteOpen}
            aria-label="Abrir rueda de emotes y pings rápidos"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900/92 hover:bg-slate-800 text-xs font-extrabold text-amber-300 border border-slate-700 cursor-pointer"
          >
            <Smile className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="short:hidden">Emotes / Ping</span>
          </button>
        )}

        {canSurrender && (
          <button
            type="button"
            aria-label={confirmSurrender ? 'Confirmar rendición' : 'Rendirse'}
            disabled={alreadyVotedSurrender}
            onClick={() => {
              if (!activeSurrender && !confirmSurrender) {
                setConfirmSurrender(true);
                return;
              }
              setConfirmSurrender(false);
              voteSurrender();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-600 disabled:bg-rose-900/80 text-white text-xs font-black border border-rose-400 cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5" aria-hidden="true" />
            {activeSurrender
              ? `Rendirse (${activeSurrender.votes.length}/${activeSurrender.required})`
              : confirmSurrender
                ? '¿Confirmar rendición?'
                : <span className="short:hidden">Rendirse</span>}
          </button>
        )}

        <span className="hidden xl:inline-block short:hidden px-2 py-1 rounded-lg bg-slate-950/75 text-[0.625rem] font-bold text-slate-300 border border-slate-800">
          Alt+Clic: Ping táctico
        </span>
      </div>

      {/* Quick Emote & Ping Wheel */}
      {emoteOpen && (
        <div className="network-sheet pointer-events-auto animate-pop-in w-72 bg-slate-900/95 rounded-2xl comic-border-sm p-2.5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[0.6875rem] font-black uppercase text-amber-300">
              Pings y Emotes Rápidos
            </span>
            <button
              type="button"
              onClick={() => setEmoteOpen(false)}
              aria-label="Cerrar rueda de emotes"
              className="text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {QUICK_EMOTES.map((em) => (
              <button
                key={em.id}
                type="button"
                onClick={() => handleEmotePick(em.id)}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-amber-400 hover:text-slate-950 text-left text-xs font-extrabold text-slate-100 border border-slate-700 cursor-pointer transition-colors"
              >
                <span aria-hidden="true">{em.icon}</span>
                <span className="truncate">{em.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Isolated Chat Subpanel: NEVER re-renders when HUD turn props change! */}
      <OnlineChatSection chatOpen={chatOpen} setChatOpen={setChatOpen} />
    </div>
  );
});
