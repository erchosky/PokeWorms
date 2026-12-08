import { memo, useEffect, useState } from 'react';
import { narratorEngine, NarratorLineEvent } from '../audio/NarratorEngine';
import { GAMEMASTER_NAME, GAMEMASTER_SKIN, pickGamemasterLine } from '../data/gamemasterLines';
import { useGameStore } from '../store/useGameStore';
import { WormPreviewCanvas } from './WormPreviewCanvas';

/** Reading time per line: a base plus a bit per character, clamped so long lines stay readable. */
function lineDurationMs(text: string): number {
  return Math.max(3200, Math.min(7000, 1800 + text.length * 45));
}

interface ShownLine {
  id: number;
  text: string;
  fading: boolean;
  duration: number;
}

/**
 * Gloomworm, the Game Master: every narrator intervention appears as a line from him in a small
 * sinister box (top-left; middle-left on short landscape phones, where the top is full of HUD). Pure HTML in rem units, so it
 * scales with each screen's UI size and stays sharp on any monitor.
 */
export const GamemasterOverlay = memo(function GamemasterOverlay() {
  const language = useGameStore((s) => s.language);
  const narratorEnabled = useGameStore((s) => s.narratorEnabled);
  const pauseOpen = useGameStore((s) => s.pauseOpen);
  // Tutorial & practice have their own guide card (and no clock or second-chance pressure)
  const inTutorial = useGameStore((s) => Boolean(s.activeMatchConfig?.tutorial));
  const [line, setLine] = useState<ShownLine | null>(null);

  useEffect(() => {
    let seq = 0;
    return narratorEngine.onLine((ev: NarratorLineEvent) => {
      const text = pickGamemasterLine(ev.cue, language === 'en' ? 'en' : 'es');
      if (!text) return;
      seq += 1;
      setLine({ id: seq, text, fading: false, duration: lineDurationMs(text) });
    });
  }, [language]);

  useEffect(() => {
    if (!line || line.fading) return undefined;
    const id = line.id;
    const fadeId = window.setTimeout(() => setLine((l) => (l && l.id === id ? { ...l, fading: true } : l)), line.duration);
    const clearId = window.setTimeout(() => setLine((l) => (l && l.id === id ? null : l)), line.duration + 450);
    return () => {
      window.clearTimeout(fadeId);
      window.clearTimeout(clearId);
    };
  }, [line]);

  if (!line || !narratorEnabled || pauseOpen || inTutorial) return null;

  return (
    <div
      key={line.id}
      role="status"
      aria-live="polite"
      className={`pointer-events-none fixed z-40 left-[max(0.5rem,env(safe-area-inset-left))] top-[max(3.5rem,calc(env(safe-area-inset-top)+3rem))] short:top-[25%] w-[min(24rem,calc(100vw-1rem))] short:w-[min(15rem,38vw)] animate-fade-in-up transition-opacity duration-500 ${
        line.fading ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div
        className="flex items-start gap-2.5 short:gap-2 p-2 short:p-1.5 rounded-2xl border-2 bg-[#0b0f0a]/95"
        style={{ borderColor: '#4d7c0f', boxShadow: '0 0 0 2px #14161488, 0 0 22px rgba(132, 204, 22, 0.25)' }}
      >
        <div
          className="shrink-0 rounded-xl border border-lime-700/70 overflow-hidden"
          style={{ background: 'radial-gradient(circle at 50% 35%, rgba(190,18,60,0.35) 0%, rgba(10,12,9,0.95) 70%)' }}
        >
          <span className="block short:hidden">
            <WormPreviewCanvas skinId={GAMEMASTER_SKIN} size={56} />
          </span>
          <span className="hidden short:block">
            <WormPreviewCanvas skinId={GAMEMASTER_SKIN} size={40} />
          </span>
        </div>
        <div className="min-w-0">
          <p className="text-[0.625rem] font-black uppercase tracking-[0.18em] text-lime-400">
            {GAMEMASTER_NAME} <span className="text-rose-400">· {language === 'en' ? 'Game Master' : 'Maestro del Juego'}</span>
          </p>
          <p className="text-[0.8125rem] short:text-[0.75rem] font-bold italic leading-snug text-lime-50">
            «{line.text}»
          </p>
        </div>
      </div>
    </div>
  );
});
