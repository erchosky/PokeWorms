import { FormEvent, memo, useState } from 'react';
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
  Lock,
  Play,
  QrCode,
  Send,
  Share2,
  Unlock,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { BIOMES, TOPOGRAPHIES } from '../../../data/biomes';
import { HELD_ITEMS, HeldItemId } from '../../../data/heldItems';
import { HeldItemSpriteIcon } from '../../AssetIcons';
import { POKEMON_SKINS, PokemonSkinId } from '../../../data/pokemonSkins';
import { MATCH_SCHEMES } from '../../../data/schemes';
import { TYPE_META } from '../../../data/typeChart';
import { soundEngine } from '../../../audio/SoundEngine';
import { getLoadedOnlineClient } from '../../../net/onlineRuntime';
import { LobbyPlayerInfo, OnlineGameMode } from '../../../net/protocol';
import { ConfirmDialog } from '../../ModalDialog';
import { TournamentBracketPanel } from '../TournamentBracketPanel';
import { useOnlineStore } from '../../../store/useOnlineStore';
import { MapPreviewCanvas } from '../../MapPreviewCanvas';
import { PingBars } from '../../OnlineMatchOverlay';
import { InviteFriendsStrip } from '../../OnlineSocialPanels';
import { QrCodeSvg } from '../../QrCodeSvg';
import { WormPreviewCanvas } from '../../WormPreviewCanvas';
import { formatRoomCode, buildInviteUrl } from './hubFormat';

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
