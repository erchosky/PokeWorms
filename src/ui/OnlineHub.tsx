import { FormEvent, memo, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Crown,
  Dices,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Play,
  QrCode,
  Radio,
  RefreshCw,
  RotateCcw,
  Send,
  Share2,
  Shield,
  Swords,
  Trophy,
  Unlock,
  UserCircle2,
  UserMinus,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { BIOMES, TOPOGRAPHIES } from '../data/biomes';
import { HELD_ITEMS, HeldItemId } from '../data/heldItems';
import { HeldItemSpriteIcon } from './AssetIcons';
import { POKEMON_SKINS, PokemonSkinId } from '../data/pokemonSkins';
import { MATCH_SCHEMES } from '../data/schemes';
import { TYPE_META } from '../data/typeChart';
import { soundEngine } from '../audio/SoundEngine';
import { getLoadedOnlineClient } from '../net/onlineRuntime';
import {
  CURRENT_SEASON_NAME,
  getRankTierForElo,
  LobbyPlayerInfo,
  OnlineGameMode,
  OnlineQueueType,
} from '../net/protocol';
import { ConfirmDialog } from './ModalDialog';
import { OnlineErrorBanner } from './online/OnlineErrorBanner';
import { TournamentBracketPanel } from './online/TournamentBracketPanel';
import { useGameStore } from '../store/useGameStore';
import { useOnlineStore } from '../store/useOnlineStore';
import { MapPreviewCanvas } from './MapPreviewCanvas';
import { PingBars } from './OnlineMatchOverlay';
import {
  AccountTabPanel,
  FriendsTabPanel,
  InviteFriendsStrip,
  RankingTabPanel,
} from './OnlineSocialPanels';
import { QrCodeSvg } from './QrCodeSvg';
import { WormPreviewCanvas } from './WormPreviewCanvas';

function formatRoomCode(code: string): string {
  const clean = code.trim().toUpperCase();
  return clean.length >= 4 ? `PKW·${clean}` : clean;
}

function formatMmSs(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function buildInviteUrl(kind: 'sala' | 'grupo', code: string): string {
  if (typeof window === 'undefined') return code;
  return `${window.location.origin}${window.location.pathname}?${kind}=${encodeURIComponent(code)}`;
}

// ==================== VIEW 1: MATCH LOBBY ====================

const MatchLobbyView = memo(function MatchLobbyView() {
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
  const pushToast = useOnlineStore((s) => s.pushToast);

  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const nameInput = nameDraft ?? playerName;
  const [chatInput, setChatInput] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [pendingKick, setPendingKick] = useState<{ playerId: string; name: string } | null>(null);

  if (!lobby) return null;

  const mySessionId = getLoadedOnlineClient()?.getMatchSessionId() ?? null;
  const me = lobby.players.find((p) => p.playerId === playerId);
  const isHost = lobby.hostSessionId === mySessionId;
  const maxPerTeam = lobby.settings.mode === '1v1' ? 1 : 4;
  const team0 = lobby.players.filter((p) => p.teamIndex === 0);
  const team1 = lobby.players.filter((p) => p.teamIndex === 1);
  const inviteUrl = buildInviteUrl('sala', lobby.roomCode);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const mapSeed = lobby.settings.mapSeed ?? 1337;

  const copyText = (key: string, text: string, label: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    pushToast('success', `${label} copiado al portapapeles.`);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleShare = async () => {
    if (!canNativeShare) {
      copyText('link', inviteUrl, 'Enlace de invitación');
      return;
    }
    try {
      await navigator.share({
        title: 'PokéWorms · ¡Únete a mi sala!',
        text: `Entra a mi sala ${lobby.settings.mode.toUpperCase()} con el código ${lobby.roomCode}`,
        url: inviteUrl,
      });
    } catch {
      // user cancelled share sheet
    }
  };

  const handleProfileNameCommit = () => {
    const trimmed = nameInput.trim();
    if (trimmed && trimmed !== playerName) {
      void updateProfile(trimmed, playerSkinId);
    }
    setNameDraft(null);
  };

  const handleSkinPick = (skinId: PokemonSkinId) => {
    soundEngine.playUi('pick_worm');
    soundEngine.playCry(skinId);
    void updateProfile(nameInput.trim() || playerName, skinId);
  };

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sendChat(chatInput, 'all');
    setChatInput('');
  };

  const allReadyCount = lobby.players.filter((p) => p.connected && p.ready).length;
  const connectedHumans = lobby.players.filter((p) => p.connected).length;

  const renderTeamColumn = (
    title: string,
    teamIdx: 0 | 1,
    accentBg: string,
    accentText: string,
    players: LobbyPlayerInfo[],
  ) => {
    const slots = Array.from({ length: maxPerTeam }, (_, idx) => players[idx] ?? null);
    const canJoinTeam =
      me &&
      me.teamIndex !== teamIdx &&
      players.length < maxPerTeam &&
      lobby.phase === 'lobby';

    return (
      <div className="bg-slate-900/90 rounded-2xl comic-border p-3.5 sm:p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={`w-3.5 h-3.5 rounded-full ${accentBg} border-2 border-slate-950`} />
            <h2 className={`font-black text-base uppercase tracking-wide ${accentText}`}>
              {title}
            </h2>
            <span className="text-xs font-extrabold text-slate-300">
              ({players.length}/{maxPerTeam})
            </span>
          </div>
          {canJoinTeam && (
            <button
              type="button"
              onClick={() => switchTeam(teamIdx)}
              className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-black text-amber-300 border border-slate-600 cursor-pointer"
            >
              Unirme aquí
            </button>
          )}
        </div>

        {/* Compact 2-column grid on mobile for 4v4! */}
        <div
          className={
            maxPerTeam > 1
              ? 'grid grid-cols-2 sm:grid-cols-1 gap-2'
              : 'space-y-2'
          }
        >
          {slots.map((slot, idx) =>
            slot ? (
              <div
                key={slot.playerId}
                className={`flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 p-2.5 rounded-xl border ${
                  slot.playerId === playerId
                    ? 'bg-slate-800/95 border-amber-400/80'
                    : 'bg-slate-800/65 border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <WormPreviewCanvas
                    skinId={slot.skinId}
                    size={42}
                    celebrating={slot.ready}
                    animate={slot.ready}
                    className="shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-black text-xs sm:text-sm text-white truncate">
                        {slot.name}
                      </span>
                      {slot.isHost && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[0.625rem] font-black">
                          <Crown className="w-3 h-3" aria-hidden="true" /> HOST
                        </span>
                      )}
                      {slot.partyCode && (
                        <span className="px-1.5 py-0.5 rounded bg-fuchsia-500/20 text-fuchsia-300 text-[0.625rem] font-black">
                          GRUPO {slot.partyCode}
                        </span>
                      )}
                      {slot.playerId === playerId && (
                        <span className="text-[0.625rem] font-black text-sky-300">(TÚ)</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                      {slot.tier && (
                        <span
                          className="px-1.5 py-0.5 rounded bg-slate-950 border text-[0.5625rem] font-black"
                          style={{
                            borderColor: slot.tier.color,
                            color: slot.tier.color,
                          }}
                        >
                          {slot.tier.label} · {slot.elo ?? 1000}
                        </span>
                      )}
                      <span className="text-[0.625rem] font-bold text-slate-300">
                        {POKEMON_SKINS.find((s) => s.id === slot.skinId)?.name}
                      </span>
                      <PingBars ms={playerPings[slot.playerId] ?? slot.pingMs} compact />
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`px-2 py-1 rounded-lg text-[0.625rem] sm:text-[0.6875rem] font-black text-center ${
                      slot.ready
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-700 text-slate-200'
                    }`}
                  >
                    {slot.ready ? 'LISTO' : 'ESPERANDO'}
                  </span>
                  {isHost && !lobby.isMatchedRoom && lobby.phase === 'lobby' && slot.playerId !== playerId && (
                    <button
                      type="button"
                      onClick={() => setPendingKick({ playerId: slot.playerId, name: slot.name })}
                      title={`Expulsar a ${slot.name}`}
                      aria-label={`Expulsar a ${slot.name}`}
                      className="p-1.5 rounded-lg bg-rose-900/70 hover:bg-rose-600 text-rose-200 hover:text-white border border-rose-500/60 cursor-pointer"
                    >
                      <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div
                key={`empty_${teamIdx}_${idx}`}
                className="flex items-center justify-between gap-2 p-3 rounded-xl border border-dashed border-slate-700/80 bg-slate-950/40 text-xs font-bold text-slate-300"
              >
                <span className="inline-flex items-center gap-2">
                  {lobby.settings.fillWithBots ? (
                    <>
                      <Bot className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                      <span className="text-sky-300">Bot CPU (auto)</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                      <span>Hueco libre...</span>
                    </>
                  )}
                </span>
              </div>
            ),
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="relative w-full h-full bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 overflow-y-auto overscroll-contain custom-scroll safe-screen">
      {/* Full-Screen 3-2-1 Countdown Overlay with Map Preview! */}
      {lobby.phase === 'countdown' && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed inset-0 z-40 bg-slate-950/92 backdrop-blur-xs flex items-center justify-center safe-screen overflow-y-auto"
        >
          <div className="animate-pop-in max-w-lg w-full bg-slate-900 rounded-3xl comic-border p-6 text-center space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-widest">
              ¡TODOS A SUS PUESTOS! · {lobby.settings.mode.toUpperCase()}
              {lobby.isRankedMatch ? ' · RANKED' : ''}
            </span>

            <div className="flex justify-center">
              <MapPreviewCanvas
                biome={lobby.settings.biome}
                topography={lobby.settings.topography}
                seed={mapSeed}
                width={380}
                height={170}
                className="w-full max-w-[23.75rem] h-auto"
              />
            </div>

            <div className="text-7xl sm:text-8xl font-black text-amber-300 comic-outline leading-none tabular-nums">
              {Math.max(1, lobby.countdownSeconds)}
            </div>
            <p className="text-sm font-extrabold text-slate-200">
              {BIOMES.find((b) => b.id === lobby.settings.biome)?.name} ·{' '}
              {TOPOGRAPHIES.find((t) => t.id === lobby.settings.topography)?.name}
            </p>
          </div>
        </div>
      )}

      <div className="max-w-6xl mx-auto space-y-4">
        {/* Header Bar with Large Monospace Room Code, Share Link & QR */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 p-4 rounded-2xl comic-border">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void leaveOnlineSession()}
              aria-label="Salir de la sala"
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 cursor-pointer"
              title="Salir de la sala"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black text-xs uppercase">
                  {lobby.settings.mode === '1v1' ? '1 VS 1' : '4 VS 4'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-black ${
                    lobby.isRankedMatch
                      ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/50'
                      : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  {lobby.isRankedMatch
                    ? '🏆 RANKED (ELO)'
                    : 'Casual (Sin ELO)'}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 text-xs font-bold">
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
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-white mt-0.5">
                Sala de Combate Online
              </h1>
            </div>
          </div>

          {/* Large Monospace Code + Link + Share + QR */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copyText('code', lobby.roomCode, 'Código de sala')}
              aria-label={`Copiar código de sala ${lobby.roomCode}`}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black comic-border-sm cursor-pointer"
            >
              <KeyRound className="w-4 h-4 text-amber-300" aria-hidden="true" />
              <span className="font-mono text-lg tracking-widest">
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
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 font-black text-xs border border-slate-600 cursor-pointer"
            >
              {canNativeShare ? (
                <Share2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Link2 className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{copiedKey === 'link' ? '¡Copiado!' : 'Invitar enlace'}</span>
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
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl font-black text-xs border cursor-pointer ${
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
                <span>{lobby.roomLocked ? 'Bloqueada' : 'Bloquear'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowQr((v) => !v)}
              aria-expanded={showQr}
              aria-label="Mostrar código QR para unirse desde el móvil"
              className={`p-2.5 rounded-xl border cursor-pointer ${
                showQr
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-600'
              }`}
              title="QR para móvil"
            >
              <QrCode className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Toggleable Mobile QR Code Drawer */}
        {showQr && (
          <div className="animate-fade-in-up bg-slate-900/95 p-4 rounded-2xl comic-border flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <QrCodeSvg value={inviteUrl} size={128} label={`QR para sala ${lobby.roomCode}`} />
              <div className="space-y-1">
                <p className="text-sm font-black text-amber-300">
                  Escanea con tu móvil para unirte al instante
                </p>
                <p className="text-xs font-mono text-slate-300 break-all max-w-md">{inviteUrl}</p>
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
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Teams Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {renderTeamColumn('Equipo Rojo', 0, 'bg-rose-500', 'text-rose-400', team0)}
          {renderTeamColumn('Equipo Azul', 1, 'bg-sky-500', 'text-sky-400', team1)}
        </div>

        <InviteFriendsStrip />

        {/* Bottom Controls: Skin Picker + Host Settings & Map Preview + Chat */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Your Skin Picker */}
          <div className="bg-slate-900/90 rounded-2xl comic-border p-4 space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
              Tu Poké-Worm
            </h3>
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={18}
                value={nameInput}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={handleProfileNameCommit}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') handleProfileNameCommit();
                }}
                placeholder="Tu apodo"
                aria-label="Tu apodo en la sala"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-sm font-bold text-white"
              />
            </div>
            <div className="grid grid-cols-5 gap-1.5 max-h-48 overflow-y-auto custom-scroll pr-1">
              {POKEMON_SKINS.map((sk) => {
                const selected = playerSkinId === sk.id;
                const tMeta = TYPE_META[sk.type];
                return (
                  <button
                    key={sk.id}
                    type="button"
                    onClick={() => handleSkinPick(sk.id)}
                    title={`${sk.name} (${tMeta.label})`}
                    aria-label={`Elegir ${sk.name} (${tMeta.label})`}
                    aria-pressed={selected}
                    className={`p-1 rounded-xl border flex flex-col items-center cursor-pointer transition-transform ${
                      selected
                        ? 'bg-amber-400/20 border-amber-400 scale-105'
                        : 'bg-slate-800/70 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    <WormPreviewCanvas skinId={sk.id} size={38} animate={selected} />
                    <span className="text-[0.5625rem] font-black text-slate-200 truncate w-full text-center">
                      {sk.name.replace('worm', '')}
                    </span>
                  </button>
                );
              })}
            </div>
            <label className="flex items-center justify-between gap-2 pt-1 text-xs font-bold text-slate-300">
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
                className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-bold text-amber-200 cursor-pointer"
              >
                {HELD_ITEMS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Match Settings + Seed Map Thumbnail */}
          <div className="bg-slate-900/90 rounded-2xl comic-border p-4 space-y-3">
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
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[0.625rem] font-black text-amber-300 border border-slate-700 cursor-pointer disabled:opacity-40"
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
                  disabled={!isHost || lobby.phase !== 'lobby'}
                  value={lobby.settings.mode}
                  onChange={(e) =>
                    updateSettings({ mode: e.target.value as OnlineGameMode })
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-800 border border-slate-700 font-bold text-white disabled:opacity-50"
                >
                  <option value="1v1">1 vs 1 (3 gusanos c/u)</option>
                  <option value="4v4">4 vs 4 (8 jugadores)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-bold text-slate-300 block">Esquema</span>
                <select
                  disabled={!isHost || lobby.phase !== 'lobby'}
                  value={lobby.settings.scheme}
                  onChange={(e) =>
                    updateSettings({
                      scheme: e.target.value as typeof lobby.settings.scheme,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-800 border border-slate-700 font-bold text-white disabled:opacity-50"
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
                  disabled={!isHost || lobby.phase !== 'lobby'}
                  value={lobby.settings.biome}
                  onChange={(e) =>
                    updateSettings({
                      biome: e.target.value as typeof lobby.settings.biome,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-800 border border-slate-700 font-bold text-white disabled:opacity-50"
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
                  disabled={!isHost || lobby.phase !== 'lobby'}
                  value={lobby.settings.topography}
                  onChange={(e) =>
                    updateSettings({
                      topography: e.target.value as typeof lobby.settings.topography,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-800 border border-slate-700 font-bold text-white disabled:opacity-50"
                >
                  {TOPOGRAPHIES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-800/70 border border-slate-700 cursor-pointer">
              <span className="text-xs font-bold text-slate-200 inline-flex items-center gap-1.5">
                <Bot className="w-4 h-4 text-sky-400" aria-hidden="true" /> Rellenar huecos con Bots
              </span>
              <input
                type="checkbox"
                disabled={!isHost || lobby.phase !== 'lobby'}
                checked={lobby.settings.fillWithBots}
                onChange={(e) =>
                  updateSettings({ fillWithBots: e.target.checked })
                }
                className="w-4 h-4 accent-emerald-400"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center justify-between p-2 rounded-xl bg-slate-800/70 border border-slate-700 cursor-pointer text-[0.6875rem] font-bold text-amber-200">
                <span>⏱️ Reloj Ajedrez</span>
                <input
                  type="checkbox"
                  disabled={!isHost || lobby.phase !== 'lobby'}
                  checked={Boolean(lobby.settings.chessClockEnabled)}
                  onChange={(e) =>
                    updateSettings({ chessClockEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-amber-400"
                />
              </label>
              <label className="flex items-center justify-between p-2 rounded-xl bg-slate-800/70 border border-slate-700 cursor-pointer text-[0.6875rem] font-bold text-fuchsia-200">
                <span>🌟 Legendario</span>
                <input
                  type="checkbox"
                  disabled={!isHost || lobby.phase !== 'lobby'}
                  checked={lobby.settings.legendaryEventEnabled !== false}
                  onChange={(e) =>
                    updateSettings({ legendaryEventEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-fuchsia-400"
                />
              </label>
            </div>

            <p className="text-[0.6875rem] font-bold text-slate-300 text-center">
              Listos: <strong className="text-emerald-300">{allReadyCount}/{connectedHumans}</strong>{' '}
              — arranca automáticamente cuando todos estén listos.
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={lobby.phase !== 'lobby'}
                onClick={toggleReady}
                className={`flex-1 py-2.5 px-3 rounded-xl font-black text-sm comic-border-sm cursor-pointer disabled:opacity-50 ${
                  me?.ready
                    ? 'bg-slate-700 hover:bg-slate-600 text-white'
                    : 'bg-sky-400 hover:bg-sky-300 text-slate-950'
                }`}
              >
                {me?.ready ? 'Cancelar Listo' : '¡Estoy Listo!'}
              </button>
              {isHost && (
                <button
                  type="button"
                  disabled={lobby.phase !== 'lobby'}
                  onClick={startMatch}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm comic-border-sm cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-4 h-4 fill-slate-950" aria-hidden="true" /> Iniciar Ya
                </button>
              )}
            </div>
          </div>

          {/* Lobby Chat */}
          <div className="bg-slate-900/90 rounded-2xl comic-border p-4 flex flex-col h-64 lg:h-auto">
            <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 mb-2">
              Chat de Sala
            </h3>
            <div className="flex-1 overflow-y-auto custom-scroll space-y-1.5 pr-1 text-xs min-h-[7.5rem]">
              {chatMessages.map((m) => (
                <div key={m.id} className="leading-snug">
                  {m.system ? (
                    <span className="text-slate-300 italic">{m.text}</span>
                  ) : (
                    <>
                      <span
                        className={`font-black ${
                          m.teamIndex === 0
                            ? 'text-rose-400'
                            : m.teamIndex === 1
                              ? 'text-sky-400'
                              : 'text-amber-300'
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
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                }}
                placeholder="Escribe a la sala..."
                aria-label="Escribir mensaje en el chat de la sala"
                className="flex-1 px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white"
              />
              <button
                type="submit"
                aria-label="Enviar mensaje"
                className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>

        {!lobby.isMatchedRoom && (
          <div className="mt-4">
            <TournamentBracketPanel
              tournament={lobby.tournament}
              isHost={isHost}
              connectedPlayersCount={lobby.players.filter((p) => p.connected).length}
              onStartTournament={startTournament}
              onCancelTournament={cancelTournament}
            />
          </div>
        )}

        {(lobby.spectatorsCount ?? 0) > 0 && (
          <div className="mt-3 text-xs font-bold text-sky-300 bg-sky-950/50 border border-sky-400/35 rounded-xl px-3 py-1.5 inline-flex items-center gap-1.5">
            👁️ {lobby.spectatorsCount} espectador{lobby.spectatorsCount === 1 ? '' : 'es'} viendo esta sala
          </div>
        )}
      </div>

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

// ==================== VIEW 2: PARTY / MATCHMAKING QUEUE ====================

/** Isolated countdown display so PartyQueueView never re-renders 4x/sec during ready-check! */
const ReadyCheckCountdown = memo(function ReadyCheckCountdown({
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

const PartyQueueView = memo(function PartyQueueView() {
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

// ==================== VIEW 3: ONLINE HUB HOME ====================

const OnlineHubHomeView = memo(function OnlineHubHomeView() {
  const setScreen = useGameStore((s) => s.setScreen);
  const serverUrl = useOnlineStore((s) => s.serverUrl);
  const playerName = useOnlineStore((s) => s.playerName);
  const playerSkinId = useOnlineStore((s) => s.playerSkinId);
  const account = useOnlineStore((s) => s.account);
  const friendsOverview = useOnlineStore((s) => s.friendsOverview);
  const activeMatchReconnect = useOnlineStore((s) => s.activeMatchReconnect);
  const queueType = useOnlineStore((s) => s.queueType);
  const busy = useOnlineStore((s) => s.busy);
  const serverOnline = useOnlineStore((s) => s.serverOnline);
  const health = useOnlineStore((s) => s.health);
  const publicRooms = useOnlineStore((s) => s.publicRooms);

  const setQueueType = useOnlineStore((s) => s.setQueueType);
  const setServerUrl = useOnlineStore((s) => s.setServerUrl);
  const updateProfile = useOnlineStore((s) => s.updateProfile);
  const refreshServerStatus = useOnlineStore((s) => s.refreshServerStatus);
  const reconnectToActiveMatch = useOnlineStore((s) => s.reconnectToActiveMatch);
  const acceptInvite = useOnlineStore((s) => s.acceptInvite);
  const dismissInvite = useOnlineStore((s) => s.dismissInvite);
  const quickMatch = useOnlineStore((s) => s.quickMatch);
  const createParty = useOnlineStore((s) => s.createParty);
  const joinPartyByCode = useOnlineStore((s) => s.joinPartyByCode);
  const createRoom = useOnlineStore((s) => s.createRoom);
  const joinRoomByCode = useOnlineStore((s) => s.joinRoomByCode);
  const joinRoomById = useOnlineStore((s) => s.joinRoomById);
  const spectateRoomById = useOnlineStore((s) => s.spectateRoomById);
  const leaveOnlineSession = useOnlineStore((s) => s.leaveOnlineSession);

  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const nameInput = nameDraft ?? playerName;
  const [activeTab, setActiveTab] = useState<'play' | 'friends' | 'ranking' | 'account'>('play');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [partyCodeInput, setPartyCodeInput] = useState('');
  const [serverInput, setServerInput] = useState(serverUrl);
  const [showServerConfig, setShowServerConfig] = useState(false);

  const handleProfileNameCommit = () => {
    const trimmed = nameInput.trim();
    if (trimmed && trimmed !== playerName) {
      void updateProfile(trimmed, playerSkinId);
    }
    setNameDraft(null);
  };

  const handleSkinPick = (skinId: PokemonSkinId) => {
    soundEngine.playUi('pick_worm');
    soundEngine.playCry(skinId);
    void updateProfile(nameInput.trim() || playerName, skinId);
  };

  const handleBackToMenu = async () => {
    await leaveOnlineSession();
    setScreen('menu');
  };

  const friendsBadgeCount =
    friendsOverview.incomingRequests.length + friendsOverview.invites.length;
  const accountTier = account ? getRankTierForElo(account.stats4v4.elo) : null;

  return (
    <div className="w-full h-full bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 overflow-y-auto overscroll-contain custom-scroll safe-screen">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void handleBackToMenu()}
              aria-label="Volver al menú principal"
              className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white comic-border-sm cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-white comic-outline">
                MULTIJUGADOR <span className="text-amber-300">ONLINE</span>
              </h1>
              <p className="text-xs font-bold text-slate-300">
                1vs1 · 4vs4 · Ranked ELO & Casual · Amigos, QR y Reconexión
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => void refreshServerStatus()}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black border cursor-pointer ${
                serverOnline
                  ? 'bg-emerald-950/80 border-emerald-500/70 text-emerald-300'
                  : 'bg-rose-950/80 border-rose-500/70 text-rose-300'
              }`}
            >
              {serverOnline ? (
                <>
                  <Wifi className="w-4 h-4" aria-hidden="true" />
                  <span>
                    Online · {health?.onlinePlayers ?? 0} jugando ·{' '}
                    {(health?.queue1v1 ?? 0) + (health?.queue4v4 ?? 0)} en cola
                  </span>
                </>
              ) : (
                <>
                  <WifiOff className="w-4 h-4" aria-hidden="true" />
                  <span>Servidor desconectado</span>
                </>
              )}
              <RefreshCw className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setShowServerConfig((v) => !v)}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700 cursor-pointer"
            >
              URL Servidor
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'play'}
            onClick={() => setActiveTab('play')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm comic-border-sm cursor-pointer ${
              activeTab === 'play'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-900/90 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Swords className="w-4 h-4" aria-hidden="true" /> Jugar (1v1 / 4v4)
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'friends'}
            onClick={() => setActiveTab('friends')}
            className={`relative flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm comic-border-sm cursor-pointer ${
              activeTab === 'friends'
                ? 'bg-fuchsia-500 text-white'
                : 'bg-slate-900/90 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Users className="w-4 h-4" aria-hidden="true" /> Amigos
            {friendsBadgeCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[0.625rem] font-black">
                {friendsBadgeCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ranking'}
            onClick={() => setActiveTab('ranking')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm comic-border-sm cursor-pointer ${
              activeTab === 'ranking'
                ? 'bg-emerald-400 text-slate-950'
                : 'bg-slate-900/90 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Trophy className="w-4 h-4" aria-hidden="true" /> Ranking ELO
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'account'}
            onClick={() => setActiveTab('account')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm comic-border-sm cursor-pointer ${
              activeTab === 'account'
                ? 'bg-sky-400 text-slate-950'
                : 'bg-slate-900/90 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <UserCircle2 className="w-4 h-4" aria-hidden="true" />
            {account ? (
              <span className="truncate">
                {account.displayName} ({accountTier?.label})
              </span>
            ) : (
              'Cuenta / Login'
            )}
          </button>
        </div>

        {/* Active Match Reconnection Banner */}
        {activeMatchReconnect && (
          <div className="animate-fade-in-up p-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-slate-950 comic-border flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-slate-950/20 flex items-center justify-center shrink-0">
                <Bot className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <p className="font-black text-base leading-tight">
                  ¡Partida {activeMatchReconnect.mode.toUpperCase()} en curso detectada! (Sala{' '}
                  {activeMatchReconnect.roomCode})
                </p>
                <p className="text-xs font-extrabold opacity-90">
                  {activeMatchReconnect.aiCovering
                    ? 'La CPU está cubriendo tu Poké-Worm ahora mismo. Reconecta para retomar el control.'
                    : 'Tu asiento sigue reservado en el combate.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void reconnectToActiveMatch()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-amber-300 font-black text-sm comic-border-sm cursor-pointer disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              )}
              ¡Reconectar ahora!
            </button>
          </div>
        )}

        {/* Quick Invite Banner on Play Tab */}
        {activeTab === 'play' && friendsOverview.invites.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-fuchsia-950/90 border-2 border-fuchsia-400 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs sm:text-sm font-bold text-fuchsia-100">
              <strong className="text-amber-300">{friendsOverview.invites[0].fromName}</strong> te
              invita a{' '}
              {friendsOverview.invites[0].kind === 'party' ? 'su Grupo' : 'su Sala'}{' '}
              <strong>{friendsOverview.invites[0].mode.toUpperCase()}</strong> (
              {friendsOverview.invites[0].code})
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void acceptInvite(friendsOverview.invites[0])}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer"
              >
                Unirse
              </button>
              <button
                type="button"
                onClick={() => void dismissInvite(friendsOverview.invites[0].id)}
                aria-label="Descartar invitación"
                className="p-1.5 rounded-lg bg-slate-800 text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Explicit Online Error Banner (Offline / Server Down / Room Full) + Retry */}
        {!serverOnline && (
          <OnlineErrorBanner
            error={
              typeof navigator !== 'undefined' && navigator.onLine === false
                ? 'offline'
                : 'server unreachable'
            }
            language={useGameStore.getState().language}
            onRetry={() => void setServerUrl(serverInput)}
          />
        )}

        {/* Server URL Config or Offline Hint */}
        {(showServerConfig || !serverOnline) && (
          <div className="bg-slate-900/90 p-4 rounded-2xl border border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs">
            {!serverOnline && (
              <div className="text-amber-200 font-bold">
                Para jugar en local o LAN, arranca el servidor Colyseus con{' '}
                <code className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300">
                  npm run dev:online
                </code>{' '}
                (o{' '}
                <code className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300">
                  npm run server
                </code>
                ).
              </div>
            )}
            <div className="flex items-center gap-2 flex-1 min-w-[16.25rem] max-w-md">
              <input
                type="text"
                value={serverInput}
                onChange={(e) => setServerInput(e.target.value)}
                placeholder="http://localhost:2567"
                aria-label="URL del servidor online"
                className="flex-1 px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-600 text-white font-mono"
              />
              <button
                type="button"
                onClick={() => void setServerUrl(serverInput)}
                className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer"
              >
                Conectar
              </button>
            </div>
          </div>
        )}

        {activeTab === 'friends' && (
          <FriendsTabPanel onGoToAccount={() => setActiveTab('account')} />
        )}

        {activeTab === 'ranking' && <RankingTabPanel />}

        {activeTab === 'account' && <AccountTabPanel />}

        {activeTab === 'play' && (
          <>
            {/* Trainer Profile Bar */}
            <div className="bg-slate-900/90 p-4 rounded-2xl comic-border flex flex-col lg:flex-row items-center gap-4">
              <div className="flex items-center gap-3 w-full lg:w-auto">
                <div className="w-16 h-16 rounded-2xl bg-slate-800 border-2 border-amber-400/70 flex items-center justify-center shrink-0">
                  <WormPreviewCanvas skinId={playerSkinId} size={58} celebrating />
                </div>
                <div className="flex-1 lg:w-52">
                  <label className="text-[0.6875rem] font-black uppercase text-amber-300 block mb-1">
                    Tu Apodo de Entrenador
                  </label>
                  <input
                    type="text"
                    maxLength={18}
                    value={nameInput}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onBlur={handleProfileNameCommit}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      if (e.key === 'Enter') handleProfileNameCommit();
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-sm font-black text-white"
                  />
                </div>
              </div>

              <div className="flex-1 w-full">
                <span className="text-[0.6875rem] font-black uppercase text-slate-300 block mb-1.5">
                  Elige tu Poké-Worm titular
                </span>
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5 max-h-44 overflow-y-auto custom-scroll pr-1">
                  {POKEMON_SKINS.map((sk) => (
                    <button
                      key={sk.id}
                      type="button"
                      onClick={() => handleSkinPick(sk.id)}
                      title={`${sk.name} · ${sk.passiveName}`}
                      aria-label={`Elegir ${sk.name}`}
                      aria-pressed={playerSkinId === sk.id}
                      className={`p-1 rounded-xl border flex flex-col items-center cursor-pointer transition-all ${
                        playerSkinId === sk.id
                          ? 'bg-amber-400/20 border-amber-400 scale-105'
                          : 'bg-slate-800/70 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      <WormPreviewCanvas skinId={sk.id} size={34} animate={false} />
                      <span className="text-[0.5625rem] font-black text-slate-200 truncate w-full text-center">
                        {sk.name.replace('worm', '')}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 3 Main Online Mode Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Card 1: Quick Match (Ranked / Casual) */}
              <div className="bg-slate-900/90 p-5 rounded-2xl comic-border flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-black">
                      <Swords className="w-3.5 h-3.5" aria-hidden="true" /> EMPAREJAMIENTO
                    </div>
                    <div className="inline-flex rounded-xl bg-slate-800 p-0.5 border border-slate-700">
                      {(['ranked', 'casual'] as OnlineQueueType[]).map((qt) => (
                        <button
                          key={qt}
                          type="button"
                          onClick={() => setQueueType(qt)}
                          className={`px-2.5 py-1 rounded-lg text-[0.6875rem] font-black cursor-pointer ${
                            queueType === qt
                              ? qt === 'ranked'
                                ? 'bg-emerald-400 text-slate-950'
                                : 'bg-sky-400 text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {qt === 'ranked' ? '🏆 Ranked' : 'Casual'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <h2 className="text-xl font-black text-white">Cola con Randoms</h2>
                  <p className="text-xs font-semibold text-slate-300 leading-relaxed">
                    {queueType === 'ranked'
                      ? account
                        ? 'Emparejamiento por ELO oficial con confirmación de 10 s. Solo humanos puntúan.'
                        : '⚠️ La cola Ranked requiere cuenta registrada para sumar ELO. Inicia sesión o cambia a Casual.'
                      : 'Partidas relajadas sin riesgo de ELO. Puedes lanzar con bots cuando quieras.'}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={busy || (queueType === 'ranked' && !account)}
                    onClick={() => void quickMatch('1v1', queueType)}
                    className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-sm comic-border-sm cursor-pointer disabled:opacity-50"
                  >
                    <span className="inline-flex items-center gap-2">
                      {busy ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Swords className="w-4 h-4" aria-hidden="true" />
                      )}
                      Buscar 1 vs 1 ({queueType === 'ranked' ? 'Ranked' : 'Casual'})
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-slate-950/20 text-xs">
                      {health?.queue1v1 ?? 0} en cola
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={busy || (queueType === 'ranked' && !account)}
                    onClick={() => void quickMatch('4v4', queueType)}
                    className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 hover:from-sky-300 hover:to-indigo-400 text-slate-950 font-black text-sm comic-border-sm cursor-pointer disabled:opacity-50"
                  >
                    <span className="inline-flex items-center gap-2">
                      {busy ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Users className="w-4 h-4" aria-hidden="true" />
                      )}
                      Buscar 4 vs 4 ({queueType === 'ranked' ? 'Ranked' : 'Casual'})
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-slate-950/20 text-xs">
                      {health?.queue4v4 ?? 0} en cola
                    </span>
                  </button>
                </div>
              </div>

              {/* Card 2: Party of up to 4 friends */}
              <div className="bg-slate-900/90 p-5 rounded-2xl comic-border flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-fuchsia-500/20 text-fuchsia-300 text-xs font-black">
                    <Users className="w-3.5 h-3.5" aria-hidden="true" /> GRUPO DE COLEGAS (1–4)
                  </div>
                  <h2 className="text-xl font-black text-white">4 Colegas contra 4</h2>
                  <p className="text-xs font-semibold text-slate-300 leading-relaxed">
                    Monta un grupo de hasta <strong className="text-fuchsia-300">4 colegas</strong> con
                    enlace o QR y buscad partida juntos en el{' '}
                    <strong className="text-white">mismo equipo</strong>.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void createParty('4v4', queueType)}
                    className="w-full flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl bg-gradient-to-r from-fuchsia-500 to-purple-600 hover:from-fuchsia-400 hover:to-purple-500 text-white font-black text-sm comic-border-sm cursor-pointer disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <UserPlus className="w-4 h-4" aria-hidden="true" />
                    )}
                    Crear Grupo 4vs4
                  </button>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={8}
                      value={partyCodeInput}
                      onChange={(e) => setPartyCodeInput(e.target.value.toUpperCase())}
                      placeholder="Código grupo..."
                      aria-label="Código del grupo"
                      className="flex-1 px-3 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-mono font-black uppercase tracking-wider text-white"
                    />
                    <button
                      type="button"
                      disabled={busy || !partyCodeInput.trim()}
                      onClick={() => void joinPartyByCode(partyCodeInput.replace(/^PKW[·-]?/, ''))}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-fuchsia-600 text-white font-black text-xs border border-slate-600 cursor-pointer disabled:opacity-40"
                    >
                      Unirse
                    </button>
                  </div>
                </div>
              </div>

              {/* Card 3: Private & Custom Rooms */}
              <div className="bg-slate-900/90 p-5 rounded-2xl comic-border flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-400/20 text-amber-300 text-xs font-black">
                    <Shield className="w-3.5 h-3.5" aria-hidden="true" /> SALAS PERSONALIZADAS
                  </div>
                  <h2 className="text-xl font-black text-white">Salas Privadas (Casual)</h2>
                  <p className="text-xs font-semibold text-slate-300 leading-relaxed">
                    Crea una sala con código y QR para jugar{' '}
                    <strong className="text-amber-300">1vs1</strong> o{' '}
                    <strong className="text-amber-300">4v4</strong>, elegir mapa, semilla y bots (sin ELO).
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void createRoom('1v1', 'private')}
                      className="px-3 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs comic-border-sm cursor-pointer disabled:opacity-50"
                    >
                      + Privada 1vs1
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void createRoom('4v4', 'private')}
                      className="px-3 py-3 rounded-xl bg-orange-400 hover:bg-orange-300 text-slate-950 font-black text-xs comic-border-sm cursor-pointer disabled:opacity-50"
                    >
                      + Privada 4vs4
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={8}
                      value={roomCodeInput}
                      onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                      placeholder="Código sala..."
                      aria-label="Código de sala"
                      className="flex-1 px-3 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-mono font-black uppercase tracking-wider text-white"
                    />
                    <button
                      type="button"
                      disabled={busy || !roomCodeInput.trim()}
                      onClick={() => void joinRoomByCode(roomCodeInput.replace(/^PKW[·-]?/, ''))}
                      className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs cursor-pointer disabled:opacity-40"
                    >
                      Entrar
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Open Public Rooms Browser */}
            <div className="bg-slate-900/90 p-5 rounded-2xl comic-border space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-amber-300 flex items-center gap-2">
                    <Globe className="w-4 h-4" aria-hidden="true" /> Salas Públicas Abiertas
                  </h3>
                  <p className="text-xs text-slate-300 font-semibold">
                    Únete directamente a una sala abierta o crea una pública para que entre cualquiera.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void createRoom('1v1', 'public')}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-black text-emerald-300 border border-slate-700 cursor-pointer"
                  >
                    + Pública 1vs1
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void createRoom('4v4', 'public')}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-black text-sky-300 border border-slate-700 cursor-pointer"
                  >
                    + Pública 4vs4
                  </button>
                </div>
              </div>

              {publicRooms.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-950/60 border border-dashed border-slate-700 text-center text-xs font-bold text-slate-300">
                  No hay salas públicas abiertas ahora mismo. ¡Crea una o usa la Cola Rápida!
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {publicRooms.map((r) => (
                    <div
                      key={r.roomId}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-800/80 border border-slate-700"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-black text-[0.625rem]">
                            {r.mode.toUpperCase()}
                          </span>
                          <span className="font-black text-sm text-white truncate">
                            Sala de {r.hostName}
                          </span>
                        </div>
                        <p className="text-[0.6875rem] font-bold text-slate-300 mt-1">
                          Código <span className="font-mono">{formatRoomCode(r.roomCode)}</span> ·{' '}
                          {r.playersCount}/{r.maxPlayers} jugadores · {CURRENT_SEASON_NAME.split('·')[0].trim()}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {r.phase === 'lobby' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void joinRoomById(r.roomId)}
                            className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer"
                          >
                            Entrar
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void spectateRoomById(r.roomId)}
                          title="Entrar en modo espectador"
                          className="px-2.5 py-2 rounded-xl bg-sky-900/80 hover:bg-sky-700 border border-sky-400/40 text-sky-100 font-black text-xs cursor-pointer"
                        >
                          👁️ Ver
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
});

// ==================== ROOT ONLINE HUB SHELL ====================

export function OnlineHub() {
  const hasLobby = useOnlineStore((s) => Boolean(s.lobby));
  const hasParty = useOnlineStore((s) => Boolean(s.party));
  const refreshServerStatus = useOnlineStore((s) => s.refreshServerStatus);

  // Single combined /api/hub-summary poll every 10s (replaces 5-6 separate polls every 4.5s!)
  useEffect(() => {
    void refreshServerStatus();
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const st = useOnlineStore.getState();
      if (!st.lobby && !st.party) {
        void st.refreshServerStatus();
      } else if (st.account) {
        void st.refreshFriends();
      }
    }, 10000);
    return () => window.clearInterval(timer);
  }, [refreshServerStatus]);

  if (hasLobby) return <MatchLobbyView />;
  if (hasParty) return <PartyQueueView />;
  return <OnlineHubHomeView />;
}
