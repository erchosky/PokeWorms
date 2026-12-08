import React, { useEffect, useState } from 'react';
import { getBiomeById } from '../data/biomes';
import { MatchConfig, TimeOfDay } from '../engine/types';
import { useGameStore } from '../store/useGameStore';
import { WormPreviewCanvas } from './WormPreviewCanvas';

interface Props {
  config: MatchConfig;
  timeOfDay: TimeOfDay;
  onComplete: () => void;
}

const TOD_BADGE: Record<TimeOfDay, { es: string; en: string; icon: string; cls: string }> = {
  day: { es: 'Mediodía', en: 'Midday', icon: '☀️', cls: 'bg-amber-400/20 text-amber-200 border-amber-400/40' },
  dawn: { es: 'Amanecer', en: 'Dawn', icon: '🌅', cls: 'bg-pink-400/20 text-pink-200 border-pink-400/40' },
  night: { es: 'Noche', en: 'Night', icon: '🌙', cls: 'bg-indigo-400/25 text-indigo-200 border-indigo-400/40' },
};

/**
 * 2-second skippable Match Start VS & Biome Flyover presentation overlay.
 */
export const MatchIntroOverlay: React.FC<Props> = ({ config, timeOfDay, onComplete }) => {
  const language = useGameStore((s) => s.language);
  const [fading, setFading] = useState(false);
  const biome = getBiomeById(config.biome);
  const tod = TOD_BADGE[timeOfDay] ?? TOD_BADGE.day;

  useEffect(() => {
    const tFade = window.setTimeout(() => setFading(true), 1750);
    const tDone = window.setTimeout(() => onComplete(), 2150);
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        onComplete();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(tFade);
      window.clearTimeout(tDone);
      window.removeEventListener('keydown', onKey);
    };
  }, [onComplete]);

  const leftTeam = config.teams[0];
  const rightTeam = config.teams[1];

  return (
    <div
      onClick={onComplete}
      role="dialog"
      aria-label={language === 'en' ? 'Match introduction' : 'Introducción de partida'}
      className={`fixed inset-0 z-40 flex flex-col items-center justify-center bg-slate-950/70 backdrop-blur-[3px] cursor-pointer select-none transition-opacity duration-300 ${
        fading ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="flex items-center gap-2 mb-3">
        <span className="px-3 py-1 rounded-full bg-slate-900/90 border border-slate-600 text-xs font-black uppercase tracking-wider text-yellow-300 shadow">
          🗺️ {biome.name}
        </span>
        <span className={`px-3 py-1 rounded-full border text-xs font-black ${tod.cls}`}>
          {tod.icon} {language === 'en' ? tod.en : tod.es}
        </span>
      </div>

      {leftTeam && rightTeam && (
        <div className="flex items-center gap-5 sm:gap-8 px-6 py-4 rounded-2xl bg-slate-900/85 border-2 border-slate-700 shadow-2xl max-w-[92vw]">
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex items-center -space-x-2">
              {leftTeam.members.slice(0, 4).map((m, idx) => (
                <div
                  key={`${leftTeam.id}-${idx}`}
                  className="w-12 h-12 rounded-xl bg-slate-800/90 border-2 flex items-center justify-center shadow"
                  style={{ borderColor: leftTeam.color }}
                >
                  <WormPreviewCanvas skinId={m.skinId} size={42} />
                </div>
              ))}
            </div>
            <span className="text-sm font-black tracking-wide" style={{ color: leftTeam.color }}>
              {leftTeam.name}
            </span>
          </div>

          <div className="text-3xl sm:text-4xl font-black italic text-transparent bg-clip-text bg-gradient-to-b from-yellow-300 to-orange-500 drop-shadow-[0_3px_0_rgba(0,0,0,0.85)]">
            VS
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <div className="flex items-center -space-x-2">
              {rightTeam.members.slice(0, 4).map((m, idx) => (
                <div
                  key={`${rightTeam.id}-${idx}`}
                  className="w-12 h-12 rounded-xl bg-slate-800/90 border-2 flex items-center justify-center shadow"
                  style={{ borderColor: rightTeam.color }}
                >
                  <WormPreviewCanvas skinId={m.skinId} size={42} />
                </div>
              ))}
            </div>
            <span className="text-sm font-black tracking-wide" style={{ color: rightTeam.color }}>
              {rightTeam.name}
            </span>
          </div>
        </div>
      )}

      <p className="mt-3 text-[0.6875rem] font-bold text-slate-300/85 tracking-wide">
        {language === 'en' ? 'Click or press Space to skip' : 'Haz clic o pulsa Espacio para saltar'}
      </p>
    </div>
  );
};
