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
  const unit = mw / 184;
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
    const mctx = canvasRenderer.minimapTerrainCanvas.getContext('2d');
    if (mctx) {
      // Preserve holes and bridges, but replace noisy full-size textures with a
      // relief tint. The offset silhouette under the terrain traces its rim.
      mctx.save();
      mctx.imageSmoothingQuality = 'medium';
      mctx.globalCompositeOperation = 'copy';
      const terrain = canvasRenderer.terrainVisuals.canvas;
      mctx.drawImage(terrain, 0, -unit, mw, mh);
      mctx.globalCompositeOperation = 'source-in';
      mctx.fillStyle = biome.skyBottom;
      mctx.fillRect(0, 0, mw, mh);
      mctx.globalCompositeOperation = 'source-over';
      mctx.drawImage(terrain, 0, 0, mw, mh);
      mctx.globalCompositeOperation = 'source-atop';
      mctx.globalAlpha = .32;
      mctx.fillStyle = biome.skyBottom;
      mctx.fillRect(0, 0, mw, mh);
      mctx.globalCompositeOperation = 'destination-over';
      mctx.globalAlpha = 1;
      mctx.fillStyle = '#07152c';
      mctx.fillRect(0, 0, mw, mh);
      mctx.restore();
    }
  }

  if (canvasRenderer.minimapTerrainCanvas) {
    ctx.drawImage(canvasRenderer.minimapTerrainCanvas, 0, 0);
  }

  ctx.fillStyle = biome.fluidColor;
  ctx.fillRect(0, engine.waterLevel * sy, mw, mh - engine.waterLevel * sy);

  ctx.fillStyle = biome.fluidSurface;
  ctx.fillRect(0, engine.waterLevel * sy, mw, unit);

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

  // Keep the frame inside the map even at the edge of the world. The
  // markers are drawn last so the frame cannot hide a low-health rival.
  const cam = engine.camera;
  const halfW = cam.viewportWidth * .5 / cam.zoom;
  const halfH = cam.viewportHeight * .5 / cam.zoom;
  const x = Math.max(unit, (cam.x - halfW) * sx);
  const y = Math.max(unit, (cam.y - halfH) * sy);
  const w = Math.min(mw - unit, (cam.x + halfW) * sx) - x;
  const h = Math.min(mh - unit, (cam.y + halfH) * sy) - y;
  ctx.fillStyle = '#030a2066';
  ctx.beginPath();
  ctx.rect(0, 0, mw, mh);
  ctx.rect(x, y, w, h);
  ctx.fill('evenodd');
  ctx.strokeStyle = '#d5f5ff';
  ctx.lineWidth = unit;
  ctx.strokeRect(x, y, w, h);

  for (const c of engine.crates) {
    if (!c.alive) continue;
    ctx.fillStyle = c.kind === 'medkit' ? '#4ADE80' : c.kind === 'mine' ? '#EF4444' : '#FACC15';
    ctx.fillRect(c.x * sx - 2 * unit, c.y * sy - 2 * unit, 4 * unit, 4 * unit);
  }

  for (const worm of engine.worms) {
    if (!worm.alive || worm.hp <= 0 || engine.story?.isBenched(worm.id)) continue;
    const active = worm.id === engine.activeWormId;
    ctx.fillStyle = canvasRenderer.teamColorMap.get(worm.teamId) ?? '#FFFFFF';
    ctx.strokeStyle = active ? '#ffe255' : '#03091d';
    ctx.lineWidth = (active ? 1.6 : 1) * unit;
    ctx.beginPath();
    ctx.arc(worm.x * sx, worm.y * sy, (active ? 4 : 2.8) * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}
