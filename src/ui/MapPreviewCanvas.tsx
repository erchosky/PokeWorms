import { memo, useEffect, useRef } from 'react';
import { BiomeId, TopographyId } from '../data/biomes';
import { assetLoader } from '../renderer/AssetLoader';
import { renderMapThumbnail } from '../renderer/TerrainVisuals';

interface MapPreviewCanvasProps {
  biome: BiomeId;
  topography: TopographyId;
  seed: number;
  width?: number;
  height?: number;
  className?: string;
}

export const MapPreviewCanvas = memo(function MapPreviewCanvas({
  biome,
  topography,
  seed,
  width = 240,
  height = 112,
  className = '',
}: MapPreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderMapThumbnail(canvas, biome, topography, seed);
    let debounceId: number | null = null;
    const unsub = assetLoader.subscribeBiome((loadedBiome) => {
      if (loadedBiome !== biome) return;
      if (debounceId !== null) window.clearTimeout(debounceId);
      // Coalesce all 5 biome texture arrivals into ONE single thumbnail repaint!
      debounceId = window.setTimeout(() => {
        debounceId = null;
        if (canvasRef.current) {
          renderMapThumbnail(canvasRef.current, biome, topography, seed);
        }
      }, 150);
    });
    return () => {
      if (debounceId !== null) window.clearTimeout(debounceId);
      unsub();
    };
  }, [biome, topography, seed]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      aria-label={`Vista previa del mapa ${biome}`}
      className={`block rounded-xl border-2 border-slate-950 bg-slate-900 ${className}`}
    />
  );
});
