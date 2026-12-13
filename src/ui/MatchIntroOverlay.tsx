import React, { useEffect, useState } from 'react';
import { getBiomeById } from '../data/biomes';
import { MatchConfig, TimeOfDay } from '../engine/types';
import { getPublicAssetUrl, panoramaPath } from '../renderer/AssetLoader';
import { useGameStore } from '../store/useGameStore';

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
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape' || e.code === 'NumpadEnter') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) onComplete();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(tFade);
      window.clearTimeout(tDone);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onComplete]);

  return (
    <div
      onClick={onComplete}
      role="dialog"
      aria-label={language === 'en' ? 'Match introduction' : 'Introducción de partida'}
      style={{ backgroundImage: `linear-gradient(#07143280, #061331bb), url("${getPublicAssetUrl(panoramaPath(biome.id))}")` }}
      className={`fixed inset-0 z-[41] bg-center bg-cover flex flex-col items-center justify-center bg-slate-950 cursor-pointer select-none transition-opacity duration-300 ${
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

      <div className="versus" data-count={config.teams.length}>
        {config.teams.map((team) => (
          <div
            className="versus-team"
            key={team.id}
            style={{ backgroundImage: `linear-gradient(150deg, ${team.color}, #0a163a 95%)` }}
          >
            <div className="versus-lineup">
              {team.members.map((member, index) => (
                <img
                  key={index}
                  alt={member.name}
                  src={`${import.meta.env.BASE_URL}sprites/worms/${member.skinId}.webp`}
                />
              ))}
            </div>
            <strong>{team.name}</strong>
          </div>
        ))}
        <span className="versus-title">VS</span>
      </div>

      <p className="mt-3 rounded-full px-3 py-1 text-xs font-bold text-white bg-slate-950/80 tracking-wide">
        {language === 'en' ? 'Click or press Space to skip' : 'Haz clic o pulsa Espacio para saltar'}
      </p>
    </div>
  );
};
