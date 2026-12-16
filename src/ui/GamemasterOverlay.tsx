import { createPortal } from 'react-dom';
import { memo, useEffect, useRef, useState } from 'react';
import { narratorEngine, NarratorLineEvent } from '../audio/NarratorEngine';
import { GAMEMASTER_NAME, pickGamemasterLine, sharedLineRng } from '../data/gamemasterLines';
import type { GloomwormMood } from '../renderer/AssetLoader';
import { useGameStore } from '../store/useGameStore';
import { useOnlineStore } from '../store/useOnlineStore';
import { GloomwormPortrait, moodForNarratorCue } from './GloomwormPortrait';

/** Reading time per line: a base plus a bit per character, clamped so long lines stay readable. */
function lineDurationMs(text: string): number {
  return Math.max(3200, Math.min(7000, 1800 + text.length * 45));
}

interface ShownLine {
  id: number;
  text: string;
  mood: GloomwormMood;
  fading: boolean;
  duration: number;
  /** Scripted story line: generic commentary waits until it has been read. */
  story?: boolean;
}

/**
 * Gloomworm, the Game Master: every narrator intervention appears as a line from him in a small
 * sinister box (top-left; middle-left on short landscape phones, where the top is full of HUD). Pure HTML in rem units, so it
 * scales with each screen's UI size and stays sharp on any monitor.
 */
export const GamemasterOverlay = memo(function GamemasterOverlay({ resultsCaption }: { resultsCaption?: HTMLDivElement | null }) {
  const language = useGameStore((s) => s.language);
  const narratorEnabled = useGameStore((s) => s.narratorEnabled);
  const online = useOnlineStore(s => s.inOnlineMatch);
  const onResults = useGameStore((s) => s.screen === 'victory');
  const shotActive = useGameStore((s) => s.hud?.phase === 'CHARGING' || s.hud?.phase === 'ACTION_ACTIVE');
  // Only over a match and its results: on the menus (story map, main menu with its demo battle,
  // setup) the box covered their own headers and cards, and the story map has its own Gloomworm
  const hidden = useGameStore((s) => s.pauseOpen || s.arsenalOpen || s.photoMode || (s.screen !== 'playing' && s.screen !== 'victory'));
  // Tutorial & practice have their own guide card (and no clock or second-chance pressure)
  const inTutorial = useGameStore((s) => Boolean(s.activeMatchConfig?.tutorial));
  const [line, setLine] = useState<ShownLine | null>(null);
  const storyUntil = useRef(0);

  useEffect(() => {
    let seq = 0;
    // Same line for every player of an online match: seeded by the match, the turn and how many
    // times this cue already spoke in that turn (all shared state), not by each client's Math.random
    const spoken = new Map<string, number>();
    return narratorEngine.onLine((ev: NarratorLineEvent) => {
      if (!ev.text && Date.now() < storyUntil.current) return;
      const game = useGameStore.getState();
      const turnKey = `${game.activeMatchConfig?.seed ?? 0}:${narratorEngine.currentTurn() ?? game.hud?.turnCount ?? 0}:${ev.cue}`;
      const nth = (spoken.get(turnKey) ?? 0) + 1;
      spoken.set(turnKey, nth);
      if (spoken.size > 64) spoken.delete(spoken.keys().next().value as string);
      const text = ev.text ?? pickGamemasterLine(ev.cue, language === 'en' ? 'en' : 'es', sharedLineRng(turnKey, nth));
      if (!text) return;
      seq += 1;
      const duration = lineDurationMs(text) + (ev.text ? 900 : 0);
      if (ev.text) storyUntil.current = Date.now() + duration;
      const mood = moodForNarratorCue(ev.cue, ev.text);
      setLine({ id: seq, text, mood, fading: false, duration, story: Boolean(ev.text) });
    });
  }, [language]);

  useEffect(() => {
    if (!line) return undefined;
    const timer = window.setTimeout(() => {
      setLine((current) => {
        if (current !== line) return current;
        return line.fading ? null : { ...line, fading: true };
      });
    }, line.fading ? 500 : line.duration);
    return () => window.clearTimeout(timer);
  }, [line]);

  if (!line || !narratorEnabled || hidden || inTutorial) return null;

  const caption = (
    <div
      key={line.id}
      data-match-caption={!onResults || undefined}
      data-online-caption={online && !onResults || undefined}
      role="status"
      aria-live="polite"
      className={`${shotActive && !onResults ? 'short:hidden' : ''} pointer-events-none fixed z-40 left-[max(0.5rem,env(safe-area-inset-left))] ${
        onResults ? 'static' : 'top-[max(3.5rem,calc(env(safe-area-inset-top)+3rem))] short:top-[25%]'
      } w-[min(24rem,calc(100vw-1rem))] short:w-[min(15rem,38vw)] animate-fade-in-up transition-opacity duration-500 ${
        line.fading ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div
        className="narrator-card flex items-start gap-2.5 short:gap-2 p-2 short:p-1.5 rounded-2xl border-2 bg-[#0b0f0a]/95"
        style={{ borderColor: '#4d7c0f', boxShadow: '0 0 0 2px #14161488, 0 0 22px rgba(132, 204, 22, 0.25)' }}
      >
        <div
          className="shrink-0 rounded-xl border border-lime-700/70 overflow-hidden"
          style={{ background: 'radial-gradient(circle at 50% 35%, rgba(190,18,60,0.35) 0%, rgba(10,12,9,0.95) 70%)' }}
        >
          <span className="block short:hidden">
            <GloomwormPortrait mood={line.mood} size={56} />
          </span>
          <span className="hidden short:block">
            <GloomwormPortrait mood={line.mood} size={40} />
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
  if (!onResults) return caption;
  return resultsCaption ? createPortal(caption, resultsCaption) : null;
});
