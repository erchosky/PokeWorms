import { FormEvent, memo, ReactNode, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Shuffle,
  Swords,
  Trophy,
  UserCircle2,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { CURRENT_SEASON_NAME, OnlineGameMode } from '../../../net/protocol';
import { OnlineErrorBanner } from '../OnlineErrorBanner';
import { useGameStore } from '../../../store/useGameStore';
import { useOnlineStore } from '../../../store/useOnlineStore';
import { AccountTabPanel, FriendsTabPanel, RankingTabPanel } from '../../OnlineSocialPanels';
import { formatRoomCode } from './hubFormat';
import { TrainerChip, TrainerProfileModal } from './TrainerProfileModal';
import { roomModeLabel } from '../../../net/teams';

// ==================== VIEW 3: ONLINE HUB HOME ====================
//
// Layout (PC first, landscape phone must fit the main actions without scrolling):
//   1. Header: back · title · server status · trainer chip (opens name/skin modal)
//   2. Tabs: Jugar · Amigos · Ranking · Cuenta
//   3. Play tab: one Mode (1v1/4v4) + Queue (Casual/Ranked) selector shared by everything, then
//      two cards: "Partida rápida" (one big button) and "Con amigos" (create room / create group /
//      a single "join with code" box that works for rooms and groups). Public rooms go last.

type HubTab = 'play' | 'friends' | 'ranking' | 'account';

function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode; activeClass: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex items-center gap-1.5" role="radiogroup" aria-label={label}>
      <span className="text-[0.6875rem] font-black uppercase text-slate-300">{label}</span>
      <div className="inline-flex rounded-xl bg-slate-900/90 p-1 border border-slate-700">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={value === opt.value}
            onClick={() => onChange(opt.value)}
            className={`min-h-9 px-3 rounded-lg text-xs sm:text-sm font-black cursor-pointer ${
              value === opt.value ? opt.activeClass : 'text-slate-300 hover:text-white'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export const OnlineHubHomeView = memo(function OnlineHubHomeView() {
  const setScreen = useGameStore((s) => s.setScreen);
  const language = useGameStore((s) => s.language);
  const serverUrl = useOnlineStore((s) => s.serverUrl);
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
  const refreshServerStatus = useOnlineStore((s) => s.refreshServerStatus);
  const reconnectToActiveMatch = useOnlineStore((s) => s.reconnectToActiveMatch);
  const acceptInvite = useOnlineStore((s) => s.acceptInvite);
  const dismissInvite = useOnlineStore((s) => s.dismissInvite);
  const quickMatch = useOnlineStore((s) => s.quickMatch);
  const createParty = useOnlineStore((s) => s.createParty);
  const createRoom = useOnlineStore((s) => s.createRoom);
  const joinByCode = useOnlineStore((s) => s.joinByCode);
  const joinRoomById = useOnlineStore((s) => s.joinRoomById);
  const spectateRoomById = useOnlineStore((s) => s.spectateRoomById);
  const leaveOnlineSession = useOnlineStore((s) => s.leaveOnlineSession);

  const [activeTab, setActiveTab] = useState<HubTab>('play');
  const [visitedTabs, setVisitedTabs] = useState<Record<HubTab, boolean>>({
    play: true,
    friends: false,
    ranking: false,
    account: false,
  });
  const selectTab = (next: HubTab) => {
    setActiveTab(next);
    setVisitedTabs((prev) => (prev[next] ? prev : { ...prev, [next]: true }));
  };
  const [mode, setMode] = useState<OnlineGameMode>('1v1');
  const [codeInput, setCodeInput] = useState('');
  const [serverInput, setServerInput] = useState(serverUrl);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const retryConnection = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await refreshServerStatus();
    } finally {
      setRetrying(false);
    }
  };

  // Guests cannot play Ranked: start them on Casual so the first screen offers a playable button.
  useEffect(() => {
    const st = useOnlineStore.getState();
    if (!st.account && st.queueType === 'ranked') st.setQueueType('casual');
  }, []);

  const handleBackToMenu = async () => {
    await leaveOnlineSession();
    setScreen('menu');
  };

  const handleJoinByCode = (e: FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim() || busy || !serverOnline) return;
    void joinByCode(codeInput);
  };

  const friendsBadgeCount =
    friendsOverview.incomingRequests.length + friendsOverview.invites.length;
  const rankedLocked = queueType === 'ranked' && !account;
  const queueCount = mode === '1v1' ? (health?.queue1v1 ?? 0) : (health?.queue4v4 ?? 0);
  const modeLabel = mode === '1v1' ? '1 vs 1' : '4 vs 4';
  const queueLabel = queueType === 'ranked' ? 'Ranked' : 'Casual';
  const invite = friendsOverview.invites[0];

  const tabs: { id: HubTab; label: string; icon: ReactNode; badge?: number }[] = [
    { id: 'play', label: 'Jugar', icon: <Swords className="w-4 h-4 shrink-0" aria-hidden="true" /> },
    {
      id: 'friends',
      label: 'Amigos',
      icon: <Users className="w-4 h-4 shrink-0" aria-hidden="true" />,
      badge: friendsBadgeCount,
    },
    { id: 'ranking', label: 'Ranking', icon: <Trophy className="w-4 h-4 shrink-0" aria-hidden="true" /> },
    {
      id: 'account',
      label: account ? account.displayName : 'Cuenta',
      icon: <UserCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
  ];

  return (
    <div data-section={activeTab} className="w-full h-full arcade-screen network-room overflow-y-auto overscroll-contain custom-scroll safe-screen safe-screen-tight-y">
      <div className="max-w-6xl mx-auto space-y-4 short:space-y-2">
        {/* 1. Header */}
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => void handleBackToMenu()}
            aria-label="Volver al menú principal"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl bg-slate-900 hover:bg-slate-800 text-white comic-border-sm cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <h1 className="text-xl sm:text-3xl short:text-xl font-black text-white comic-outline truncate">
            <span className="hidden sm:inline">MULTIJUGADOR </span>
            <span className="text-amber-300">ONLINE</span>
          </h1>

          <div className="ml-auto flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                setShowServerConfig((v) => !v);
                void refreshServerStatus();
              }}
              aria-expanded={showServerConfig}
              aria-label={
                serverOnline
                  ? `Servidor conectado: ${health?.onlinePlayers ?? 0} jugando. Ver ajustes del servidor`
                  : 'Servidor desconectado. Ver ajustes del servidor'
              }
              title="Estado y URL del servidor"
              className={`min-h-11 inline-flex items-center gap-1.5 px-3 rounded-xl text-xs font-black border cursor-pointer shrink-0 ${
                serverOnline
                  ? 'bg-emerald-950/80 border-emerald-500/70 text-emerald-300'
                  : 'bg-rose-950/80 border-rose-500/70 text-rose-300'
              }`}
            >
              {serverOnline ? (
                <>
                  <Wifi className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {health?.onlinePlayers ?? 0}
                    <span className="hidden md:inline"> jugando</span>
                  </span>
                </>
              ) : (
                <>
                  <WifiOff className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Sin conexión</span>
                </>
              )}
            </button>
            <TrainerChip onClick={() => setProfileOpen(true)} />
          </div>
        </div>

        {/* 2. Tabs */}
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2" role="tablist" aria-label="Secciones online">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => selectTab(tab.id)}
              className={`relative min-h-11 flex items-center justify-center gap-1.5 px-2 rounded-xl font-black text-xs sm:text-sm comic-border-sm cursor-pointer min-w-0 ${
                activeTab === tab.id
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-900/90 text-slate-200 hover:bg-slate-800'
              }`}
            >
              {tab.icon}
              <span className="truncate">{tab.label}</span>
              {Boolean(tab.badge) && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[0.625rem] font-black">
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Server status / URL (on demand, or automatically when offline) */}
        {!serverOnline && (
          <OnlineErrorBanner
            error={
              typeof navigator !== 'undefined' && navigator.onLine === false
                ? 'offline'
                : 'server unreachable'
            }
            language={language}
            retrying={retrying}
            onRetry={() => void retryConnection()}
          />
        )}
        {(showServerConfig || (!serverOnline && import.meta.env.DEV)) && (
          <div className="bg-slate-900/90 p-3 rounded-2xl border border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="font-bold text-slate-200">
              {serverOnline ? (
                <>
                  Conectado · {health?.onlinePlayers ?? 0} jugando ·{' '}
                  {(health?.queue1v1 ?? 0) + (health?.queue4v4 ?? 0)} en cola
                </>
              ) : import.meta.env.DEV ? (
                <span className="text-amber-200">
                  Para jugar en local o LAN, arranca el servidor con{' '}
                  <code className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300">
                    npm run dev:online
                  </code>
                  .
                </span>
              ) : (
                <span className="text-amber-200">Servidor sin respuesta. Puedes probar otra dirección.</span>
              )}
            </div>
            <form
              className="flex items-center gap-2 flex-1 min-w-[16rem] max-w-md"
              onSubmit={(e) => {
                e.preventDefault();
                void setServerUrl(serverInput);
              }}
            >
              <input
                type="text"
                value={serverInput}
                onChange={(e) => setServerInput(e.target.value)}
                placeholder={import.meta.env.DEV ? 'http://localhost:2567' : 'https://servidor.ejemplo.com'}
                aria-label="URL del servidor online"
                className="flex-1 min-w-0 min-h-11 px-3 rounded-xl bg-slate-800 border border-slate-600 text-white font-mono"
              />
              <button
                type="submit"
                className="min-h-11 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer"
              >
                Conectar
              </button>
            </form>
          </div>
        )}

        {/* Urgent banners: reconnect to a running match, pending invite */}
        {activeMatchReconnect && (
          <div className="animate-fade-in-up p-3 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-slate-950 comic-border flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-black text-sm leading-tight">
                Tienes una partida {roomModeLabel(activeMatchReconnect.mode)} en curso (sala{' '}
                {formatRoomCode(activeMatchReconnect.roomCode)})
              </p>
              <p className="text-xs font-extrabold opacity-90">
                {activeMatchReconnect.aiCovering
                  ? 'La CPU está cubriendo tu Poké-Worm. Reconecta para retomar el control.'
                  : 'Tu asiento sigue reservado.'}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void reconnectToActiveMatch()}
              className="min-h-11 inline-flex items-center gap-2 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 text-amber-300 font-black text-sm comic-border-sm cursor-pointer disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              )}
              Reconectar
            </button>
          </div>
        )}

        {invite && (
          <div className="p-2.5 rounded-2xl bg-fuchsia-950/90 border-2 border-fuchsia-400 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs sm:text-sm font-bold text-fuchsia-100 min-w-0">
              <strong className="text-amber-300">{invite.fromName}</strong> te invita a{' '}
              {invite.kind === 'party' ? 'su grupo' : 'su sala'}{' '}
              <strong>{roomModeLabel(invite.mode)}</strong>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void acceptInvite(invite)}
                className="min-h-11 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm cursor-pointer disabled:opacity-50"
              >
                Unirse
              </button>
              <button
                type="button"
                onClick={() => void dismissInvite(invite.id)}
                aria-label="Descartar invitación"
                className="min-h-11 min-w-11 flex items-center justify-center rounded-xl bg-slate-800 text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {visitedTabs.friends && (
          <div aria-hidden={activeTab !== 'friends'} className={activeTab === 'friends' ? '' : 'tab-panel-hidden'}>
            <FriendsTabPanel onGoToAccount={() => selectTab('account')} />
          </div>
        )}
        {visitedTabs.ranking && (
          <div aria-hidden={activeTab !== 'ranking'} className={activeTab === 'ranking' ? '' : 'tab-panel-hidden'}>
            <RankingTabPanel />
          </div>
        )}
        {visitedTabs.account && (
          <div aria-hidden={activeTab !== 'account'} className={activeTab === 'account' ? '' : 'tab-panel-hidden'}>
            <AccountTabPanel initialMode={rankedLocked ? 'login' : 'register'} />
          </div>
        )}

        {visitedTabs.play && (
          <div aria-hidden={activeTab !== 'play'} className={activeTab === 'play' ? 'space-y-4 short:space-y-2' : 'tab-panel-hidden'}>
            {/* 3a. Shared selector: what kind of match */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <SegmentedControl<OnlineGameMode>
                label="Modo"
                value={mode}
                onChange={setMode}
                options={[
                  { value: '1v1', label: '1 vs 1', activeClass: 'bg-amber-400 text-slate-950' },
                  { value: '4v4', label: '4 vs 4', activeClass: 'bg-amber-400 text-slate-950' },
                ]}
              />
              <SegmentedControl
                label="Cola"
                value={queueType}
                onChange={setQueueType}
                options={[
                  { value: 'casual', label: 'Casual', activeClass: 'bg-sky-400 text-slate-950' },
                  {
                    value: 'ranked',
                    label: (
                      <span className="inline-flex items-center gap-1">
                        {!account && <Lock className="w-3 h-3" aria-hidden="true" />}
                        Ranked
                      </span>
                    ),
                    activeClass: 'bg-emerald-400 text-slate-950',
                  },
                ]}
              />
            </div>

            {/* 3b. Main actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 short:gap-2">
              {/* Quick match */}
              <section
                aria-labelledby="online-quick-title"
                className="bg-slate-900/90 p-4 short:p-3 rounded-2xl comic-border flex flex-col gap-3 short:gap-2"
              >
                <div>
                  <h2
                    id="online-quick-title"
                    className="text-xs font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1.5"
                  >
                    <Swords className="w-4 h-4" aria-hidden="true" /> Partida rápida
                  </h2>
                  <p className="text-xs font-semibold text-slate-300 mt-0.5 short:hidden">
                    {rankedLocked
                      ? 'Ranked suma o resta ELO y necesita una cuenta. Inicia sesión o cambia a Casual.'
                      : queueType === 'ranked'
                        ? 'Rivales de tu nivel por ELO. Al encontrar partida tienes 10 s para aceptar.'
                        : 'Sin ELO. Si tarda, puedes lanzar la partida con bots.'}
                  </p>
                </div>
                {rankedLocked ? (
                  <button
                    type="button"
                    onClick={() => selectTab('account')}
                    className="flex-1 min-h-14 flex flex-col items-center justify-center gap-0.5 px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 border-2 border-emerald-400/70 text-emerald-200 font-black text-base cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Lock className="w-4 h-4" aria-hidden="true" /> Inicia sesión para Ranked
                    </span>
                    <span className="text-[0.6875rem] font-bold text-slate-300">
                      o cambia la cola a Casual
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy || !serverOnline}
                    onClick={() => void quickMatch(mode, queueType)}
                    className="queue-duel flex-1 min-h-14 flex flex-col items-center justify-center gap-0.5 px-4 rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 text-slate-950 comic-border-sm cursor-pointer disabled:opacity-50"
                  >
                    <span className="inline-flex items-center gap-2 text-lg sm:text-xl short:text-lg font-black">
                      {busy ? (
                        <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Swords className="w-5 h-5" aria-hidden="true" />
                      )}
                      Buscar partida
                    </span>
                    <span className="text-xs font-extrabold opacity-80">
                      {modeLabel} · {queueLabel} · {queueCount} en cola
                    </span>
                  </button>
                )}
              </section>

              {/* With friends */}
              <section
                aria-labelledby="online-friends-title"
                className="bg-slate-900/90 p-4 short:p-3 rounded-2xl comic-border flex flex-col gap-3 short:gap-2"
              >
                <div>
                  <h2
                    id="online-friends-title"
                    className="text-xs font-black uppercase tracking-wider text-fuchsia-300 flex items-center gap-1.5"
                  >
                    <Users className="w-4 h-4" aria-hidden="true" /> Con amigos
                  </h2>
                  <p className="text-xs font-semibold text-slate-300 mt-0.5 short:hidden">
                    Personalizada: hasta 10, cada uno solo o en equipos de hasta 5. Sala: 1v1 o
                    4v4 privada. Grupo: buscáis partida juntos en el mismo equipo.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy || !serverOnline}
                  onClick={() => void createRoom('custom', 'private')}
                  className="min-h-12 flex items-center justify-center gap-3 px-3 rounded-xl bg-gradient-to-r from-amber-200 to-orange-400 hover:from-amber-100 hover:to-orange-300 text-slate-950 comic-border-sm cursor-pointer disabled:opacity-50"
                >
                  <Shuffle className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span className="flex flex-col items-start leading-tight">
                    <span className="text-sm sm:text-base font-black">Personalizada con amigos</span>
                    <span className="text-[0.625rem] font-extrabold opacity-85">
                      Todos contra todos o equipos libres · por código
                    </span>
                  </span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy || !serverOnline}
                    onClick={() => void createRoom(mode, 'private')}
                    className="min-h-12 flex flex-col items-center justify-center px-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 comic-border-sm cursor-pointer disabled:opacity-50"
                  >
                    <span className="inline-flex items-center gap-1.5 text-sm font-black">
                      <Plus className="w-4 h-4" aria-hidden="true" /> Crear sala
                    </span>
                    <span className="text-[0.625rem] font-extrabold opacity-80">
                      Privada · {modeLabel}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || !serverOnline || rankedLocked}
                    onClick={() => void createParty('4v4', queueType)}
                    className="min-h-12 flex flex-col items-center justify-center px-2 rounded-xl bg-gradient-to-r from-fuchsia-500 to-purple-600 hover:from-fuchsia-400 hover:to-purple-500 text-white comic-border-sm cursor-pointer disabled:opacity-50"
                  >
                    <span className="inline-flex items-center gap-1.5 text-sm font-black">
                      <UserPlus className="w-4 h-4" aria-hidden="true" /> Crear grupo
                    </span>
                    <span className="text-[0.625rem] font-extrabold opacity-90">
                      Equipo 4 vs 4 · {queueLabel}
                    </span>
                  </button>
                </div>
                <form onSubmit={handleJoinByCode} className="flex gap-2">
                  <label className="relative flex-1 min-w-0">
                    <span className="sr-only">Código de sala o de grupo</span>
                    <KeyRound
                      className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      maxLength={200}
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      placeholder="Código o enlace"
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      className="w-full min-h-11 pl-9 pr-3 rounded-xl bg-slate-800 border border-slate-600 text-sm font-mono font-black uppercase tracking-wider text-white placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:font-bold"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={busy || !codeInput.trim() || !serverOnline}
                    className="min-h-11 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm cursor-pointer disabled:opacity-40"
                  >
                    Unirse
                  </button>
                </form>
              </section>
            </div>

            {/* 3c. Public rooms (secondary) */}
            <section
              aria-labelledby="online-public-title"
              className="bg-slate-900/90 p-4 short:p-3 rounded-2xl comic-border space-y-3 short:space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="online-public-title"
                  className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5"
                >
                  <Globe className="w-4 h-4" aria-hidden="true" /> Salas públicas ({publicRooms.length})
                </h2>
                <button
                  type="button"
                  disabled={busy || !serverOnline}
                  onClick={() => void createRoom(mode, 'public')}
                  className="min-h-11 inline-flex items-center gap-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-black text-emerald-300 border border-slate-700 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" /> Crear pública {modeLabel}
                </button>
              </div>

              {publicRooms.length === 0 ? (
                <p className="p-4 short:p-2.5 rounded-xl bg-slate-950/60 border border-dashed border-slate-700 text-center text-xs font-bold text-slate-300">
                  {serverOnline
                    ? 'No hay salas públicas abiertas. Crea una o usa «Buscar partida».'
                    : 'Las salas aparecerán cuando vuelvas a conectar.'}
                </p>
              ) : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {publicRooms.map((r) => (
                    <li
                      key={r.roomId}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-800/80 border border-slate-700"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-black text-[0.625rem] shrink-0">
                            {r.mode.toUpperCase()}
                          </span>
                          <span className="font-black text-sm text-white truncate">
                            Sala de {r.hostName}
                          </span>
                        </div>
                        <p className="text-[0.6875rem] font-bold text-slate-300 mt-0.5 truncate">
                          <span className="font-mono">{formatRoomCode(r.roomCode)}</span> ·{' '}
                          {r.playersCount}/{r.maxPlayers} jugadores ·{' '}
                          {CURRENT_SEASON_NAME.split('·')[0].trim()}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {r.phase === 'lobby' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void joinRoomById(r.roomId)}
                            className="min-h-11 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50"
                          >
                            Entrar
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void spectateRoomById(r.roomId)}
                          title="Entrar en modo espectador"
                          aria-label={`Ver como espectador la sala de ${r.hostName}`}
                          className="min-h-11 px-3 rounded-xl bg-sky-900/80 hover:bg-sky-700 border border-sky-400/40 text-sky-100 font-black text-xs cursor-pointer disabled:opacity-50"
                        >
                          👁️ Ver
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>

      <TrainerProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />
    </div>
  );
});
