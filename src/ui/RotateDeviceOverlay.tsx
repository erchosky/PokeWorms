import { Maximize2, PlusSquare, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { AddToHomeScreenGuide } from './AddToHomeScreenGuide';
import {
  enterFullscreenLandscape,
  isFullscreenSupported,
  isIosBrowser,
  isStandaloneDisplay,
} from './fullscreen';
import { FullscreenTip } from './FullscreenTip';
import { usePhonePortrait } from './orientation';

/**
 * Full-screen "rotate your device" gate for phones held in portrait.
 * Local matches are paused while it is visible (see MatchView frame loop).
 */
export function RotateDeviceOverlay() {
  const portrait = usePhonePortrait();
  const [canFullscreen] = useState(() => isFullscreenSupported());
  const ios = isIosBrowser() && !isStandaloneDisplay();
  const [guideOpen, setGuideOpen] = useState(false);

  if (!portrait) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="rotate-device-title"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-5 bg-slate-950 text-center safe-screen"
    >
      <div className="relative">
        <Smartphone
          className="w-20 h-20 text-amber-300 rotate-device-anim"
          strokeWidth={1.6}
          aria-hidden="true"
        />
      </div>
      <div className="space-y-2 max-w-xs">
        <h1
          id="rotate-device-title"
          className="text-2xl font-black text-amber-300 comic-outline-sm"
        >
          Gira tu dispositivo
        </h1>
        <p className="text-sm font-bold text-slate-300">
          PokéWorms se juega en horizontal. Pon el móvil de lado para ver el campo de batalla
          completo.
        </p>
        <p className="text-xs text-slate-400">
          Si no gira, desactiva el bloqueo de rotación del móvil.
        </p>
      </div>
      {ios ? (
        <div className="max-w-xs w-full space-y-2 rounded-2xl bg-slate-900 border border-sky-500/60 p-3">
          <p className="text-sm font-bold text-slate-200">
            Si quieres mejorar tu experiencia de juego, <span className="text-sky-300">añádelo a tu pantalla de inicio</span>{' '}
            para que no te salga la barra de arriba.
          </p>
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-sky-400 active:bg-sky-300 text-slate-950 font-black text-sm comic-border cursor-pointer"
          >
            <PlusSquare className="w-4 h-4" aria-hidden="true" /> Añadir a pantalla de inicio
          </button>
        </div>
      ) : (
        <div className="max-w-sm w-full">
          <FullscreenTip compact />
        </div>
      )}
      {guideOpen && <AddToHomeScreenGuide onClose={() => setGuideOpen(false)} />}
      {canFullscreen && (
        <button
          type="button"
          onClick={() => void enterFullscreenLandscape()}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-amber-400 active:bg-amber-300 text-slate-950 font-black text-sm comic-border cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" aria-hidden="true" /> Jugar a pantalla completa
        </button>
      )}
    </div>
  );
}
