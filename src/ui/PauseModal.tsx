import { lazy, Suspense, memo, useEffect, useState } from 'react';
import {
  BookOpen,
  Camera,
  Film,
  Eye,
  Flag,
  Gamepad2,
  Globe,
  Home,
  Keyboard,
  Monitor,
  Music,
  Palette,
  Play,
  RotateCcw,
  ScrollText,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { soundEngine } from '../audio/SoundEngine';
import {
  COSMETIC_UNLOCK_LEVELS,
  CosmeticPreferences,
  getEffectiveCosmetics,
  isCosmeticUnlocked,
  RANKED_TRAILS,
  TrainerProfile,
} from '../data/progression';
import { isHapticsEnabled, setHapticsEnabled } from './haptics';
import {
  canBindKey,
  formatKeyCode,
  KEY_ACTION_LABELS,
  KeyAction,
} from '../engine/InputManager';
import { tr } from '../i18n';
import { getRecentClientErrors } from '../net/errorReporter';
import { TextScaleOption, useGameStore } from '../store/useGameStore';
import { useOnlineStore } from '../store/useOnlineStore';
import './match/pause.css';
import { ConfirmDialog, ModalDialog } from './ModalDialog';
import { useMenuGamepadNav } from './useMenuGamepadNav';
import type { ShotReplayRecord } from '../engine/ShotReplay';
import { getTombstoneIconUrl } from '../renderer/AssetLoader';
import { getWeaponById } from '../data/weapons';
import { usesLocalSave } from '../engine/MatchPersistence';
import { GloomwormPortrait } from './GloomwormPortrait';

const ShotReplayModal = lazy(() => import('./ShotReplayModal').then((m) => ({ default: m.ShotReplayModal })));

export interface PauseModalProps {
  replay?: ShotReplayRecord | null;
  open: boolean;
  onClose: () => void;
  inMatch?: boolean;
}

const KEY_ACTIONS_ORDER: KeyAction[] = [
  'moveLeft',
  'moveRight',
  'aimUp',
  'aimDown',
  'fire',
  'jumpForward',
  'jumpBack',
  'arsenal',
  'centerCamera',
  'repeatShot',
  'photoMode',
];

export const PauseModal = memo(function PauseModal({ replay, open, onClose, inMatch = true }: PauseModalProps) {
  const sfxVolume = useGameStore((s) => s.sfxVolume);
  const musicVolume = useGameStore((s) => s.musicVolume);
  const musicEnabled = useGameStore((s) => s.musicEnabled);
  const narratorEnabled = useGameStore((s) => s.narratorEnabled);
  const particleQuality = useGameStore((s) => s.particleQuality);
  const showFps = useGameStore((s) => s.showFps);
  const screenShake = useGameStore((s) => s.screenShake);
  const colorblindMode = useGameStore((s) => s.colorblindMode);
  const cinematicCamera = useGameStore((s) => s.cinematicCamera);
  const setCinematicCamera = useGameStore((s) => s.setCinematicCamera);
  const textScale = useGameStore((s) => s.textScale);
  const uiScale = useGameStore((s) => s.uiScale);
  const chargeMode = useGameStore((s) => s.chargeMode);
  const overheadMode = useGameStore((s) => s.overheadMode);
  const touchScale = useGameStore((s) => s.touchScale);
  const touchOpacity = useGameStore((s) => s.touchOpacity);
  const touchOffsetY = useGameStore((s) => s.touchOffsetY);
  const adaptiveAi = useGameStore((s) => s.adaptiveAi);
  const quickTurnFlow = useGameStore((s) => s.quickTurnFlow);
  // Stored by haptics.ts under its own key (not part of PersistedSettings)
  const [haptics, setHaptics] = useState(isHapticsEnabled);
  const language = useGameStore((s) => s.language);
  const keyBindings = useGameStore((s) => s.keyBindings);
  const biome = useGameStore((s) => s.activeMatchConfig?.biome);
  const combatLog = useGameStore((s) => s.hud?.combatLog);
  const trainerProfile = useGameStore((s) => s.trainerProfile);

  const setSfxVolume = useGameStore((s) => s.setSfxVolume);
  const setMusicVolume = useGameStore((s) => s.setMusicVolume);
  const setMusicEnabled = useGameStore((s) => s.setMusicEnabled);
  const setNarratorEnabled = useGameStore((s) => s.setNarratorEnabled);
  const setParticleQuality = useGameStore((s) => s.setParticleQuality);
  const setShowFps = useGameStore((s) => s.setShowFps);
  const setScreenShake = useGameStore((s) => s.setScreenShake);
  const setColorblindMode = useGameStore((s) => s.setColorblindMode);
  const setTextScale = useGameStore((s) => s.setTextScale);
  const setUiScale = useGameStore((s) => s.setUiScale);
  const setChargeMode = useGameStore((s) => s.setChargeMode);
  const setOverheadMode = useGameStore((s) => s.setOverheadMode);
  const setTouchScale = useGameStore((s) => s.setTouchScale);
  const setTouchOpacity = useGameStore((s) => s.setTouchOpacity);
  const setTouchOffsetY = useGameStore((s) => s.setTouchOffsetY);
  const setAdaptiveAi = useGameStore((s) => s.setAdaptiveAi);
  const setQuickTurnFlow = useGameStore((s) => s.setQuickTurnFlow);
  const setLanguage = useGameStore((s) => s.setLanguage);
  const setKeyBinding = useGameStore((s) => s.setKeyBinding);
  const resetKeyBindings = useGameStore((s) => s.resetKeyBindings);
  const resetSettingsToDefaults = useGameStore((s) => s.resetSettingsToDefaults);
  const setCosmetics = useGameStore((s) => s.setCosmetics);
  const setTypeChartOpen = useGameStore((s) => s.setTypeChartOpen);
  const setPhotoMode = useGameStore((s) => s.setPhotoMode);
  const restartSameSeed = useGameStore((s) => s.restartSameSeed);
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  const inOnlineMatch = useOnlineStore((s) => s.inOnlineMatch);
  const onlineLobby = useOnlineStore((s) => s.lobby);
  const voteSurrender = useOnlineStore((s) => s.voteSurrender);
  const leaveOnlineSession = useOnlineStore((s) => s.leaveOnlineSession);
  const isRankedOnline = Boolean(inOnlineMatch && onlineLobby?.isRankedMatch);
  // Plain offline matches are saved: the menu then offers «Reanudar partida», so "abandon" was wrong
  const savedOffline = useGameStore((s) => Boolean(s.activeMatchConfig && usesLocalSave(s.activeMatchConfig, inOnlineMatch)));

  const [showReplay, setShowReplay] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'restart' | 'menu' | 'reset' | 'surrender' | null>(null);
  const [tab, setTab] = useState<
    'audio' | 'video' | 'controls' | 'accessibility' | 'cosmetics' | 'language' | 'combatLog'
  >('audio');
  const [reservedKey, setReservedKey] = useState(false);
  const [rebindingAction, setRebindingAction] = useState<KeyAction | null>(null);
  const cosmetics = getEffectiveCosmetics(trainerProfile);


  useMenuGamepadNav(open && !rebindingAction, onClose);

  useEffect(() => {
    if (!open || !rebindingAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setRebindingAction(null);
        return;
      }
      if (!canBindKey(rebindingAction, e.code)) {
        setReservedKey(true);
        return;
      }
      setKeyBinding(rebindingAction, e.code);
      setRebindingAction(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, rebindingAction, setKeyBinding]);

  if (!open) return null;

  const shooter = replay?.save.snapshot.worms.find((worm) => worm.id === replay.wormId);
  const team = replay?.save.snapshot.teams.find((t) => t.id === shooter?.teamId);
  const handleClose = () => {
    setConfirmAction(null);
    setRebindingAction(null);
    onClose();
  };

  const english = language === 'en';
  const actions = (
    <footer className="modal-actions pause-actions">
      {inMatch && (
        <>
          {!inOnlineMatch && replay && shooter && team && (
            <button type="button" onClick={() => setShowReplay(true)}>
              <Film /> {english ? 'Last shot' : 'Último disparo'}
            </button>
          )}
          {!inOnlineMatch && (
            <button type="button" onClick={() => setPhotoMode(true)}>
              <Camera /> {english ? 'Photo mode' : 'Modo Foto'}
            </button>
          )}
          <button type="button" onClick={() => {
            handleClose();
            setTypeChartOpen(true);
          }}>
            <BookOpen /> Pokédex
          </button>
          {inOnlineMatch ? (
            <button type="button" onClick={() => setConfirmAction('surrender')}>
              <Flag /> {english ? 'Surrender' : 'Rendición'}
            </button>
          ) : (
            <button type="button" onClick={() => setConfirmAction('restart')}>
              <RotateCcw /> {english ? 'Restart' : 'Reiniciar'}
            </button>
          )}
          <button type="button" className="leave-match" onClick={() => setConfirmAction('menu')}>
            <Home /> {english ? 'Menu' : 'Menú'}
          </button>
        </>
      )}
      <button type="button" className="arcade-primary" onClick={handleClose}>
        <Play /> {inMatch ? tr('settings.resume', language) : tr('settings.done', language)}
      </button>
    </footer>
  );

  const confirmations = {
    reset: english ? 'Reset all settings, key bindings and favorites?' : '¿Restablecer todos los ajustes, las teclas y los favoritos?',
    restart: english ? 'Restart this match from turn one?' : '¿Reiniciar esta partida desde el primer turno?',
    surrender: english ? 'Vote to surrender this match?' : '¿Votar por la rendición de tu equipo?',
    menu: isRankedOnline
      ? english ? 'Leaving a ranked match counts as a loss and costs rating. Leave?' : 'Abandonar cuenta como derrota y penaliza tu ELO. ¿Salir?'
      : inOnlineMatch
        ? english ? 'The CPU will take over your turn. Leave?' : 'La CPU jugará en tu lugar. ¿Salir de la partida?'
        : savedOffline
          ? english ? 'Back to the menu? You can resume this match from there.' : '¿Volver al menú? Podrás reanudar la partida desde allí.'
          : english ? 'Leave this match and return to the menu?' : '¿Abandonar el combate y volver al menú?',
  };
  const confirm = async () => {
    setConfirmAction(null);
    switch (confirmAction) {
      case 'reset':
        setRebindingAction(null);
        resetSettingsToDefaults();
        break;
      case 'surrender':
        voteSurrender();
        handleClose();
        break;
      case 'restart':
        restartSameSeed();
        break;
      case 'menu':
        if (inOnlineMatch) await leaveOnlineSession();
        returnToMenu();
        break;
      case null:
        break;
    }
  };

  const settings = (
    <ModalDialog
      open={open}
      onClose={handleClose}
      title={
        inMatch
          ? inOnlineMatch
            ? tr('settings.onlineTitle', language)
            : tr('settings.pauseTitle', language)
          : tr('settings.title', language)
      }
      subtitle={inMatch && inOnlineMatch
        ? english ? 'The online match is still running.' : 'La partida online sigue en marcha.'
        : undefined}
      panorama={inMatch ? biome : undefined}
      maxWidthClass="max-w-3xl"
      footer={actions}
    >
      <div className="space-y-4">
        {/* Section tabs: Audio | Video | Controls | Accessibility | Cosmetics | Language (+ Combat Log in match) */}
        <nav className="arcade-tabs pause-tabs" aria-label={tr('settings.title', language)}>
            {[
              { id: 'audio', label: tr('settings.tab.audio', language), icon: Volume2 },
              { id: 'video', label: tr('settings.tab.video', language), icon: Monitor },
              { id: 'controls', label: tr('settings.tab.controls', language), icon: Keyboard },
              { id: 'accessibility', label: tr('settings.tab.accessibility', language), icon: Eye },
              { id: 'cosmetics', label: tr('settings.tab.cosmetics', language), icon: Palette },
              { id: 'language', label: tr('settings.tab.language', language), icon: Globe },
              ...(inMatch
                ? [{ id: 'combatLog', label: `${tr('settings.tab.combatLog', language)} (${(combatLog?.length ?? 0)})`, icon: ScrollText }]
                : []),
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  aria-pressed={tab === item.id}
                  type="button"
                  data-own-sound
                  onClick={() => {
                    soundEngine.playUi('tab');
                    setRebindingAction(null);
                    setTab(item.id as typeof tab);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-black cursor-pointer transition-colors ${
                    tab === item.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
        </nav>

        {tab === 'audio' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-800/70 p-4 rounded-2xl border border-slate-700">
            <div>
              <label htmlFor="sfx-range" className="flex items-center justify-between text-xs font-bold text-slate-200 mb-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <Volume2 className="w-4 h-4 text-amber-400" aria-hidden="true" /> {tr('settings.sfxVolume', language)}
                </span>
                <span>{Math.round(sfxVolume * 100)}%</span>
              </label>
              <input
                id="sfx-range"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={sfxVolume}
                onChange={(e) => setSfxVolume(Number(e.target.value))}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-bold text-slate-200 mb-1.5">
                <label htmlFor="music-range" className="inline-flex items-center gap-1.5">
                  <Music className="w-4 h-4 text-sky-400" aria-hidden="true" /> {tr('settings.musicVolume', language)}
                </label>
                <button
                  type="button"
                  onClick={() => setMusicEnabled(!musicEnabled)}
                  className={`px-2 py-0.5 rounded-md text-[0.6875rem] font-black cursor-pointer ${
                    musicEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {musicEnabled ? tr('settings.musicOn', language) : tr('settings.musicOff', language)}
                </button>
              </div>
              <input
                id="music-range"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={musicVolume}
                onChange={(e) => setMusicVolume(Number(e.target.value))}
                disabled={!musicEnabled}
                className="w-full accent-sky-400 cursor-pointer disabled:opacity-40"
              />
            </div>

            <div className="sm:col-span-2 flex items-center justify-between gap-3 pt-2 border-t border-slate-700/70">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="shrink-0 rounded-xl border border-lime-700/70 overflow-hidden"
                  style={{ background: 'radial-gradient(circle at 50% 35%, rgba(190,18,60,0.35) 0%, rgba(10,12,9,0.95) 70%)' }}
                >
                  <GloomwormPortrait mood={narratorEnabled ? 'smug' : 'sleeping'} size={40} />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-black text-white">
                    {language === 'en' ? 'Game Master Gloomworm (Spanish voice)' : 'Maestro del Juego: Gloomworm'}
                  </p>
                  <p className="text-[0.6875rem] text-slate-400">
                    {language === 'en'
                      ? 'Gloomworm, the Game Master, comments on KOs, weather, sudden death and more (voice + on-screen line).'
                      : 'Gloomworm, el Maestro del Juego, comenta bajas, clima, muerte súbita y más (voz + frase en pantalla).'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-own-sound
                onClick={() => {
                  const next = !narratorEnabled;
                  setNarratorEnabled(next);
                  soundEngine.playUi(next ? 'toggle_on' : 'toggle_off');
                }}
                className={`px-3 py-1 rounded-xl text-xs font-black cursor-pointer shrink-0 ${
                  narratorEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                }`}
              >
                {narratorEnabled ? tr('settings.musicOn', language) : tr('settings.musicOff', language)}
              </button>
            </div>
          </div>
        )}

        {tab === 'video' && (
          <div className="space-y-3 bg-slate-800/70 p-4 rounded-2xl border border-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-200">
                <Sparkles className="w-4 h-4 text-purple-400" aria-hidden="true" /> {tr('settings.vfxQuality', language)}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(['ultra', 'high', 'medium', 'low'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    data-preset={q}
                    aria-pressed={particleQuality === q}
                    onClick={() => setParticleQuality(q)}
                    className={`px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer ${
                      particleQuality === q
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                    }`}
                  >
                    {q === 'ultra' ? 'ULTRA' : q === 'high'
                      ? tr('settings.vfxHigh', language)
                      : q === 'medium'
                        ? tr('settings.vfxMedium', language)
                        : tr('settings.vfxLow', language)}
                  </button>
                ))}
              </div>
              <p className="w-full text-[0.6875rem] text-slate-400 -mt-1">
                {particleQuality === 'ultra' ? tr('settings.vfxUltraDesc', language) : particleQuality === 'high'
                  ? tr('settings.vfxHighDesc', language)
                  : particleQuality === 'medium'
                    ? tr('settings.vfxMediumDesc', language)
                    : tr('settings.vfxLowDesc', language)}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-700/70">
              <span className="text-xs font-bold text-slate-200">{tr('settings.overheadMode', language)}</span>
              <div className="flex gap-1.5">
                {(['always', 'aiming'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setOverheadMode(m)}
                    className={`px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer ${
                      overheadMode === m ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {m === 'always' ? tr('settings.overheadAlways', language) : tr('settings.overheadAiming', language)}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-700/70">
              <button
                type="button"
                onClick={() => setShowFps(!showFps)}
                className={`px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer ${
                  showFps ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                }`}
              >
                FPS: {showFps ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => setAdaptiveAi(!adaptiveAi)}
                className={`px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer ${
                  adaptiveAi ? 'bg-sky-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                }`}
              >
                {tr('settings.adaptiveAi', language)}: {adaptiveAi ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => setQuickTurnFlow(!quickTurnFlow)}
                aria-pressed={quickTurnFlow}
                title={tr('settings.quickTurnFlowHint', language)}
                className={`px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer ${
                  quickTurnFlow ? 'bg-sky-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                }`}
              >
                ⏩ {tr('settings.quickTurnFlow', language)}: {quickTurnFlow ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setHapticsEnabled(!haptics);
                  setHaptics(!haptics);
                }}
                aria-pressed={haptics}
                className={`px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer ${
                  haptics ? 'bg-sky-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                }`}
              >
                📳 {language === 'en' ? 'Vibration (phone & gamepad)' : 'Vibración (móvil y mando)'}: {haptics ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        )}

        {tab === 'language' && (
          <div className="bg-slate-800/70 p-4 rounded-2xl border border-slate-700 flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-sm font-black text-white">
              <Globe className="w-4 h-4 text-emerald-400" aria-hidden="true" /> {tr('settings.language', language)}
            </span>
            <div className="flex gap-2">
              {(['es', 'en'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLanguage(lang)}
                  className={`px-4 py-2 rounded-xl text-xs font-black uppercase cursor-pointer ${
                    language === lang ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                  }`}
                >
                  {lang === 'es' ? '🇪🇸 Español' : '🇬🇧 English'}
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'cosmetics' && (
          <div className="space-y-3 bg-slate-800/70 p-4 rounded-2xl border border-slate-700">
            <p className="text-[0.6875rem] text-slate-400">
              Los estilos con candado se desbloquean al subir de nivel de Entrenador (ahora: Nivel {trainerProfile.level}).
              Las estelas de Ranked solo se ganan al alcanzar su liga.
            </p>
            <CosmeticRow
              label={tr('cosmetics.tombstone', language)}
              slot="tombstoneStyle"
              options={[
                { id: 'pokeball', label: 'Pokéball', icon: getTombstoneIconUrl('pokeball') },
                { id: 'crystal', label: 'Cristal', icon: getTombstoneIconUrl('crystal') },
                { id: 'crown', label: 'Corona', icon: getTombstoneIconUrl('crown') },
                { id: 'skull', label: 'Calavera', icon: getTombstoneIconUrl('skull') },
              ]}
              selected={cosmetics.tombstoneStyle}
              profile={trainerProfile}
              onPick={(id) => setCosmetics({ tombstoneStyle: id })}
            />
            <CosmeticRow
              label={tr('cosmetics.trail', language)}
              slot="shotTrailStyle"
              options={[
                { id: 'classic', label: 'Clásica' },
                { id: 'ember', label: '🔥 Ascuas' },
                { id: 'plasma', label: '⚡ Plasma' },
                { id: 'rainbow', label: '🌈 Arcoíris' },
                ...RANKED_TRAILS.map((t) => ({
                  id: t.id,
                  label: t.label,
                  lockHint: `Exclusiva de Ranked: llega a liga ${t.tierLabel}`,
                  lockBadge: `🔒 ${t.tierLabel}`,
                })),
              ]}
              selected={cosmetics.shotTrailStyle}
              profile={trainerProfile}
              onPick={(id) => setCosmetics({ shotTrailStyle: id })}
            />
            <CosmeticRow
              label={tr('cosmetics.banner', language)}
              slot="trainerBanner"
              options={[
                { id: 'kanto', label: '🌿 Kanto' },
                { id: 'volcano', label: '🌋 Volcán' },
                { id: 'glacier', label: '❄️ Glaciar' },
                { id: 'ghost', label: '👻 Torre' },
              ]}
              selected={cosmetics.trainerBanner}
              profile={trainerProfile}
              onPick={(id) => setCosmetics({ trainerBanner: id })}
            />
          </div>
        )}

        {tab === 'combatLog' && inMatch && (
          <div className="bg-slate-800/70 p-3.5 rounded-2xl border border-slate-700 max-h-64 overflow-y-auto custom-scroll space-y-1.5">
            {(combatLog?.length ?? 0) === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">
                {tr('settings.combatLogEmpty', language)}
              </p>
            ) : (
              combatLog?.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-700/70 text-xs"
                >
                  <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[0.65rem] font-black text-slate-300">
                      T{entry.turn}
                    </span>
                    <span className="font-black" style={{ color: entry.attackerColor }}>
                      {entry.attackerName}
                    </span>
                    <span className="text-slate-400">→</span>
                    <span className="font-black" style={{ color: entry.victimColor ?? '#F8FAFC' }}>
                      {entry.victimName}
                    </span>
                    <span className="text-slate-400 text-[0.7rem]">({entry.weaponName})</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {entry.effectiveness === 'super' && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[0.625rem] font-black">
                        ×2
                      </span>
                    )}
                    {entry.ko && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[0.625rem] font-black">
                        K.O.
                      </span>
                    )}
                    <span className="font-black text-rose-300 tabular-nums">-{entry.damage}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'accessibility' && (
          <div className="space-y-3 bg-slate-800/70 p-4 rounded-2xl border border-slate-700">
            <div>
              <label htmlFor="shake-range" className="flex items-center justify-between text-xs font-bold text-slate-200 mb-1.5">
                <span>{tr('settings.screenShake', language)}</span>
                <span>{screenShake === 0 ? 'Desactivada' : `${Math.round(screenShake * 100)}%`}</span>
              </label>
              <input
                id="shake-range"
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={screenShake}
                onChange={(e) => setScreenShake(Number(e.target.value))}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-700/70">
              <div>
                <p className="text-xs font-black text-white">Cámara cinematográfica</p>
                <p className="text-[0.6875rem] text-slate-400">
                  Primer plano del Poké-Worm al empezar cada turno y algo más cerca al apuntar. Apágala si te
                  mareas o prefieres un zoom fijo (la rueda o el pellizco siguen funcionando).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCinematicCamera(!cinematicCamera)}
                aria-pressed={cinematicCamera}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                  cinematicCamera ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                }`}
              >
                {cinematicCamera ? 'ACTIVO' : 'OFF'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-700/70">
              <div>
                <p className="text-xs font-black text-white">{tr('settings.colorblind', language)}</p>
                <p className="text-[0.6875rem] text-slate-400">
                  Añade formas geométricas (▲ ● ■ ◆) a cada equipo e iconos de tipo siempre visibles.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setColorblindMode(!colorblindMode)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                  colorblindMode ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                }`}
              >
                {colorblindMode ? 'ACTIVO' : 'OFF'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-700/70">
              <div>
                <p className="text-xs font-black text-white">{tr('settings.textSize', language)}</p>
                <p className="text-[0.6875rem] text-slate-400">
                  Escala el HUD y los bocadillos de diálogo de los personajes.
                </p>
              </div>
              <div className="flex gap-1.5">
                {(
                  [
                    { id: 'normal', label: 'Normal' },
                    { id: 'large', label: 'Grande' },
                    { id: 'xlarge', label: 'XL' },
                  ] as { id: TextScaleOption; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTextScale(opt.id)}
                    className={`px-3 py-1 rounded-xl text-xs font-black cursor-pointer ${
                      textScale === opt.id ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-700/70">
              <div className="flex-1 min-w-[12.5rem]">
                <label htmlFor="uiscale-range" className="flex items-center justify-between text-xs font-black text-white mb-1">
                  <span>{tr('settings.uiScale', language)}</span>
                  <span className="text-amber-300">{Math.round(uiScale * 100)}%</span>
                </label>
                <input
                  id="uiscale-range"
                  type="range"
                  min={0.85}
                  max={1.3}
                  step={0.05}
                  value={uiScale}
                  onChange={(e) => setUiScale(Number(e.target.value))}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-700/70">
              <div>
                <p className="text-xs font-black text-white">{tr('settings.chargeMode', language)}</p>
                <p className="text-[0.6875rem] text-slate-400">
                  {chargeMode === 'toggle'
                    ? tr('settings.chargeToggle', language)
                    : tr('settings.chargeHold', language)}
                </p>
              </div>
              <div className="flex gap-1.5">
                {(['hold', 'toggle'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setChargeMode(mode)}
                    className={`px-3 py-1 rounded-xl text-xs font-black cursor-pointer ${
                      chargeMode === mode ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {mode === 'hold' ? (language === 'en' ? 'Hold' : 'Mantener') : (language === 'en' ? 'Toggle' : 'Alternado')}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-700/70 text-[0.7rem]">
              <div>
                <label htmlFor="touch-scale" className="flex justify-between font-bold text-slate-300 mb-1">
                  <span>{tr('settings.touchSize', language)}</span>
                  <span>{Math.round(touchScale * 100)}%</span>
                </label>
                <input
                  id="touch-scale"
                  type="range"
                  min={0.8}
                  max={1.35}
                  step={0.05}
                  value={touchScale}
                  onChange={(e) => setTouchScale(Number(e.target.value))}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </div>
              <div>
                <label htmlFor="touch-opacity" className="flex justify-between font-bold text-slate-300 mb-1">
                  <span>{tr('settings.touchOpacity', language)}</span>
                  <span>{Math.round(touchOpacity * 100)}%</span>
                </label>
                <input
                  id="touch-opacity"
                  type="range"
                  min={0.45}
                  max={1}
                  step={0.05}
                  value={touchOpacity}
                  onChange={(e) => setTouchOpacity(Number(e.target.value))}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </div>
              <div>
                <label htmlFor="touch-offset" className="flex justify-between font-bold text-slate-300 mb-1">
                  <span>{tr('settings.touchOffset', language)}</span>
                  <span>+{touchOffsetY}px</span>
                </label>
                <input
                  id="touch-offset"
                  type="range"
                  min={0}
                  max={48}
                  step={4}
                  value={touchOffsetY}
                  onChange={(e) => setTouchOffsetY(Number(e.target.value))}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </div>
            </div>

            <details className="pt-2 border-t border-slate-700/70">
              <summary className="text-[0.6875rem] font-black text-slate-400 cursor-pointer hover:text-slate-200">
                Diagnóstico de errores recientes ({getRecentClientErrors().length})
              </summary>
              <div className="mt-2 max-h-28 overflow-y-auto bg-slate-950/90 rounded-xl p-2 border border-slate-800 space-y-1 font-mono text-[0.625rem] text-slate-300">
                {getRecentClientErrors().length === 0 ? (
                  <p className="text-slate-500">Sin errores registrados en esta sesión.</p>
                ) : (
                  getRecentClientErrors()
                    .slice(-8)
                    .reverse()
                    .map((rec, idx) => (
                      <div key={`${rec.ts}-${idx}`} className="border-b border-slate-800/70 pb-1">
                        <span className="text-amber-300">[{new Date(rec.ts).toLocaleTimeString()}]</span>{' '}
                        <span className="text-rose-300">{rec.context}</span>: {rec.message}
                      </div>
                    ))
                )}
              </div>
            </details>
          </div>
        )}

        {tab === 'controls' && (
          <div className="bg-slate-800/70 p-4 rounded-2xl border border-slate-700 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-black text-amber-300 uppercase">
                <Keyboard className="w-4 h-4" aria-hidden="true" /> Haz clic en una tecla para reasignarla
              </span>
              <button
                type="button"
                onClick={() => {
                  setRebindingAction(null);
                  resetKeyBindings();
                }}
                className="px-2.5 py-1 rounded-xl bg-slate-700 hover:bg-slate-600 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Restaurar defecto
              </button>
            </div>
            {rebindingAction && reservedKey && (
              <p role="status" className="text-xs font-bold text-amber-300">
                {language === 'en'
                  ? 'Reserved key. Press another key or Esc to cancel.'
                  : 'Tecla reservada. Pulsa otra o Esc para cancelar.'}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {KEY_ACTIONS_ORDER.map((action) => {
                const isListening = rebindingAction === action;
                return (
                  <div
                    key={action}
                    className="flex items-center justify-between gap-2 bg-slate-900/80 px-3 py-2 rounded-xl border border-slate-700/70"
                  >
                    <span className="font-bold text-slate-200">{KEY_ACTION_LABELS[action]}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setReservedKey(false);
                        setRebindingAction(isListening ? null : action);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-black min-w-[4.625rem] cursor-pointer ${
                        isListening
                          ? 'bg-amber-400 text-slate-950 animate-pulse'
                          : 'bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-600'
                      }`}
                    >
                      {isListening ? 'Pulsa tecla...' : formatKeyCode(keyBindings[action])}
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-2 text-[0.6875rem] text-slate-300 bg-slate-900/70 px-3 py-2 rounded-xl border border-slate-700/60">
              <Gamepad2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>
                Mando (Gamepad) soportado automáticamente: Stick Izq. mover/apuntar · A/RT disparar · B saltar · X mortal · Y arsenal · RB repetir tiro.
              </span>
            </div>
          </div>
        )}

        <button type="button" className="pause-reset" onClick={() => setConfirmAction('reset')}>
          <RotateCcw size={14} /> {tr('settings.resetDefaults', language)}
        </button>
      </div>
    </ModalDialog>
  );

  return (
    <>
      {settings}
      {confirmAction && (
        <ConfirmDialog
          open
          title={english ? 'Confirm action' : 'Confirmar acción'}
          message={confirmations[confirmAction]}
          cancelLabel={english ? 'Cancel' : 'Cancelar'}
          confirmLabel={english ? 'Confirm' : 'Sí, confirmar'}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => void confirm()}
        />
      )}
      {showReplay && inMatch && !inOnlineMatch && replay && shooter && team && (
        <Suspense fallback={<span role="status">Cargando…</span>}>
          <ShotReplayModal
            replay={replay}
            title={`Turno ${replay.turn} · ${shooter.name} · ${getWeaponById(team.selectedWeapon).name}`}
            onClose={() => setShowReplay(false)}
          />
        </Suspense>
      )}
    </>
  );
});

/** One cosmetic slot: options above the player's Trainer Level show a lock and the level needed. */
function CosmeticRow<K extends keyof CosmeticPreferences>({
  label,
  slot,
  options,
  selected,
  profile,
  onPick,
}: {
  label: string;
  slot: K;
  /** lockHint / lockBadge replace the default "Trainer Level" lock text (e.g. Ranked-only trails). */
  options: readonly { id: CosmeticPreferences[K]; label: string; icon?: string; lockHint?: string; lockBadge?: string }[];
  selected: CosmeticPreferences[K];
  profile: TrainerProfile;
  onPick: (id: CosmeticPreferences[K]) => void;
}) {
  const levels = COSMETIC_UNLOCK_LEVELS[slot] as Record<string, number>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 first:pt-0 border-t first:border-t-0 border-slate-700/70">
      <span className="text-xs font-black text-white">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const unlocked = isCosmeticUnlocked(profile, slot, opt.id);
          const isSel = selected === opt.id;
          return (
            <button
              key={String(opt.id)}
              type="button"
              disabled={!unlocked}
              onClick={() => onPick(opt.id)}
              title={unlocked ? undefined : opt.lockHint ?? `Se desbloquea en el Nivel ${levels[String(opt.id)]} de Entrenador`}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black ${
                isSel
                  ? 'bg-amber-400 text-slate-950 cursor-pointer'
                  : unlocked
                    ? 'bg-slate-700 text-slate-300 cursor-pointer hover:bg-slate-600'
                    : 'bg-slate-900 text-slate-500 border border-slate-700 cursor-not-allowed'
              }`}
            >
              {opt.icon && (
                <img
                  src={opt.icon}
                  alt=""
                  aria-hidden="true"
                  className={`w-5 h-5 object-contain shrink-0 ${unlocked ? '' : 'opacity-40 grayscale'}`}
                />
              )}
              {opt.label}
              {!unlocked && <span className="ml-1 text-amber-300/80">{opt.lockBadge ?? `🔒 Nv ${levels[String(opt.id)]}`}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
