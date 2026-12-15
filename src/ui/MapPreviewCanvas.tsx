import { memo, useEffect, useRef } from 'react';
import { BiomeId, getBiomeById, TopographyId, TOPOGRAPHIES } from '../data/biomes';
import { assetLoader } from '../renderer/AssetLoader';
import { renderMapThumbnail } from '../renderer/TerrainVisuals';
import { useGameStore } from '../store/useGameStore';

// Scrolling the draft into view can reveal six maps at once. Paint at most
// one per frame and discard queued generations if the seed changes meanwhile.
const pending = new Set<() => void>();
let frame: number | undefined;
function paintNext() {
  frame = undefined;
  const job = pending.values().next().value;
  if (!job) return;
  pending.delete(job);
  job();
  if (pending.size) frame = requestAnimationFrame(paintNext);
}
function enqueue(job: () => void) {
  pending.add(job);
  if (frame === undefined) frame = requestAnimationFrame(paintNext);
}

// Single shared IntersectionObserver across all MapPreviewCanvas tiles
const mapVisCallbacks = new WeakMap<Element, (visible: boolean) => void>();
let sharedMapObserver: IntersectionObserver | null = null;
function observeMapTile(el: Element, cb: (visible: boolean) => void): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    cb(true);
    return () => {};
  }
  if (!sharedMapObserver) {
    sharedMapObserver = new IntersectionObserver(
      (entries) => {
        for (let i = 0; i < entries.length; i++) {
          mapVisCallbacks.get(entries[i].target)?.(entries[i].isIntersecting);
        }
      },
      { rootMargin: '100px' },
    );
  }
  mapVisCallbacks.set(el, cb);
  sharedMapObserver.observe(el);
  return () => {
    mapVisCallbacks.delete(el);
    sharedMapObserver?.unobserve(el);
  };
}

interface MapPreviewCanvasProps {
  biome: BiomeId;
  topography: TopographyId;
  seed: number;
  width?: number;
  height?: number;
  className?: string;
  gallery?: boolean;
}

export const MapPreviewCanvas = memo(function MapPreviewCanvas({
  biome,
  topography,
  seed,
  width = 240,
  height = 112,
  className = '',
  gallery = false,
}: MapPreviewCanvasProps) {
  const density = useGameStore((s) => (s.particleQuality === 'ultra' ? 2 : 1));
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let dirty = true;
    let visible = !gallery || typeof IntersectionObserver === 'undefined';
    let debounce: number | undefined;
    const paint = () => {
      if (!visible || !dirty) return;
      renderMapThumbnail(canvas, biome, topography, seed);
      dirty = false;
    };
    const unobserve = gallery
      ? observeMapTile(canvas, (isVisible) => {
          visible = isVisible;
          if (visible && dirty) enqueue(paint);
        })
      : null;
    if (visible) enqueue(paint);

    const unsub = assetLoader.subscribeBiome((id) => {
      if (id !== biome) return;
      window.clearTimeout(debounce);
      debounce = window.setTimeout(() => {
        dirty = true;
        if (visible) enqueue(paint);
      }, 120);
    });
    return () => {
      window.clearTimeout(debounce);
      pending.delete(paint);
      unobserve?.();
      unsub();
    };
  }, [biome, topography, seed, width, height, density, gallery]);

  return (
    <canvas
      ref={canvasRef}
      width={width * density}
      height={height * density}
      aria-hidden={gallery || undefined}
      aria-label={gallery ? undefined : `${getBiomeById(biome).name} · ${TOPOGRAPHIES.find((t) => t.id === topography)?.name}`}
      className={`block rounded-xl border-2 border-slate-950 bg-slate-900 ${className}`}
    />
  );
});
