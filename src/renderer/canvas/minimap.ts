import { getBiomeById } from '../../data/biomes';
import { GameEngine } from '../../engine/GameEngine';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../../engine/types';
import type { CanvasRenderer } from '../CanvasRenderer';

export function renderMinimap(
  canvasRenderer: CanvasRenderer,
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
): void {
  const mw = ctx.canvas.width;
  const mh = ctx.canvas.height;
  const sx = mw / WORLD_WIDTH;
  const sy = mh / WORLD_HEIGHT;
  const biome = getBiomeById(engine.config.biome);

  // Cache downscaled minimap terrain — NEVER reassign canvas.width/height when unchanged (avoids GPU realloc per carve!)
  const dimsChanged = !canvasRenderer.minimapTerrainCanvas || canvasRenderer.minimapW !== mw || canvasRenderer.minimapH !== mh;
  if (dimsChanged || canvasRenderer.minimapTerrainVersion !== canvasRenderer.terrainVisuals.visualVersion) {
    if (!canvasRenderer.minimapTerrainCanvas) {
      canvasRenderer.minimapTerrainCanvas = document.createElement('canvas');
    }
    if (dimsChanged) {
      canvasRenderer.minimapTerrainCanvas.width = mw;
      canvasRenderer.minimapTerrainCanvas.height = mh;
      canvasRenderer.minimapW = mw;
      canvasRenderer.minimapH = mh;
    }
    canvasRenderer.minimapTerrainVersion = canvasRenderer.terrainVisuals.visualVersion;
    const mctx = canvasRenderer.minimapTerrainCanvas.getContext('2d', { alpha: false });
    if (mctx) {
      mctx.fillStyle = '#0F172A';
      mctx.fillRect(0, 0, mw, mh);
      mctx.drawImage(canvasRenderer.terrainVisuals.canvas, 0, 0, mw, mh);
    }
  }

  if (canvasRenderer.minimapTerrainCanvas) {
    ctx.drawImage(canvasRenderer.minimapTerrainCanvas, 0, 0);
  }

  ctx.fillStyle = biome.fluidColor;
  ctx.fillRect(0, engine.waterLevel * sy, mw, mh - engine.waterLevel * sy);

  if (engine.fallingChunks.length > 0) {
    ctx.fillStyle = biome.soilBase;
    for (let i = 0; i < engine.fallingChunks.length; i++) {
      const fc = engine.fallingChunks[i];
      ctx.fillRect(
        fc.x * sx,
        fc.y * sy,
        Math.max(2, fc.width * sx),
        Math.max(2, fc.height * sy),
      );
    }
  }

  for (let i = 0; i < engine.crates.length; i++) {
    const c = engine.crates[i];
    if (!c.alive) continue;
    ctx.fillStyle =
      c.kind === 'medkit' ? '#4ADE80' : c.kind === 'ammo' ? '#FACC15' : '#EF4444';
    ctx.fillRect(c.x * sx - 2, c.y * sy - 2, 4, 4);
  }

  for (let i = 0; i < engine.worms.length; i++) {
    const w = engine.worms[i];
    if (!w.alive) continue;
    const isActive = w.id === engine.activeWormId;
    ctx.fillStyle = canvasRenderer.teamColorMap.get(w.teamId) ?? '#FFFFFF';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(w.x * sx, w.y * sy, isActive ? 4 : 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const cam = engine.camera;
  const viewW = (cam.viewportWidth / cam.zoom) * sx;
  const viewH = (cam.viewportHeight / cam.zoom) * sy;
  const viewX = cam.x * sx - viewW * 0.5;
  const viewY = cam.y * sy - viewH * 0.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(viewX, viewY, viewW, viewH);
}
