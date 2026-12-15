import { useCopyInvite } from '../useCopyInvite';
import { getPublicAssetUrl, panoramaPath } from '../../../renderer/AssetLoader';
import { FormEvent, memo, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Dices,
  Globe,
  KeyRound,
  Link2,
  Lock,
  Play,
  QrCode,
  Send,
  Share2,
  Unlock,
  X,
} from 'lucide-react';
import { BIOMES, TOPOGRAPHIES } from '../../../data/biomes';
import { ROLE_META, getSkinById } from '../../../data/pokemonSkins';
import { TYPE_META } from '../../../data/typeChart';
import { WormPreviewCanvas } from '../../WormPreviewCanvas';
import { HELD_ITEMS, HeldItemId, getHeldItemById } from '../../../data/heldItems';
import { HeldItemSpriteIcon, TypeSpriteIcon } from '../../AssetIcons';
import { MATCH_SCHEMES } from '../../../data/schemes';
import { getLoadedOnlineClient } from '../../../net/onlineRuntime';
import { OnlineRoomMode } from '../../../net/protocol';
import { onlineTeamStyle, roomModeLabel } from '../../../net/teams';
import { ConfirmDialog } from '../../ModalDialog';
import { TournamentBracketPanel } from '../TournamentBracketPanel';
import { useOnlineStore } from '../../../store/useOnlineStore';
import { MapPreviewCanvas } from '../../MapPreviewCanvas';
import { InviteFriendsStrip } from '../../OnlineSocialPanels';
import { QrCodeSvg } from '../../QrCodeSvg';
import { formatRoomCode, buildInviteUrl } from './hubFormat';
import { TrainerChip, TrainerProfileModal } from './TrainerProfileModal';
import { CustomRulesFields, LobbyTeamsBoard } from './teams';

// ==================== VIEW 1: MATCH LOBBY ====================

export const MatchLobbyView = memo(function MatchLobbyView() {
  const lobby = useOnlineStore((s) => s.lobby);
  const playerId = useOnlineStore((s) => s.playerId);
  const playerName = useOnlineStore((s) => s.playerName);
  const playerSkinId = useOnlineStore((s) => s.playerSkinId);
  const chatMessages = useOnlineStore((s) => s.chatMessages);
  const playerPings = useOnlineStore((s) => s.playerPings);
  const updateProfile = useOnlineStore((s) => s.updateProfile);
  const switchTeam = useOnlineStore((s) => s.switchTeam);
  const toggleReady = useOnlineStore((s) => s.toggleReady);
  const updateSettings = useOnlineStore((s) => s.updateSettings);
  const startMatch = useOnlineStore((s) => s.startMatch);
  const startTournament = useOnlineStore((s) => s.startTournament);
  const cancelTournament = useOnlineStore((s) => s.cancelTournament);
  const kickPlayer = useOnlineStore((s) => s.kickPlayer);
  const setRoomLocked = useOnlineStore((s) => s.setRoomLocked);
  const sendChat = useOnlineStore((s) => s.sendChat);
  const leaveOnlineSession = useOnlineStore((s) => s.leaveOnlineSession);

  const [profileOpen, setProfileOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const { copiedKey, copyText } = useCopyInvite();
  const [showQr, setShowQr] = useState(false);
  const [pendingKick, setPendingKick] = useState<{ playerId: string; name: string } | null>(null);

  const history = useRef<HTMLDivElement>(null);
  const followChat = useRef(true);
  useEffect(() => {
    const node = history.current;
    if (node && followChat.current) node.scrollTop = node.scrollHeight;
  }, [chatMessages]);

  if (!lobby) return null;
  const skin = getSkinById(playerSkinId);

  const mySessionId = getLoadedOnlineClient()?.getMatchSessionId() ?? null;
  const me = lobby.players.find((p) => p.playerId === playerId);
  const isHost = lobby.hostSessionId === mySessionId;
  const isCustom = lobby.settings.mode === 'custom';
  const canEdit = isHost && lobby.phase === 'lobby';
  const inviteUrl = buildInviteUrl('sala', lobby.roomCode);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const mapSeed = lobby.settings.mapSeed ?? 1337;

  const handleShare = async () => {
    if (!canNativeShare) {
      void copyText('link', inviteUrl, 'Enlace de invitación');
      return;
    }
    try {
      await navigator.share({
        title: 'PokéWorms · ¡Únete a mi sala!',
        text: `Entra a mi sala ${roomModeLabel(lobby.settings.mode)} con el código ${lobby.roomCode}`,
        url: inviteUrl,
      });
    } catch {
      // user cancelled share sheet
    }
  };

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    followChat.current = true;
    sendChat(chatInput, 'all');
    setChatInput('');
  };

  const allReadyCount = lobby.players.filter((p) => p.connected && p.ready).length;
  const connectedHumans = lobby.players.filter((p) => p.connected).length;

  return (
    <div style={{ '--arena': `url("${getPublicAssetUrl(panoramaPath(lobby.settings.biome))}")` } as React.CSSProperties}
      className="relative w-full h-full arcade-screen network-room flex flex-col safe-screen safe-screen-tight-y">
      {/* Full-Screen 3-2-1 Countdown Overlay with Map Preview! */}
      {lobby.phase === 'countdown' && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed inset-0 z-40 bg-slate-950/92 backdrop-blur-xs flex safe-screen safe-screen-tight-y overflow-y-auto"
        >
          <div className="m-auto animate-pop-in max-w-lg w-full bg-slate-900 rounded-3xl comic-border p-6 text-center space-y-4 short:p-2 short:space-y-1">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-widest">
              ¡TODOS A SUS PUESTOS! · {roomModeLabel(lobby.settings.mode)}
              {lobby.isRankedMatch ? ' · RANKED' : ''}
            </span>

            <div className="flex justify-center">
              <MapPreviewCanvas
                biome={lobby.settings.biome}
                topography={lobby.settings.topography}
                seed={mapSeed}
                width={380}
                height={170}
                className="w-full max-w-[23.75rem] h-auto short:max-h-[38dvh] object-contain"
              />
            </div>

            <div className="text-7xl sm:text-8xl short:text-5xl font-black text-amber-300 comic-outline leading-none tabular-nums">
              {Math.max(1, lobby.countdownSeconds)}
            </div>
            <p className="text-sm font-extrabold text-slate-200">
              {BIOMES.find((b) => b.id === lobby.settings.biome)?.name} ·{' '}
              {TOPOGRAPHIES.find((t) => t.id === lobby.settings.topography)?.name}
            </p>
          </div>
        </div>
      )}

      {/* Header: what room this is + how to invite (always visible) */}
      <header className="max-w-6xl w-full mx-auto shrink-0 flex flex-wrap items-center gap-2 sm:gap-3 bg-slate-900/90 p-2 sm:p-3 rounded-2xl comic-border">
        <button
          type="button"
          onClick={() => void leaveOnlineSession()}
          aria-label="Salir de la sala"
          title="Salir de la sala"
          className="min-h-11 min-w-11 flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black text-[0.6875rem] uppercase">
              {lobby.settings.mode === '1v1' ? '1 VS 1' : lobby.settings.mode === '4v4' ? '4 VS 4' : 'Personalizada'}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[0.6875rem] font-black ${
                lobby.isRankedMatch
                  ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/50'
                  : 'bg-slate-800 text-slate-200'
              }`}
            >
              {lobby.isRankedMatch ? '🏆 Ranked' : 'Casual · sin ELO'}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 text-[0.6875rem] font-bold">
              {lobby.settings.privacy === 'private' ? (
                <>
                  <Lock className="w-3 h-3 text-amber-300" aria-hidden="true" /> Privada
                </>
              ) : (
                <>
                  <Globe className="w-3 h-3 text-emerald-400" aria-hidden="true" /> Pública
                </>
              )}
            </span>
            {(lobby.spectatorsCount ?? 0) > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-sky-950/70 border border-sky-400/40 text-sky-200 text-[0.6875rem] font-bold">
                👁️ {lobby.spectatorsCount}
              </span>
            )}
          </div>
          <h1 className="text-lg sm:text-2xl font-black text-white truncate leading-tight mt-0.5 short:sr-only">
            Sala de combate
          </h1>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => copyText('code', lobby.roomCode, 'Código de sala')}
            aria-label={`Copiar código de sala ${lobby.roomCode}`}
            title="Copiar código"
            className="min-h-11 inline-flex items-center gap-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black comic-border-sm cursor-pointer"
          >
            <KeyRound className="w-4 h-4 text-amber-300" aria-hidden="true" />
            <span className="font-mono text-base sm:text-lg tracking-widest">
              {formatRoomCode(lobby.roomCode)}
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
            aria-label="Compartir enlace de invitación"
            title="Compartir enlace de invitación"
            className="min-h-11 min-w-11 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 font-black text-xs border border-slate-600 cursor-pointer"
          >
            {canNativeShare ? (
              <Share2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Link2 className="w-4 h-4" aria-hidden="true" />
            )}
            <span className="hidden lg:inline">{copiedKey === 'link' ? '¡Copiado!' : 'Invitar'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowQr((v) => !v)}
            aria-expanded={showQr}
            aria-label="Mostrar código QR para unirse desde el móvil"
            title="QR para móvil"
            className={`min-h-11 min-w-11 flex items-center justify-center rounded-xl border cursor-pointer ${
              showQr
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-600'
            }`}
          >
            <QrCode className="w-4 h-4" aria-hidden="true" />
          </button>

          {isHost && !lobby.isMatchedRoom && lobby.phase === 'lobby' && (
            <button
              type="button"
              onClick={() => setRoomLocked(!lobby.roomLocked)}
              title={
                lobby.roomLocked
                  ? 'Desbloquear sala para permitir nuevos jugadores'
                  : 'Bloquear sala (los jugadores actuales podrán reconectar)'
              }
              aria-label={lobby.roomLocked ? 'Desbloquear sala' : 'Bloquear sala'}
              aria-pressed={Boolean(lobby.roomLocked)}
              className={`min-h-11 min-w-11 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl font-black text-xs border cursor-pointer ${
                lobby.roomLocked
                  ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-600'
              }`}
            >
              {lobby.roomLocked ? (
                <Lock className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Unlock className="w-4 h-4" aria-hidden="true" />
              )}
              <span className="hidden lg:inline">{lobby.roomLocked ? 'Bloqueada' : 'Bloquear'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Scrollable body */}
      <main className="min-h-0 overflow-y-auto overscroll-contain custom-scroll mt-3 short:mt-2">
        <div className="max-w-6xl mx-auto space-y-3 short:space-y-2">
          {showQr && (
            <div className="animate-fade-in-up bg-slate-900/95 p-3 sm:p-4 rounded-2xl comic-border flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <QrCodeSvg value={inviteUrl} size={128} label={`QR para sala ${lobby.roomCode}`} />
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-black text-amber-300">
                    Escanea con el móvil para unirte al instante
                  </p>
                  <p className="text-xs font-mono text-slate-300 break-all">{inviteUrl}</p>
                  <p className="text-xs font-bold text-slate-300">
                    Código:{' '}
                    <strong className="font-mono text-white text-sm tracking-widest">
                      {formatRoomCode(lobby.roomCode)}
                    </strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQr(false)}
                aria-label="Cerrar código QR"
                className="min-h-11 min-w-11 flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Teams: Red vs Blue side by side, or the custom room's colored teams (also on landscape phones) */}
          <LobbyTeamsBoard
            lobby={lobby}
            myPlayerId={playerId}
            playerPings={playerPings}
            onSwitchTeam={switchTeam}
            onSetBots={canEdit ? (customBots) => updateSettings({ customBots }) : undefined}
            onKick={
              isHost && !lobby.isMatchedRoom && lobby.phase === 'lobby'
                ? (p) => setPendingKick({ playerId: p.playerId, name: p.name })
                : undefined
            }
          />

          <InviteFriendsStrip />

          <div className="room-panels grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 short:gap-2">
            {/* You: Poké-Worm + held item (full skin grid lives in the profile modal) */}
            <div className="bg-slate-900/90 rounded-2xl comic-border p-3 sm:p-4 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                Tu Poké-Worm
              </h3>
              <div className="room-portrait">
                <WormPreviewCanvas skinId={playerSkinId} size={142} />
                <span><TypeSpriteIcon type={skin.type} /> {TYPE_META[skin.type].label} · {ROLE_META[skin.role].label}</span>
              </div>
              <TrainerChip onClick={() => setProfileOpen(true)} className="w-full" disabled={lobby.phase !== 'lobby'} />
              <label className="flex items-center justify-between gap-2 text-xs font-bold text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <HeldItemSpriteIcon
                    itemId={me?.heldItem}
                    size={18}
                    className="w-4 h-4"
                    lowPriority
                  />
                  Objeto equipado
                </span>
                <select
                  value={me?.heldItem ?? 'none'}
                  disabled={lobby.phase !== 'lobby'}
                  onChange={(e) =>
                    void updateProfile(
                      playerName,
                      playerSkinId,
                      e.target.value as HeldItemId,
                    )
                  }
                  className="min-h-11 max-w-[60%] px-2 rounded-lg bg-slate-800 border border-slate-700 text-xs font-bold text-amber-200 cursor-pointer"
                >
                  {HELD_ITEMS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="room-perk">
                <b>{skin.passiveName}</b> {skin.passiveDescription}
                {me?.heldItem && me.heldItem !== 'none' && <span>{getHeldItemById(me.heldItem).description}</span>}
              </p>
            </div>

          {/* Match Settings + Seed Map Thumbnail */}
          <div className="bg-slate-900/90 rounded-2xl comic-border p-3 sm:p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                Mapa y Reglas
              </h3>
              {isHost ? (
                <button
                  type="button"
                  disabled={lobby.phase !== 'lobby'}
                  onClick={() =>
                    updateSettings({
                      mapSeed: Math.floor(1000 + Math.random() * 899999),
                    })
                  }
                  className="min-h-9 inline-flex items-center gap-1 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[0.6875rem] font-black text-amber-300 border border-slate-700 cursor-pointer disabled:opacity-40"
                >
                  <Dices className="w-3 h-3" aria-hidden="true" /> Nueva semilla
                </button>
              ) : (
                <span className="text-[0.625rem] font-bold text-slate-300">
                  Solo el Host edita
                </span>
              )}
            </div>

            {/* Live Seed-Generated Map Thumbnail */}
            <MapPreviewCanvas
              biome={lobby.settings.biome}
              topography={lobby.settings.topography}
              seed={mapSeed}
              width={280}
              height={110}
              className="w-full h-auto"
            />

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="font-bold text-slate-300 block">Modo</span>
                <select
                  disabled={!canEdit}
                  value={lobby.settings.mode}
                  onChange={(e) =>
                    updateSettings({ mode: e.target.value as OnlineRoomMode })
                  }
                  className="w-full min-h-11 px-2.5 rounded-xl bg-slate-800 border border-slate-700 font-bold text-white disabled:opacity-50"
                >
                  <option value="1v1">1 vs 1 (3 gusanos c/u)</option>
                  <option value="4v4">4 vs 4 (8 jugadores)</option>
                  {(lobby.settings.privacy === 'private' || isCustom) && (
                    <option value="custom">Personalizada (equipos libres)</option>
                  )}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-bold text-slate-300 block">Esquema</span>
                <select
                  disabled={!canEdit}
                  value={lobby.settings.scheme}
                  onChange={(e) =>
                    updateSettings({
                      scheme: e.target.value as typeof lobby.settings.scheme,
                    })
                  }
                  className="w-full min-h-11 px-2.5 rounded-xl bg-slate-800 border border-slate-700 font-bold text-white disabled:opacity-50"
                >
                  {MATCH_SCHEMES.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-bold text-slate-300 block">Bioma</span>
                <select
                  disabled={!canEdit}
                  value={lobby.settings.biome}
                  onChange={(e) =>
                    updateSettings({
                      biome: e.target.value as typeof lobby.settings.biome,
                    })
                  }
                  className="w-full min-h-11 px-2.5 rounded-xl bg-slate-800 border border-slate-700 font-bold text-white disabled:opacity-50"
                >
                  {BIOMES.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-bold text-slate-300 block">Relieve</span>
                <select
                  disabled={!canEdit}
                  value={lobby.settings.topography}
                  onChange={(e) =>
                    updateSettings({
                      topography: e.target.value as typeof lobby.settings.topography,
                    })
                  }
                  className="w-full min-h-11 px-2.5 rounded-xl bg-slate-800 border border-slate-700 font-bold text-white disabled:opacity-50"
                >
                  {TOPOGRAPHIES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {isCustom && (
              <CustomRulesFields
                wormsPerPlayer={lobby.settings.wormsPerPlayer ?? 3}
                balanceTeams={lobby.settings.balanceTeams !== false}
                disabled={!canEdit}
                onChange={updateSettings}
              />
            )}

            {!isCustom && (
            <label className="flex items-center justify-between min-h-11 px-2.5 rounded-xl bg-slate-800/70 border border-slate-700 cursor-pointer">
              <span className="text-xs font-bold text-slate-200 inline-flex items-center gap-1.5">
                <Bot className="w-4 h-4 text-sky-400" aria-hidden="true" /> Rellenar huecos con Bots
              </span>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={lobby.settings.fillWithBots}
                onChange={(e) =>
                  updateSettings({ fillWithBots: e.target.checked })
                }
                className="w-5 h-5 accent-emerald-400"
              />
            </label>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center justify-between gap-1 min-h-11 px-2 rounded-xl bg-slate-800/70 border border-slate-700 cursor-pointer text-[0.6875rem] font-bold text-amber-200">
                <span>⏱️ Reloj Ajedrez</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={Boolean(lobby.settings.chessClockEnabled)}
                  onChange={(e) =>
                    updateSettings({ chessClockEnabled: e.target.checked })
                  }
                  className="w-5 h-5 accent-amber-400"
                />
              </label>
              <label className="flex items-center justify-between gap-1 min-h-11 px-2 rounded-xl bg-slate-800/70 border border-slate-700 cursor-pointer text-[0.6875rem] font-bold text-fuchsia-200">
                <span>🌟 Legendario</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={lobby.settings.legendaryEventEnabled !== false}
                  onChange={(e) =>
                    updateSettings({ legendaryEventEnabled: e.target.checked })
                  }
                  className="w-5 h-5 accent-fuchsia-400"
                />
              </label>
            </div>
          </div>

          {/* Lobby Chat */}
          <div className="room-chat bg-slate-900/90 rounded-2xl comic-border p-3 sm:p-4 flex flex-col h-56 sm:col-span-2 lg:col-span-1">
            <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 mb-2">
              Chat de Sala
            </h3>
            <div ref={history} role="log" aria-label="Mensajes de la sala"
              onScroll={event => {
                const node = event.currentTarget;
                followChat.current = node.scrollHeight - node.clientHeight - node.scrollTop < 24;
              }}
              className="flex-1 overflow-y-auto custom-scroll space-y-1.5 pr-1 text-xs min-h-[5rem]">
              {chatMessages.map((m) => (
                <div key={m.id} className="leading-snug">
                  {m.system ? (
                    <span className="text-slate-300 italic">{m.text}</span>
                  ) : (
                    <>
                      <span
                        className={`font-black ${
                          m.teamIndex >= 0 ? onlineTeamStyle(m.teamIndex).textClass : 'text-amber-300'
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
            <form onSubmit={handleChatSubmit} className="flex gap-1.5 mt-2">
              <input
                type="text"
                maxLength={140}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Escribe a la sala..."
                aria-label="Escribir mensaje en el chat de la sala"
                className="flex-1 min-w-0 min-h-11 px-3 rounded-xl bg-slate-800 border border-slate-700 text-sm text-white"
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                aria-label="Enviar mensaje"
                className="min-h-11 min-w-11 flex items-center justify-center rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </div>
          </div>

          {!lobby.isMatchedRoom && (
            <TournamentBracketPanel
              tournament={lobby.tournament}
              isHost={isHost}
              connectedPlayersCount={lobby.players.filter((p) => p.connected).length}
              onStartTournament={startTournament}
              onCancelTournament={cancelTournament}
            />
          )}
        </div>
      </main>

      {/* Action bar: always visible, so "Ready / Start" never hides below the fold */}
      <footer className="max-w-6xl w-full mx-auto shrink-0 mt-3 short:mt-2 flex items-center gap-2 sm:gap-3 bg-slate-900/95 p-2 sm:p-3 rounded-2xl comic-border">
        <p className="flex-1 min-w-0 text-xs sm:text-sm font-bold text-slate-300 leading-tight">
          Listos{' '}
          <strong className="text-emerald-300 tabular-nums">
            {allReadyCount}/{connectedHumans}
          </strong>
          <span className="hidden md:inline">
            {' '}
            · empieza sola cuando todos estén listos{isHost ? ', o pulsa Iniciar ya' : ''}
          </span>
        </p>
        <button
          type="button"
          disabled={lobby.phase !== 'lobby'}
          onClick={toggleReady}
          aria-pressed={Boolean(me?.ready)}
          className={`min-h-12 px-4 sm:px-6 rounded-xl font-black text-sm sm:text-base comic-border-sm cursor-pointer disabled:opacity-50 ${
            me?.ready
              ? 'bg-slate-700 hover:bg-slate-600 text-white'
              : 'bg-sky-400 hover:bg-sky-300 text-slate-950'
          }`}
        >
          {me?.ready ? 'Cancelar listo' : '¡Estoy listo!'}
        </button>
        {isHost && (
          <button
            type="button"
            disabled={lobby.phase !== 'lobby'}
            onClick={startMatch}
            className="min-h-12 inline-flex items-center justify-center gap-1.5 px-4 sm:px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm sm:text-base comic-border-sm cursor-pointer disabled:opacity-50"
          >
            <Play className="w-4 h-4 fill-slate-950" aria-hidden="true" /> Iniciar ya
          </button>
        )}
      </footer>

      <TrainerProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />

      <ConfirmDialog
        open={Boolean(pendingKick)}
        title="Expulsar jugador"
        message={pendingKick ? `¿Expulsar a ${pendingKick.name} de la sala?` : ''}
        confirmLabel="Expulsar"
        danger
        onCancel={() => setPendingKick(null)}
        onConfirm={() => {
          if (pendingKick) kickPlayer(pendingKick.playerId);
          setPendingKick(null);
        }}
      />
    </div>
  );
});
