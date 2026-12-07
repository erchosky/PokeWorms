import { Maximize2, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { enterFullscreenLandscape, isFullscreenSupported } from './fullscreen';
import { usePhonePortrait } from './orientation';

/**
 * Full-screen "rotate your device" gate for phones held in portrait.
 * Local matches are paused while it is visible (see MatchView frame loop).
 */
export function RotateDeviceOverlay() {
  const portrait = usePhonePortrait();
  const [canFullscreen] = useState(() => isFullscreenSupported());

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
