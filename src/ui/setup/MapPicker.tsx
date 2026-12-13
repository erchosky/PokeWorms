import { memo, useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { BiomeId, BIOMES, TopographyId, TOPOGRAPHIES } from '../../data/biomes';
import { getPublicAssetUrl, panoramaPath } from '../../renderer/AssetLoader';
import { useGameStore } from '../../store/useGameStore';
import { MapPreviewCanvas } from '../MapPreviewCanvas';

interface PendingMap {
  biome?: BiomeId;
  topography?: TopographyId;
}

/**
 * Biome + relief picker of the custom match draft. The pick lights up on the very next frame;
 * the store (and the whole draft screen behind it) only updates once that frame is on screen,
 * so the buttons never wait for the roster, the team cards and the arena backdrop to re-render.
 */
export const MapPicker = memo(function MapPicker() {
  const biome = useGameStore((s) => s.setupConfig.biome);
  const topography = useGameStore((s) => s.setupConfig.topography);
  const seed = useGameStore((s) => s.setupConfig.seed);
  const setBiome = useGameStore((s) => s.setBiome);
  const setTopography = useGameStore((s) => s.setTopography);

  const [pending, setPending] = useState<PendingMap>({});
  const pendingRef = useRef<PendingMap>({});
  const timer = useRef<{ raf?: number; timeout?: number }>({});
  useEffect(
    () => () => {
      if (timer.current.raf !== undefined) cancelAnimationFrame(timer.current.raf);
      window.clearTimeout(timer.current.timeout);
    },
    [],
  );

  const pick = (patch: PendingMap) => {
    pendingRef.current = { ...pendingRef.current, ...patch };
    setPending(pendingRef.current);
    if (timer.current.raf !== undefined || timer.current.timeout !== undefined) return;
    // Commit after the highlighted frame has been painted (rAF → task)
    timer.current.raf = requestAnimationFrame(() => {
      timer.current.raf = undefined;
      timer.current.timeout = window.setTimeout(() => {
        timer.current.timeout = undefined;
        const next = pendingRef.current;
        pendingRef.current = {};
        if (next.biome) setBiome(next.biome);
        if (next.topography) setTopography(next.topography);
        setPending({});
      }, 0);
    });
  };

  const shownBiome = pending.biome ?? biome;
  const shownTopography = pending.topography ?? topography;

  return (
    <>
      {/* Biomes */}
      <div className="grid grid-cols-2 gap-2.5">
        {BIOMES.map((b) => {
          const selected = shownBiome === b.id;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => pick({ biome: b.id })}
              aria-pressed={selected}
              className={`biome-tile text-left p-3 rounded-xl border-2 transition-colors cursor-pointer ${
                selected ? 'border-amber-400 ring-2 ring-amber-400/40' : 'border-slate-700 hover:border-slate-500'
              }`}
              style={{
                backgroundColor: b.skyTop,
                backgroundImage: `linear-gradient(0deg, #04102afc, #04102a9c 50%, transparent 85%), url("${getPublicAssetUrl(panoramaPath(b.id))}")`,
              }}
            >
              {selected && (
                <Check
                  aria-hidden
                  className="absolute top-1 right-1 w-5 h-5 p-0.5 rounded-full bg-amber-300 text-slate-950 stroke-[4]"
                />
              )}
              <span className="biome-name text-white comic-outline-sm block">{b.name}</span>
              <span className="text-[0.6875rem] font-bold text-white/90 drop-shadow block mt-0.5">{b.subtitle}</span>
            </button>
          );
        })}
      </div>

      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="text-xs font-black uppercase tracking-wide text-sky-200">Relieve</h3>
          <span className="text-xs font-bold text-slate-300 tabular-nums">Semilla {seed}</span>
        </div>
        <div className="terrain-options">
          {TOPOGRAPHIES.map((top) => (
            <button
              key={top.id}
              type="button"
              aria-pressed={shownTopography === top.id}
              onClick={() => pick({ topography: top.id })}
              title={top.description}
            >
              <MapPreviewCanvas gallery biome={shownBiome} topography={top.id} seed={seed} width={176} height={78} />
              {top.name}
              {shownTopography === top.id && <Check aria-hidden />}
            </button>
          ))}
        </div>
        <p className="terrain-detail" aria-live="polite">
          {TOPOGRAPHIES.find((t) => t.id === shownTopography)?.description}
        </p>
      </div>
    </>
  );
});
