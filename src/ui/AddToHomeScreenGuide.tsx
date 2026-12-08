import { MoreHorizontal, PlusSquare, Share, Smartphone, X } from 'lucide-react';

/**
 * Step-by-step "Add to Home Screen" guide for iPhone/iPad.
 * iOS gives web pages no API to install themselves, so the best we can do is show the user
 * exactly where to tap. Opened from the game, the app runs full screen with no Safari bars.
 */
export function AddToHomeScreenGuide({ onClose }: { onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="a2hs-title"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/90 p-4 safe-screen"
      onClick={onClose}
    >
      <div
        className="animate-pop-in w-full max-w-sm max-h-full overflow-y-auto custom-scroll bg-slate-900 rounded-2xl comic-border p-4 space-y-3 text-left"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <h2 id="a2hs-title" className="text-lg font-black text-amber-300 leading-tight">
            Añade PokéWorms a tu pantalla de inicio
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        <p className="text-xs font-bold text-slate-300">
          Así se juega a pantalla completa, sin la barra de pestañas de Safari. Solo tienes que hacerlo una vez.
        </p>

        <ol className="space-y-2">
          <Step n={1}>
            Toca el botón <b className="text-white">Compartir</b>{' '}
            <Share className="inline w-4 h-4 -mt-0.5 text-sky-300" aria-hidden="true" /> de Safari (abajo en el centro, o
            arriba a la derecha en iPad). Si no lo ves, toca primero{' '}
            <MoreHorizontal className="inline w-4 h-4 -mt-0.5 text-sky-300" aria-hidden="true" />.
          </Step>
          <Step n={2}>
            Baja y toca <b className="text-white">«Añadir a pantalla de inicio»</b>{' '}
            <PlusSquare className="inline w-4 h-4 -mt-0.5 text-sky-300" aria-hidden="true" />.
          </Step>
          <Step n={3}>
            Pulsa <b className="text-white">«Añadir»</b> y abre el juego desde el nuevo icono{' '}
            <Smartphone className="inline w-4 h-4 -mt-0.5 text-sky-300" aria-hidden="true" /> de tu pantalla de inicio.
          </Step>
        </ol>

        <p className="text-[0.6875rem] text-slate-400">
          Ojo: en iPhone la app guarda su progreso aparte del de Safari, así que mejor hacerlo cuanto antes.
        </p>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm comic-border-sm cursor-pointer"
        >
          Entendido
        </button>
      </div>
    </div>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5 items-start rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
      <span className="shrink-0 w-6 h-6 rounded-full bg-sky-400 text-slate-950 text-xs font-black flex items-center justify-center">
        {n}
      </span>
      <span className="text-xs text-slate-200 leading-snug">{children}</span>
    </li>
  );
}
