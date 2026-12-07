import { memo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Flag,
  Home,
  Music,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { useOnlineStore } from '../store/useOnlineStore';
import { ModalDialog } from './ModalDialog';

interface PauseModalProps {
  open: boolean;
  onClose: () => void;
  inMatch?: boolean;
}

const CONTROLS_LIST = [
  { keys: 'A / D  o  ← / →', desc: 'Caminar (o balancear Látigo Cepa)' },
  { keys: 'W / S  o  ↑ / ↓', desc: 'Subir/bajar puntería (o mover mira de Trueno/Teletransporte)' },
  { keys: 'Espacio', desc: 'Mantener para cargar disparo / soltar liana / detonar Voltorb' },
  { keys: 'Enter  o  Q', desc: 'Salto hacia adelante' },
  { keys: 'Backspace  o  E', desc: 'Salto mortal hacia atrás (subir repisas)' },
  { keys: '1 – 5', desc: 'Temporizador de granadas (1 a 5 segundos)' },
  { keys: 'Tab  o  Clic Der.', desc: 'Abrir / cerrar Arsenal de 14 armas' },
  { keys: 'C  /  Rueda  /  Arrastrar', desc: 'Centrar cámara / Zoom / Explorar mapa' },
  { keys: 'Shift + Ratón', desc: 'Apuntar con el cursor (opcional)' },
  { keys: 'Esc', desc: 'Pausa y ajustes' },
];

const TOUCH_CONTROLS_LIST = [
  { keys: '← →  /  ↑ ↓', desc: 'Mantén pulsado para caminar / mover la puntería' },
  { keys: 'FUEGO', desc: 'Mantén para cargar potencia y suelta para disparar' },
  { keys: 'Salto  /  Mortal', desc: 'Salto hacia delante / salto mortal hacia atrás' },
  { keys: '1 dedo  /  2 dedos', desc: 'Arrastrar para explorar el mapa / pellizcar para zoom' },
  { keys: 'Toque en el mapa', desc: 'Fijar objetivo de Trueno o Teletransporte' },
  { keys: 'Botón Armas', desc: 'Abrir el arsenal y elegir mecha de granada' },
  { keys: 'Consejo', desc: 'En móvil se juega en horizontal. Añade el juego a la pantalla de inicio (o usa el botón de pantalla completa) para quitar las barras del navegador.' },
];

export const PauseModal = memo(function PauseModal({ open, onClose, inMatch = true }: PauseModalProps) {
  const sfxVolume = useGameStore((s) => s.sfxVolume);
  const musicVolume = useGameStore((s) => s.musicVolume);
  const musicEnabled = useGameStore((s) => s.musicEnabled);
  const particleQuality = useGameStore((s) => s.particleQuality);
  const showFps = useGameStore((s) => s.showFps);
  const setSfxVolume = useGameStore((s) => s.setSfxVolume);
  const setMusicVolume = useGameStore((s) => s.setMusicVolume);
  const setMusicEnabled = useGameStore((s) => s.setMusicEnabled);
  const setParticleQuality = useGameStore((s) => s.setParticleQuality);
  const setShowFps = useGameStore((s) => s.setShowFps);
  const setTypeChartOpen = useGameStore((s) => s.setTypeChartOpen);
  const restartSameSeed = useGameStore((s) => s.restartSameSeed);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const inOnlineMatch = useOnlineStore((s) => s.inOnlineMatch);
  const onlineLobby = useOnlineStore((s) => s.lobby);
  const voteSurrender = useOnlineStore((s) => s.voteSurrender);
  const leaveOnlineSession = useOnlineStore((s) => s.leaveOnlineSession);
  const isRankedOnline = Boolean(
    inOnlineMatch && onlineLobby?.isRankedMatch,
  );

  const [confirmAction, setConfirmAction] = useState<'restart' | 'menu' | null>(null);

  if (!open) return null;

  const handleClose = () => {
    setConfirmAction(null);
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      onClose={handleClose}
      title={inMatch ? (inOnlineMatch ? 'Ajustes (Partida Online)' : 'Partida en Pausa') : 'Ajustes y Controles'}
      subtitle={
        inMatch
          ? inOnlineMatch
            ? 'La partida online sigue corriendo en el servidor mientras ajustas tus opciones.'
            : 'El reloj, la física y la música están en pausa mientras respiras hondo.'
          : 'Configura el audio procedural, efectos visuales y repasa los controles.'
      }
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        {/* Audio & Quality */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-800/70 p-4 rounded-2xl border border-slate-700">
          <div>
            <label className="flex items-center justify-between text-xs font-bold text-slate-200 mb-1.5">
              <span className="inline-flex items-center gap-1.5">
                <Volume2 className="w-4 h-4 text-amber-400" /> Volumen SFX
              </span>
              <span>{Math.round(sfxVolume * 100)}%</span>
            </label>
            <input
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
              <span className="inline-flex items-center gap-1.5">
                <Music className="w-4 h-4 text-sky-400" /> Música Arcade
              </span>
              <button
                type="button"
                onClick={() => setMusicEnabled(!musicEnabled)}
                className={`px-2 py-0.5 rounded-md text-[0.6875rem] font-black cursor-pointer ${
                  musicEnabled
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-700 text-slate-300'
                }`}
              >
                {musicEnabled ? 'ACTIVA' : 'SILENCIADA'}
              </button>
            </div>
            <input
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

          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-700/70">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-200">
                <Sparkles className="w-4 h-4 text-purple-400" /> Calidad VFX & Resolución
              </span>
              <div className="flex gap-1.5">
                {(['high', 'low'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setParticleQuality(q)}
                    className={`px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer ${
                      particleQuality === q
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                    }`}
                  >
                    {q === 'high' ? 'Alta' : 'Ligera'}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowFps(!showFps)}
              className={`px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer ${
                showFps
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
              }`}
            >
              Contador FPS: {showFps ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* Controls Guide */}
        <div className="bg-slate-800/70 p-4 rounded-2xl border border-slate-700">
          <h2 className="text-xs font-black uppercase tracking-wider text-amber-300 mb-3">
            Guía de Controles
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {CONTROLS_LIST.map((row) => (
              <div
                key={row.keys}
                className="flex flex-col gap-0.5 bg-slate-900/70 px-3 py-2 rounded-xl border border-slate-700/70"
              >
                <span className="font-black text-sky-300">{row.keys}</span>
                <span className="text-slate-300">{row.desc}</span>
              </div>
            ))}
          </div>

          <h2 className="text-xs font-black uppercase tracking-wider text-amber-300 mt-4 mb-3">
            Controles Táctiles (móvil y tablet)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {TOUCH_CONTROLS_LIST.map((row) => (
              <div
                key={row.keys}
                className="flex flex-col gap-0.5 bg-slate-900/70 px-3 py-2 rounded-xl border border-slate-700/70"
              >
                <span className="font-black text-emerald-300">{row.keys}</span>
                <span className="text-slate-300">{row.desc}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Destructive Action Confirmation Banner */}
        {inMatch && confirmAction && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-rose-950/80 border-2 border-rose-500">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-rose-100">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
              {confirmAction === 'restart'
                ? '¿Seguro que quieres reiniciar la partida desde el turno 1?'
                : isRankedOnline
                  ? '⚠️ ¡ATENCIÓN! Abandonar una partida RANKED cuenta como derrota automática y penaliza tu ELO. ¿Seguro que quieres salir?'
                  : inOnlineMatch
                    ? '⚠️ Abandonar la partida online cuenta como derrota para ti y deja a la CPU en tu lugar. ¿Seguro que quieres salir?'
                    : '¿Seguro que quieres abandonar el combate y volver al menú?'}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-extrabold cursor-pointer"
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
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                Sí, confirmar
              </button>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          {inMatch && (
            <>
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  setTypeChartOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-extrabold text-sm text-white comic-border-sm cursor-pointer"
              >
                <BookOpen className="w-4 h-4" /> Tabla de Tipos
              </button>
              {inOnlineMatch && (
                <button
                  type="button"
                  onClick={() => {
                    voteSurrender();
                    handleClose();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 font-extrabold text-sm text-slate-950 comic-border-sm cursor-pointer"
                >
                  <Flag className="w-4 h-4" aria-hidden="true" /> Votar Rendición
                </button>
              )}
              {!inOnlineMatch && (
                <button
                  type="button"
                  onClick={() => setConfirmAction('restart')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 font-extrabold text-sm text-slate-950 comic-border-sm cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" /> Reiniciar (misma semilla)
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmAction('menu')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 font-extrabold text-sm text-white comic-border-sm cursor-pointer"
              >
                <Home className="w-4 h-4" /> Menú Principal
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 font-black text-sm text-slate-950 comic-border-sm cursor-pointer"
          >
            <Play className="w-4 h-4" /> {inMatch ? 'Reanudar' : 'Listo'}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
});
