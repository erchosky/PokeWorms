import React, { useEffect, useState } from 'react';
import { tr } from '../i18n';
import { assetLoader } from '../renderer/AssetLoader';
import { spriteLoader } from '../renderer/SpriteLoader';
import { useGameStore } from '../store/useGameStore';

function computeAssetRatio(): number {
  const s = spriteLoader.getLoadProgress();
  const a = assetLoader.getLoadProgress();
  const total = s.total + a.total;
  const loaded = s.loaded + a.loaded;
  return total > 0 ? Math.min(1, loaded / total) : 1;
}

/**
 * Compact real asset loading progress indicator shown while sprites & biome textures finish decoding.
 */
export const LoadingProgressBar: React.FC = () => {
  const language = useGameStore((s) => s.language);
  const [ratio, setRatio] = useState<number>(() => computeAssetRatio());

  // One interval for the whole load (depending on `ratio` would tear it down and recreate it every tick)
  useEffect(() => {
    if (computeAssetRatio() >= 1) return;
    const id = window.setInterval(() => {
      const next = computeAssetRatio();
      setRatio(next);
      if (next >= 1) window.clearInterval(id);
    }, 140);
    return () => window.clearInterval(id);
  }, []);

  if (ratio >= 0.99) return null;

  const pct = Math.round(ratio * 100);
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className="w-full max-w-xs mx-auto mt-2 px-3 py-1.5 rounded-xl bg-slate-950/90 border border-slate-700/90 space-y-1"
    >
      <div className="flex items-center justify-between text-[0.65rem] font-bold text-slate-300">
        <span>{tr('menu.loadingAssets', language)}</span>
        <span className="tabular-nums text-amber-300">{pct}%</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-[width] duration-150"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};
