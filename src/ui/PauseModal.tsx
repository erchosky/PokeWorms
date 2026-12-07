import { memo, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  Eye,
  Flag,
  Gamepad2,
  Globe,
  Home,
  Keyboard,
  Music,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  formatKeyCode,
  KEY_ACTION_LABELS,
  KeyAction,
} from '../engine/InputManager';
import { tr } from '../i18n';
import { getRecentClientErrors } from '../net/errorReporter';
import { TextScaleOption, useGameStore } from '../store/useGameStore';
import { useOnlineStore } from '../store/useOnlineStore';
import { ModalDialog } from './ModalDialog';

interface PauseModalProps {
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

export const PauseModal = memo(function PauseModal({ open, onClose, inMatch = true }: PauseModalProps) {
  const sfxVolume = useGameStore((s) => s.sfxVolume);
  const musicVolume = useGameStore((s) => s.musicVolume);
  const musicEnabled = useGameStore((s) => s.musicEnabled);
  const particleQuality = useGameStore((s) => s.particleQuality);
  const showFps = useGameStore((s) => s.showFps);
  const screenShake = useGameStore((s) => s.screenShake);
  const colorblindMode = useGameStore((s) => s.colorblindMode);
  const textScale = useGameStore((s) => s.textScale);
  const familyFilter = useGameStore((s) => s.familyFilter);
  const adaptiveAi = useGameStore((s) => s.adaptiveAi);
  const language = useGameStore((s) => s.language);
  const keyBindings = useGameStore((s) => s.keyBindings);

  const setSfxVolume = useGameStore((s) => s.setSfxVolume);
  const setMusicVolume = useGameStore((s) => s.setMusicVolume);
  const setMusicEnabled = useGameStore((s) => s.setMusicEnabled);
  const setParticleQuality = useGameStore((s) => s.setParticleQuality);
  const setShowFps = useGameStore((s) => s.setShowFps);
  const setScreenShake = useGameStore((s) => s.setScreenShake);
  const setColorblindMode = useGameStore((s) => s.setColorblindMode);
  const setTextScale = useGameStore((s) => s.setTextScale);
  const setFamilyFilter = useGameStore((s) => s.setFamilyFilter);
  const setAdaptiveAi = useGameStore((s) => s.setAdaptiveAi);
  const setLanguage = useGameStore((s) => s.setLanguage);
  const setKeyBinding = useGameStore((s) => s.setKeyBinding);
  const resetKeyBindings = useGameStore((s) => s.resetKeyBindings);
  const setTypeChartOpen = useGameStore((s) => s.setTypeChartOpen);
  const setPhotoMode = useGameStore((s) => s.setPhotoMode);
  const restartSameSeed = useGameStore((s) => s.restartSameSeed);
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  const inOnlineMatch = useOnlineStore((s) => s.inOnlineMatch);
  const onlineLobby = useOnlineStore((s) => s.lobby);
  const voteSurrender = useOnlineStore((s) => s.voteSurrender);
  const leaveOnlineSession = useOnlineStore((s) => s.leaveOnlineSession);
  const isRankedOnline = Boolean(inOnlineMatch && onlineLobby?.isRankedMatch);

  const [confirmAction, setConfirmAction] = useState<'restart' | 'menu' | null>(null);
  const [tab, setTab] = useState<'general' | 'accessibility' | 'keys'>('general');
  const [rebindingAction, setRebindingAction] = useState<KeyAction | null>(null);

  useEffect(() => {
    if (!rebindingAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setRebindingAction(null);
        return;
      }
      setKeyBinding(rebindingAction, e.code);
      setRebindingAction(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [rebindingAction, setKeyBinding]);

  if (!open) return null;

  const handleClose = () => {
    setConfirmAction(null);
    setRebindingAction(null);
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      onClose={handleClose}
      title={inMatch ? (inOnlineMatch ? 'Ajustes (Online)' : 'Partida en Pausa') : tr('settings.title', language)}
      subtitle={
        inMatch
          ? inOnlineMatch
            ? 'La partida online sigue corriendo en el servidor mientras ajustas tus opciones.'
            : 'Audio, accesibilidad, controles reasignables y Modo Foto.'
          : 'Configura audio, accesibilidad, filtro de lenguaje, mando y teclas.'
      }
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Section tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-700/80 pb-2.5">
          {[
            { id: 'general', label: 'Audio y Juego', icon: Volume2 },
            { id: 'accessibility', label: tr('settings.accessibility', language), icon: Eye },
            { id: 'keys', label: tr('settings.keybinds', language), icon: Keyboard },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition-colors ${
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
        </div>

        {tab === 'general' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-800/70 p-4 rounded-2xl border border-slate-700">
            <div>
              <label htmlFor="sfx-range" className="flex items-center justify-between text-xs font-bold text-slate-200 mb-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <Volume2 className="w-4 h-4 text-amber-400" aria-hidden="true" /> Volumen SFX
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
                  <Music className="w-4 h-4 text-sky-400" aria-hidden="true" /> Música BSO
                </label>
                <button
                  type="button"
                  onClick={() => setMusicEnabled(!musicEnabled)}
                  className={`px-2 py-0.5 rounded-md text-[0.6875rem] font-black cursor-pointer ${
                    musicEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {musicEnabled ? 'ACTIVA' : 'SILENCIADA'}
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

            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-700/70">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-200">
                  <Sparkles className="w-4 h-4 text-purple-400" aria-hidden="true" /> Calidad VFX
                </span>
                {(['high', 'low'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setParticleQuality(q)}
                    className={`px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer ${
                      particleQuality === q
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                    }`}
                  >
                    {q === 'high' ? 'Alta' : 'Ligera'}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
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
              </div>
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-700/70">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-200">
                <Globe className="w-4 h-4 text-emerald-400" aria-hidden="true" /> {tr('settings.language', language)}
              </span>
              <div className="flex gap-1.5">
                {(['es', 'en'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setLanguage(lang)}
                    className={`px-3 py-1 rounded-xl text-xs font-black uppercase cursor-pointer ${
                      language === lang ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {lang === 'es' ? 'Español' : 'English'}
                  </button>
                ))}
              </div>
            </div>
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
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-400 mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-xs font-black text-white">{tr('settings.familyFilter', language)}</p>
                  <p className="text-[0.6875rem] text-slate-400">
                    Desactivado = humor ácido sin filtro estilo South Park. Activado = suaviza tacos en bocadillos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFamilyFilter(!familyFilter)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                  familyFilter ? 'bg-sky-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                }`}
              >
                {familyFilter ? 'FAMILIAR' : 'SIN FILTRO'}
              </button>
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

        {tab === 'keys' && (
          <div className="bg-slate-800/70 p-4 rounded-2xl border border-slate-700 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-black text-amber-300 uppercase">
                <Keyboard className="w-4 h-4" aria-hidden="true" /> Haz clic en una tecla para reasignarla
              </span>
              <button
                type="button"
                onClick={resetKeyBindings}
                className="px-2.5 py-1 rounded-xl bg-slate-700 hover:bg-slate-600 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Restaurar defecto
              </button>
            </div>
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
                      onClick={() => setRebindingAction(isListening ? null : action)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-black min-w-[74px] cursor-pointer ${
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

        {/* Destructive Action Confirmation Banner */}
        {inMatch && confirmAction && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-rose-950/80 border-2 border-rose-500">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-rose-100">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
              {confirmAction === 'restart'
                ? '¿Seguro que quieres reiniciar la partida desde el turno 1?'
                : isRankedOnline
                  ? 'Abandonar una partida RANKED cuenta como derrota automática y penaliza tu ELO. ¿Salir?'
                  : inOnlineMatch
                    ? 'Abandonar la partida online deja a la CPU en tu lugar. ¿Seguro que quieres salir?'
                    : '¿Seguro que quieres abandonar el combate y volver al menú?'}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmAction(null)}
                className="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-extrabold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const act = confirmAction;
                  setConfirmAction(null);
                  if (act === 'restart') restartSameSeed();
                  else {
                    if (inOnlineMatch) await leaveOnlineSession();
                    returnToMenu();
                  }
                }}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                Sí, confirmar
              </button>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {inMatch && (
            <>
              {!inOnlineMatch && (
                <button
                  type="button"
                  onClick={() => setPhotoMode(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 font-extrabold text-xs sm:text-sm text-white comic-border-sm cursor-pointer"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" /> Modo Foto
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  setTypeChartOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-extrabold text-xs sm:text-sm text-white comic-border-sm cursor-pointer"
              >
                <BookOpen className="w-4 h-4" aria-hidden="true" /> Pokédex & Tipos
              </button>
              {inOnlineMatch && (
                <button
                  type="button"
                  onClick={() => {
                    voteSurrender();
                    handleClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 font-extrabold text-xs sm:text-sm text-slate-950 comic-border-sm cursor-pointer"
                >
                  <Flag className="w-4 h-4" aria-hidden="true" /> Rendición
                </button>
              )}
              {!inOnlineMatch && (
                <button
                  type="button"
                  onClick={() => setConfirmAction('restart')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 font-extrabold text-xs sm:text-sm text-slate-950 comic-border-sm cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" /> Reiniciar
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmAction('menu')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 font-extrabold text-xs sm:text-sm text-white comic-border-sm cursor-pointer"
              >
                <Home className="w-4 h-4" aria-hidden="true" /> Menú
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 font-black text-xs sm:text-sm text-slate-950 comic-border-sm cursor-pointer"
          >
            <Play className="w-4 h-4" aria-hidden="true" /> {inMatch ? 'Reanudar' : 'Listo'}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
});
