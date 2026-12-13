import { memo, useEffect, useSyncExternalStore } from 'react';
import { SkipForward } from 'lucide-react';
import { GAMEMASTER_NAME } from '../../data/gamemasterLines';
import { GloomwormPortrait, moodForText } from '../GloomwormPortrait';
import { storyCinematic } from './storyCinematic';

/**
 * Letterbox, captions and skip control for the in-engine story scenes. The camera itself is
 * driven from MatchView's frame loop; this only shows what the current shot says.
 */
export const StoryCinematicOverlay = memo(function StoryCinematicOverlay({ onSkip }: { onSkip: () => void }) {
  const snap = useSyncExternalStore(storyCinematic.subscribe, storyCinematic.getSnapshot);

  useEffect(() => {
    if (!snap.active) return undefined;
    document.documentElement.dataset.cinematic = '1';
    // Capture phase: Esc/Enter skip the scene instead of opening the pause menu or firing
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onSkip();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      delete document.documentElement.dataset.cinematic;
      window.removeEventListener('keydown', onKey, true);
    };
  }, [snap.active, onSkip]);

  if (!snap.active) return null;
  const cap = snap.caption;

  return (
    <div className="story-cine" role="dialog" aria-label="Escena de la historia">
      <div className="story-cine-bar story-cine-bar-top" />
      <div className="story-cine-bar story-cine-bar-bottom" />

      {cap?.kind === 'chapter' && (
        <div key={`c${snap.shot}`} className="story-cine-chapter">
          <p className="story-cine-kicker">Capítulo {cap.chapterId}</p>
          <h2 className="story-cine-title">{cap.title}</h2>
          {cap.biome && <p className="story-cine-sub">{cap.biome}</p>}
        </div>
      )}

      {cap?.kind === 'boss' && (
        <div key={`b${snap.shot}`} className="story-cine-boss">
          <p className="story-cine-kicker !text-rose-300">
            {/^guardi[aá]n/i.test(cap.title) ? cap.title : `Guardián · ${cap.title}`}
          </p>
          <h2 className="story-cine-bossname">{cap.name}</h2>
          {cap.hint && <p className="story-cine-sub">{cap.hint}</p>}
        </div>
      )}

      {cap && (cap.kind === 'gloom' || cap.line) && (
        <div key={`g${snap.shot}`} className="story-cine-gloom">
          <span className="story-cine-face" aria-hidden="true">
            <GloomwormPortrait
              mood={moodForText(cap.line ?? '', cap.kind === 'boss' ? 'wired' : 'smug')}
              size={48}
            />
          </span>
          <p>
            <span className="block text-[0.6rem] font-black uppercase tracking-[0.18em] text-lime-400">{GAMEMASTER_NAME}</span>
            <span className="italic">«{cap.line}»</span>
          </p>
        </div>
      )}

      <button type="button" className="story-cine-skip" onClick={onSkip}>
        Saltar <SkipForward className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
});
