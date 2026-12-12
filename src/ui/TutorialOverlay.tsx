import { useEffect, useState } from 'react';
import { Check, Crosshair, GraduationCap, Home, Play, RotateCcw, Star, Trophy, X } from 'lucide-react';
import { POKEMON_SKINS } from '../data/pokemonSkins';
import { getUnlockedOfflineSkins } from '../data/progression';
import { TypeSpriteIcon } from './AssetIcons';
import { getTypeEffectiveness, TYPE_META } from '../data/typeChart';
import { getWeaponById, type WeaponId } from '../data/weapons';
import { PRACTICE_COUNTERS, PRACTICE_DUMMY_TYPES, resolveTutorialKey } from '../data/tutorial';
import { isGamepadConnected, TOUCH_UI_QUERIES } from './inputMode';
import { useGameStore } from '../store/useGameStore';
import { useTutorialStore } from '../store/useTutorialStore';

/** Same rule the HUD uses to show the on-screen touch controls. */
function useTouchHints(): boolean {
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const queries = TOUCH_UI_QUERIES.map((q) => window.matchMedia(q));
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
    const check = () => setConnected(isGamepadConnected());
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

type PracticeProps = { onSelectWeapon: (id: WeaponId) => void };

export function TutorialOverlay(props: PracticeProps) {
  const practice = useGameStore((s) => Boolean(s.activeMatchConfig?.practice));
  return practice ? <PracticeBanner {...props} /> : <GuidedTutorialOverlay />;
}

/** Free practice: a slim banner with what you can do and a way out. */
function PracticeBanner({ onSelectWeapon }: PracticeProps) {
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const hits = useTutorialStore(s => s.practiceHits);
  const reset = useTutorialStore(s => s.resetTargets);
  const english = useGameStore(s => s.language === 'en');
  const stars = useTutorialStore(s => s.practiceStars);
  const mastered = stars.length === PRACTICE_DUMMY_TYPES.length;
  const weapon = useGameStore(s => s.hud && getWeaponById(s.hud.selectedWeapon));
  const ready = useGameStore(s => s.hud?.phase === 'PLAYER_CONTROL');
  const complete = hits.length === PRACTICE_DUMMY_TYPES.length;
  const hint = mastered ? (english ? 'All three weaknesses exploited!' : '¡Tres golpes súper eficaces!')
    : complete ? (english ? 'Earn a star per super effective hit' : '★ por cada blanco con golpe súper eficaz')
    : (english ? 'Tap a target to equip its counter' : 'Toca un tipo para equipar un ataque eficaz');
  const title = mastered ? (english ? 'Type master' : 'Maestro de tipos') : complete ? (english ? 'Challenge cleared' : 'Reto superado')
    : (english ? 'Hit all three' : 'Acierta a los tres');
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[3.5rem] short:top-[54px] z-30 flex justify-center">
      <div className="flex items-center gap-3 short:gap-2 rounded-2xl border border-cyan-300/50 bg-slate-950/95 shadow-lg px-3 py-1.5 short:py-0.5 text-white">
        <div>
          <p role="status" className="flex items-center gap-1 text-xs font-black text-amber-300">
            {mastered ? <Trophy size={16} /> : complete ? <Check size={16} /> : <Crosshair size={15} />}
            {title} · {mastered ? '3/3' : complete ? `★ ${stars.length}/3` : `${hits.length}/3`}
          </p>
          <p className="text-[0.6875rem] font-bold text-sky-100 max-[540px]:hidden">{hint}</p>
          {weapon?.chargeable && !complete && (
            <p className="text-[0.6875rem] font-bold text-cyan-200 short:hidden">
              {english ? 'Unlimited ammo · Charge to see the arc' : 'Munición infinita · Carga para ver la trayectoria'}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          {PRACTICE_DUMMY_TYPES.map(type => {
            const counter = getWeaponById(PRACTICE_COUNTERS[type]);
            const hit = hits.includes(type);
            const star = stars.includes(type);
            const advantage = weapon && weapon.baseDamage > 0 && getTypeEffectiveness(weapon.type, type).category === 'super';
            const label = english ? `Against ${type} · Equip ${counter.name}` : `Contra ${TYPE_META[type].label} · Equipar ${counter.name}`;
            return (
              <button key={type} type="button" disabled={!ready} title={label}
                aria-label={label + (star ? ' ★' : hit ? ' ✓' : '')}
                onClick={() => onSelectWeapon(counter.id)}
                className={`pointer-events-auto relative grid place-items-center rounded-full size-9 before:absolute before:-inset-1 before:content-[''] border-2 enabled:cursor-pointer enabled:hover:bg-cyan-800 focus-visible:outline-white
                  ${star ? 'border-amber-300 bg-amber-950' : hit ? 'border-emerald-300 bg-emerald-900' : 'border-slate-600 bg-slate-900'}
                  ${advantage && ready ? 'ring-2 ring-cyan-300 ring-offset-1 ring-offset-slate-950' : ''}`}>
                <TypeSpriteIcon type={type} size={21} />
                {star ? <Star size={17} className="absolute -bottom-1 -right-1 rounded-full bg-amber-300 p-0.5 fill-amber-950 text-amber-950 motion-safe:animate-pop-in" />
                  : hit && <Check size={14} strokeWidth={4} className="absolute -bottom-1 -right-1 rounded-full bg-emerald-300 text-slate-950" />}
              </button>
            );
          })}
        </div>
        {hits.length > 0 && (
          <button type="button" onClick={reset} title={english ? 'Reset targets' : 'Reiniciar contador'}
            className="pointer-events-auto p-2 rounded-lg bg-cyan-900 hover:bg-cyan-700 cursor-pointer">
            <RotateCcw size={16} />
          </button>
        )}
        <button type="button" onClick={returnToMenu} title={english ? 'Exit practice' : 'Salir de la práctica'}
          className="pointer-events-auto inline-flex items-center gap-1 p-2 rounded-lg text-xs font-black cursor-pointer bg-slate-800 hover:bg-slate-700">
          <X size={15} /> {english ? 'Exit' : 'Salir'}
        </button>
      </div>
    </div>
  );
}

function GuidedTutorialOverlay() {
  const stepIndex = useTutorialStore((s) => s.stepIndex);
  const cleared = useTutorialStore((s) => s.stepJustCleared);
  const finished = useTutorialStore((s) => s.finished);
  const steps = useTutorialStore((s) => s.steps);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const startQuickMatch = useGameStore((s) => s.startQuickMatch);
  const restartSameSeed = useGameStore((s) => s.restartSameSeed);
  const startPractice = useGameStore((s) => s.startPractice);
  const keyBindings = useGameStore((s) => s.keyBindings);
  const favoriteWeapons = useGameStore((s) => s.favoriteWeapons);
  const touch = useTouchHints();
  const pad = useGamepadConnected();

  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const total = steps.length;

  if (finished) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4 safe-hud">
        <div
          role="dialog"
          aria-labelledby="tutorial-done-title"
          className="animate-pop-in w-full max-w-sm bg-slate-900 rounded-2xl tutorial-card comic-border p-5 short:p-4 text-center space-y-3 short:space-y-2"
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
          <RosterLine />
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
        className={`animate-fade-in-up w-full max-w-lg short:max-w-[21rem] rounded-2xl short:rounded-xl tutorial-card comic-border px-3 py-2 short:px-2.5 short:py-1 ${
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
              {steps.map((s, i) => (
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

/** End-card line about the collection (it used to be a mid-tutorial beat: too much to read there). */
function RosterLine() {
  const profile = useGameStore((s) => s.trainerProfile);
  const owned = getUnlockedOfflineSkins(profile).size;
  return (
    <p className="text-xs text-slate-300">
      Tienes <span className="font-black text-amber-300">{owned}/{POKEMON_SKINS.length}</span> Poké-Worms, cada
      uno con su tipo y su rol. Míralos en la Pokédex; subiendo de nivel desbloqueas más.
    </p>
  );
}
