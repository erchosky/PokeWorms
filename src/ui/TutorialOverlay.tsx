import { useEffect, useState } from 'react';
import { Check, Crosshair, GraduationCap, Home, Play, RotateCcw, X } from 'lucide-react';
import { ROLE_META, POKEMON_SKINS } from '../data/pokemonSkins';
import { getSkinUnlockLabel, getSkinUnlockLevel, getUnlockedOfflineSkins } from '../data/progression';
import { resolveTutorialKey, TUTORIAL_STEPS } from '../data/tutorial';
import { TYPE_META } from '../data/typeChart';
import { TypeSpriteIcon } from './AssetIcons';
import { WormPreviewCanvas } from './WormPreviewCanvas';
import { useGameStore } from '../store/useGameStore';
import { useTutorialStore } from '../store/useTutorialStore';

/** Same rule the HUD uses to show the on-screen touch controls. */
function useTouchHints(): boolean {
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const queries = [
      window.matchMedia('(pointer: coarse)'),
      window.matchMedia('(max-width: 1023px)'),
      window.matchMedia('(any-pointer: coarse) and (not (any-pointer: fine))'),
    ];
    const update = () => setTouch(queries.some((q) => q.matches));
    update();
    for (const q of queries) {
      if (q.addEventListener) q.addEventListener('change', update);
      else q.addListener(update);
    }
    return () => {
      for (const q of queries) {
        if (q.removeEventListener) q.removeEventListener('change', update);
        else q.removeListener(update);
      }
    };
  }, []);
  return touch;
}

/** True while a gamepad is connected (the tutorial then shows pad buttons instead of keys). */
function useGamepadConnected(): boolean {
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const check = () => setConnected(navigator.getGamepads().some((p) => p && p.connected));
    check();
    window.addEventListener('gamepadconnected', check);
    window.addEventListener('gamepaddisconnected', check);
    return () => {
      window.removeEventListener('gamepadconnected', check);
      window.removeEventListener('gamepaddisconnected', check);
    };
  }, []);
  return connected;
}

export function TutorialOverlay() {
  const practice = useGameStore((s) => Boolean(s.activeMatchConfig?.practice));
  return practice ? <PracticeBanner /> : <GuidedTutorialOverlay />;
}

/** Free practice: a slim banner with what you can do and a way out. */
function PracticeBanner() {
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[7.25rem] short:top-[4.5rem] z-30 flex justify-center px-3">
      <div className="animate-fade-in-up pointer-events-auto w-full max-w-lg rounded-2xl comic-border px-3 py-1.5 bg-slate-950/94 text-white flex items-center justify-between gap-2">
        <p className="min-w-0 text-xs font-bold leading-snug">
          <span className="inline-flex items-center gap-1 font-black text-amber-300 mr-1">
            <Crosshair className="w-3.5 h-3.5" aria-hidden="true" /> Práctica libre
          </span>
          Todas las armas son infinitas. Los muñecos (Planta, Fuego y Agua) se curan cada turno.
        </p>
        <button
          type="button"
          onClick={returnToMenu}
          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 pointer-coarse:min-h-[2.25rem] rounded-lg text-xs font-black cursor-pointer bg-slate-800 hover:bg-slate-700 text-slate-200"
          title="Salir de la práctica y volver al menú"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" /> Salir
        </button>
      </div>
    </div>
  );
}

function GuidedTutorialOverlay() {
  const stepIndex = useTutorialStore((s) => s.stepIndex);
  const cleared = useTutorialStore((s) => s.stepJustCleared);
  const finished = useTutorialStore((s) => s.finished);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const startQuickMatch = useGameStore((s) => s.startQuickMatch);
  const restartSameSeed = useGameStore((s) => s.restartSameSeed);
  const startPractice = useGameStore((s) => s.startPractice);
  const keyBindings = useGameStore((s) => s.keyBindings);
  const favoriteWeapons = useGameStore((s) => s.favoriteWeapons);
  const touch = useTouchHints();
  const pad = useGamepadConnected();

  const step = TUTORIAL_STEPS[Math.min(stepIndex, TUTORIAL_STEPS.length - 1)];
  const total = TUTORIAL_STEPS.length;

  if (finished) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4 safe-hud">
        <div
          role="dialog"
          aria-labelledby="tutorial-done-title"
          className="animate-pop-in w-full max-w-sm bg-slate-900 rounded-2xl comic-border p-5 short:p-4 text-center space-y-3 short:space-y-2"
        >
          <div className="mx-auto w-12 h-12 short:w-10 short:h-10 rounded-full bg-emerald-400 flex items-center justify-center comic-border-sm">
            <Check className="w-7 h-7 text-slate-950" strokeWidth={3} aria-hidden="true" />
          </div>
          <h2 id="tutorial-done-title" className="text-2xl short:text-xl font-black text-amber-300">
            ¡Tutorial completado!
          </h2>
          <p className="text-sm text-slate-300">
            Ya sabes moverte, disparar, elegir el arma por tipo y cambiarla al vuelo. Las cajas, el
            clima y los combos los irás descubriendo jugando.
          </p>
          {!touch && (
            <p className="text-xs text-slate-400">
              Truco: las teclas <kbd className="px-1 rounded bg-slate-800 text-slate-200 font-black">1-9</kbd> cambian de arma y{' '}
              <kbd className="px-1 rounded bg-slate-800 text-slate-200 font-black">Q</kbd> abre tus Favoritas.
            </p>
          )}
          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={startQuickMatch}
              className="inline-flex items-center justify-center gap-2 py-3 short:py-2 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 text-slate-950 font-black comic-border-sm cursor-pointer"
            >
              <Play className="w-4 h-4 fill-slate-950" aria-hidden="true" /> Jugar partida rápida
            </button>
            <button
              type="button"
              onClick={startPractice}
              className="inline-flex items-center justify-center gap-2 py-2.5 short:py-2 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 hover:from-amber-200 hover:to-amber-400 text-slate-950 font-black text-sm comic-border-sm cursor-pointer"
            >
              <Crosshair className="w-4 h-4" aria-hidden="true" /> Práctica libre con todas las armas
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={restartSameSeed}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 short:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-black text-sm comic-border-sm cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" /> Repetir
              </button>
              <button
                type="button"
                onClick={returnToMenu}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 short:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-black text-sm comic-border-sm cursor-pointer"
              >
                <Home className="w-4 h-4" aria-hidden="true" /> Menú
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const hint = touch ? step.hintTouch : pad ? (step.hintPad ?? step.hintPc) : step.hintPc;
  const keyChips =
    touch || pad || !step.keys
      ? []
      : step.keys
          .map((k) => resolveTutorialKey(k, keyBindings, favoriteWeapons))
          .filter((k): k is string => Boolean(k));

  return (
    // Taps go through the card to the map (only its buttons catch them): on landscape phones it sits
    // right where "tap above the dummy" lands. There it also shrinks and moves to the left.
    <div className="pointer-events-none fixed inset-x-0 top-[7.25rem] short:top-[5rem] z-30 flex justify-center short:justify-start px-3 short:pl-[max(0.5rem,env(safe-area-inset-left))]">
      <div
        key={step.id}
        className={`animate-fade-in-up w-full max-w-lg short:max-w-[21rem] rounded-2xl short:rounded-xl comic-border px-3 py-2 short:px-2.5 short:py-1 ${
          cleared ? 'bg-emerald-500 text-slate-950' : step.emphasis ? 'bg-amber-300 text-slate-950' : 'bg-slate-950/94 text-white'
        }`}
        aria-live="polite"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <GraduationCap
              className={`w-4 h-4 shrink-0 ${cleared || step.emphasis ? 'text-slate-950' : 'text-amber-300'}`}
              aria-hidden="true"
            />
            <span className="text-[0.625rem] font-black uppercase tracking-wider opacity-80">
              Tutorial {Math.min(stepIndex + 1, total)}/{total}
            </span>
            <div className="flex items-center gap-1" aria-hidden="true">
              {TUTORIAL_STEPS.map((s, i) => (
                <span
                  key={s.id}
                  className={`w-1.5 h-1.5 rounded-full ${
                    i < stepIndex || (i === stepIndex && cleared)
                      ? 'bg-emerald-400'
                      : i === stepIndex
                        ? cleared || step.emphasis
                          ? 'bg-slate-950'
                          : 'bg-amber-300'
                        : 'bg-slate-600'
                  }`}
                />
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={returnToMenu}
            className={`pointer-events-auto shrink-0 inline-flex items-center gap-1 px-2 py-1 short:py-0.5 pointer-coarse:min-h-[2.25rem] rounded-lg text-xs short:text-[0.6875rem] font-black cursor-pointer ${
              cleared || step.emphasis
                ? 'bg-slate-950/15 hover:bg-slate-950/25 text-slate-950'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
            title="Salir del tutorial y volver al menú"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" /> Salir<span className="short:hidden">&nbsp;del tutorial</span>
          </button>
        </div>

        <div className="mt-1 short:mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          {cleared ? (
            <p className="text-base short:text-[0.8125rem] font-black inline-flex items-center gap-1.5">
              <Check className="w-5 h-5" strokeWidth={3} aria-hidden="true" /> ¡Bien hecho!
            </p>
          ) : (
            <>
              <p className="text-base short:text-[0.8125rem] font-black leading-tight">{hint}</p>
              {step.showRoster && <RosterPeek />}
              {keyChips.length > 0 && (
                <span className="inline-flex items-center gap-1">
                  {keyChips.map((k, i) => (
                    <kbd
                      key={`${i}-${k}`}
                      className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-950 text-[0.6875rem] font-black border-b-2 border-slate-400"
                    >
                      {k}
                    </kbd>
                  ))}
                </span>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Roster beat: a peek at the player's own collection with each worm's type and role. */
function RosterPeek() {
  const profile = useGameStore((s) => s.trainerProfile);
  const unlocked = getUnlockedOfflineSkins(profile);
  const owned = POKEMON_SKINS.filter((sk) => unlocked.has(sk.id));
  const shown = owned.slice(0, 6);
  const nextLocked = POKEMON_SKINS.filter((sk) => !unlocked.has(sk.id))
    .sort((a, b) => getSkinUnlockLevel(a.id) - getSkinUnlockLevel(b.id))[0];
  return (
    <div className="w-full mt-1 space-y-1">
      <div className="pointer-events-auto flex gap-1.5 overflow-x-auto custom-scroll pb-0.5">
        {shown.map((sk) => (
          <div
            key={sk.id}
            className="shrink-0 w-[4.5rem] flex flex-col items-center rounded-xl bg-slate-950/85 border border-slate-800 px-1 py-1 text-white"
          >
            <WormPreviewCanvas skinId={sk.id} size={34} animate={false} />
            <span className="text-[0.5625rem] font-black truncate w-full text-center">{sk.name}</span>
            <span className="inline-flex items-center gap-0.5 text-[0.5rem] font-black" style={{ color: TYPE_META[sk.type].color }}>
              <TypeSpriteIcon type={sk.type} size={10} className="w-2.5 h-2.5" /> {TYPE_META[sk.type].label}
            </span>
            <span className="text-[0.5rem] font-bold text-slate-400">
              {ROLE_META[sk.role].emoji} {ROLE_META[sk.role].label}
            </span>
          </div>
        ))}
      </div>
      <p className="text-[0.6875rem] font-bold">
        Tienes {owned.length}/{POKEMON_SKINS.length}. Subir de nivel y completar logros te da más
        {nextLocked ? ` (siguiente: ${nextLocked.name}, ${getSkinUnlockLabel(nextLocked.id)})` : ''}. Míralos en la Pokédex.
      </p>
    </div>
  );
}
