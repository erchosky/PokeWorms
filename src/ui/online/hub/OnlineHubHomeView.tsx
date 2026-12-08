import { memo, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Globe,
  Loader2,
  RefreshCw,
  RotateCcw,
  Shield,
  Swords,
  Trophy,
  UserCircle2,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { POKEMON_SKINS, PokemonSkinId } from '../../../data/pokemonSkins';
import { soundEngine } from '../../../audio/SoundEngine';
import { CURRENT_SEASON_NAME, getRankTierForElo, OnlineQueueType } from '../../../net/protocol';
import { OnlineErrorBanner } from '../OnlineErrorBanner';
import { useGameStore } from '../../../store/useGameStore';
import { useOnlineStore } from '../../../store/useOnlineStore';
import { AccountTabPanel, FriendsTabPanel, RankingTabPanel } from '../../OnlineSocialPanels';
import { WormPreviewCanvas } from '../../WormPreviewCanvas';
import { formatRoomCode } from './hubFormat';

// ==================== VIEW 3: ONLINE HUB HOME ====================

export const OnlineHubHomeView = memo(function OnlineHubHomeView() {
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
            <h1 className="text-2xl sm:text-3xl font-black text-white comic-outline">
              MULTIJUGADOR <span className="text-amber-300">ONLINE</span>
            </h1>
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
