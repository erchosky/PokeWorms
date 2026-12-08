import { useEffect, useState } from 'react';
import { Download, PlusSquare, X } from 'lucide-react';
import { AddToHomeScreenGuide } from './AddToHomeScreenGuide';
import {
  canPromptInstall,
  isIosBrowser,
  isStandaloneDisplay,
  onInstallAvailabilityChange,
  promptInstall,
} from './fullscreen';

const DISMISS_KEY = 'pokeworms_fullscreen_tip_dismissed_v1';

function wasDismissed(): boolean {
  try {
    return globalThis.localStorage?.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Small, dismissible tip for real full screen on phones:
 * - iPhone/iPad Safari can't hide its bars from a web page: "Add to Home Screen" is the only way.
 * - Android Chrome/Edge: one-tap "Install" (the installed app always opens full screen).
 */
export function FullscreenTip({ compact = false }: { compact?: boolean }) {
  const [dismissed, setDismissed] = useState(wasDismissed);
  const [installable, setInstallable] = useState(canPromptInstall);
  const [ios] = useState(() => isIosBrowser() && !isStandaloneDisplay());
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => onInstallAvailabilityChange(() => setInstallable(canPromptInstall())), []);

  if (isStandaloneDisplay() || (!ios && !installable)) return null;
  if (dismissed && !compact) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      globalThis.localStorage?.setItem(DISMISS_KEY, '1');
    } catch {
      // Private mode: hidden for this visit only
    }
  };

  return (
    <div className="w-full flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-slate-950/90 border border-sky-500/50 text-left">
      {guideOpen && <AddToHomeScreenGuide onClose={() => setGuideOpen(false)} />}
      {ios ? (
        <>
          <p className="flex-1 text-[0.6875rem] font-bold text-slate-200 leading-snug">
            <span className="text-sky-300 font-black">¿Quieres mejorar tu experiencia de juego?</span> Añade PokéWorms a tu
            pantalla de inicio para que no te salga la barra de arriba.
          </p>
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-black cursor-pointer"
          >
            <PlusSquare className="w-3.5 h-3.5" aria-hidden="true" /> Añadir a inicio
          </button>
        </>
      ) : (
        <>
          <p className="flex-1 text-[0.6875rem] font-bold text-slate-200 leading-snug">
            <span className="text-sky-300 font-black">Juega a pantalla completa:</span> instala PokéWorms como app (gratis,
            sin tienda).
          </p>
          <button
            type="button"
            onClick={() => void promptInstall()}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-black cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" /> Instalar
          </button>
        </>
      )}
      {!compact && (
        <button
          type="button"
          onClick={dismiss}
          aria-label="Cerrar aviso"
          className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
