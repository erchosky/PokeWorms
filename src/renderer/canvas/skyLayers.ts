import { UltraScene } from './ultraScene';
import { paintLandmarks } from './landscape';
import { BiomeDef } from '../../data/biomes';
import { TimeOfDay } from '../../engine/types';
import { assetLoader } from '../AssetLoader';
import type { CanvasRenderer } from '../CanvasRenderer';

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dw: number,
  dh: number,
): void {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (sw <= 0 || sh <= 0) return;
  // Keep the distant skyline in view even on ultra-wide displays.
  const scale = Math.max(Math.min(dw / sw, dh / sh * 1.18), dh / sh);
  const w = Math.max(dw, sw * scale);
  const h = sh * scale;
  const ox = (dw - w) * 0.64;
  const oy = (dh - h) * 0.5;
  ctx.drawImage(img, ox, oy, w, h);
}

function applyHillTimeTint(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeOfDay: TimeOfDay,
): void {
  if (timeOfDay === 'day') return;
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle =
    timeOfDay === 'night'
      ? 'rgba(15, 23, 58, 0.44)'
      : 'rgba(190, 68, 92, 0.24)';
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

// The brightest part of the distant plane sits behind the battlefield.
// Keep the recesses of the skyline coloured, especially in the two dark maps.
// All gradients and shafts are baked on a resize, time or biome change only.
function lightPanorama(ctx: CanvasRenderingContext2D, biome: BiomeDef, time: TimeOfDay, w: number, h: number) {
  const warmth = biome.id === 'cinnabar_volcano' ? '#ffa353'
    : biome.id === 'lavender_tower' ? '#cb92ff'
      : biome.id === 'cerulean_caverns' ? '#54dfff'
        : time === 'dawn' ? '#ffbd79' : time === 'night' ? '#7cb5ff' : '#fff3cd';
  ctx.save();
  ctx.scale(w, h);
  const horizon = ctx.createLinearGradient(0, 0, 0, 1);
  horizon.addColorStop(0, '#0f164b42');
  horizon.addColorStop(.31, warmth + '03');
  horizon.addColorStop(.57, warmth + (time === 'night' ? '42' : '33'));
  horizon.addColorStop(.74, warmth + '00');
  horizon.addColorStop(1, '#08164065');
  ctx.fillStyle = horizon;
  ctx.fillRect(0, 0, 1, 1);
  if (biome.celestialType !== 'sun' || time === 'night') {
    // Coloured light catches the mist behind the cliff faces. Use an
    // asymmetric pool, away from the sprites, rather than a full-screen wash.
    const x = biome.isLavaLike ? .87 : .33;
    const plume = ctx.createRadialGradient(x, .41, 0, x, .46, .42);
    plume.addColorStop(0, warmth + '36');
    plume.addColorStop(1, warmth + '00');
    ctx.fillStyle = plume;
    ctx.fillRect(0, 0, 1, 1);
  }
  ctx.restore();
}

function paintSun(ctx: CanvasRenderingContext2D, width: number, height: number, dawn: boolean) {
  ctx.save();
  const x = width * .345, y = height * (dawn ? .34 : .235);
  const radius = Math.max(19, Math.min(46, height * .043));
  ctx.translate(x, y);
  const warmth = dawn ? '#ffac50' : '#ffeb9a';
  // A soft corona cuts into the blue instead of turning green at the rim.
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 6);
  halo.addColorStop(0, '#fffdf8');
  halo.addColorStop(.16, '#fffdec');
  halo.addColorStop(.2, warmth + 'bf');
  halo.addColorStop(.35, '#fff4d575');
  halo.addColorStop(1, '#fff4d500');
  ctx.fillStyle = halo;
  ctx.fillRect(-radius * 6, -radius * 6, radius * 12, radius * 12);
  ctx.globalCompositeOperation = 'screen';
  for (const [direction, spread] of [[-.73,.07],[-.50,.19],[-.29,.033],[.09,.076],[.44,.17],[.72,.05]]) {
    ctx.save();
    ctx.transform(1, 0, direction, 1, 0, 0);
    const shafts = ctx.createLinearGradient(0, radius, 0, height * .6);
    shafts.addColorStop(0, '#ffefce51');
    shafts.addColorStop(.4, '#ffdba61c');
    shafts.addColorStop(1, '#ffdba600');
    ctx.fillStyle = shafts;
    ctx.beginPath();
    ctx.moveTo(-radius * .25, 0);
    ctx.lineTo(-height * spread, height);
    ctx.lineTo(height * spread * .42, height);
    ctx.lineTo(radius * .2, 0);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#fffde8';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Cast the light from the upper left, matching the character key. Baked once
// into the panorama, including the penumbra, crater rims and high cloud trails.
function paintMoon(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.save();
  ctx.translate(width * .34, height * .25);
  const scale = Math.min(1.45, Math.max(.69, height / 720));
  ctx.scale(scale, scale);
  const glow = ctx.createRadialGradient(0, 0, 33, 0, 0, 130);
  glow.addColorStop(0, '#d2f3ffac');
  glow.addColorStop(.24, '#85c6ff4b');
  glow.addColorStop(1, '#829eff00');
  ctx.fillStyle = glow;
  ctx.fillRect(-130, -130, 260, 260);
  const disc = ctx.createRadialGradient(-15, -19, 6, -7, -9, 47);
  disc.addColorStop(0, '#fffef3');
  disc.addColorStop(.72, '#d9f3ff');
  disc.addColorStop(1, '#7fa4ec');
  ctx.beginPath();
  ctx.arc(0, 0, 36, 0, Math.PI * 2);
  ctx.fillStyle = disc;
  ctx.fill();
  ctx.strokeStyle = '#faffffdd';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  for (const [x, y, r] of [[-19,-8,6],[-9,-13,3],[-16,4,2],[6,19,8],[17,12,5],[21,4,2],[7,-23,3],[-21,17,4]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, r * .8, r, -.65, 0, Math.PI * 2);
    ctx.fillStyle = '#7d93cd47';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, y, r * .8, r, -.65, .48, 2.48);
    ctx.strokeStyle = '#fffefa9e';
    ctx.stroke();
  }
  ctx.fillStyle = '#b7d4ff94';
  ctx.fill(new Path2D('M-87 16 Q-67 13 -61 14 Q-48 5 -33 15 L2 17 Q-32 19 -87 16 M4 24 Q26 20 34 21 Q48 13 65 21 L98 22 Q45 27 4 24'));
  ctx.restore();
}

export function ensureCachedSkyAndHills(
  canvasRenderer: CanvasRenderer,
  vw: number,
  vh: number,
  biome: BiomeDef,
  dpr: number = 1,
  timeOfDay: TimeOfDay = 'day',
  /** Ultra's compositor casts its own shafts: baking the Canvas ones too veiled the picture. */
  bakeShafts: boolean = true,
): void {
  // Bucket sky dimensions to 64px increments so dragging window edges doesn't rebake every resize pixel!
  const rw = Math.max(128, Math.ceil(vw / 64) * 64);
  const rh = Math.max(128, Math.ceil(vh / 64) * 64);
  const minSkyDpr = canvasRenderer.particles.graphicsQuality === 'low' ? 0.75 : 1;
  const effDpr = Math.max(minSkyDpr, Math.min(2, dpr));

  const skyImg = assetLoader.getBiomeBackgroundLayer(biome.id, 'sky');
  const hasSkyImg = skyImg !== null;
  const ultra = bakeShafts && canvasRenderer.particles.graphicsQuality === 'ultra';

  if (
    !canvasRenderer.bgCanvas ||
    canvasRenderer.bgUltra !== ultra ||
    canvasRenderer.bgBiomeId !== biome.id ||
    canvasRenderer.bgTimeOfDay !== timeOfDay ||
    canvasRenderer.bgWidth !== rw ||
    canvasRenderer.bgHeight !== rh ||
    canvasRenderer.bgHasSkySprite !== hasSkyImg ||
    Math.abs(canvasRenderer.bgDpr - effDpr) > 0.25
  ) {
    if (!canvasRenderer.bgCanvas) canvasRenderer.bgCanvas = document.createElement('canvas');
    canvasRenderer.bgCanvas.width = Math.round(rw * effDpr);
    canvasRenderer.bgCanvas.height = Math.round(rh * effDpr);
    canvasRenderer.bgUltra = ultra;
    canvasRenderer.bgBiomeId = biome.id;
    canvasRenderer.bgTimeOfDay = timeOfDay;
    canvasRenderer.bgWidth = rw;
    canvasRenderer.bgHeight = rh;
    canvasRenderer.bgDpr = effDpr;
    canvasRenderer.bgHasSkySprite = hasSkyImg;
    canvasRenderer.skyVersion++;
    const bctx = canvasRenderer.bgCanvas.getContext('2d');
    if (bctx) {
      bctx.setTransform(effDpr, 0, 0, effDpr, 0, 0);
      bctx.imageSmoothingEnabled = true;
      bctx.imageSmoothingQuality = 'high';

      if (skyImg) {
        drawImageCover(bctx, skyImg, rw, rh);
        // Keep the landscape quieter than the playable silhouettes.
        const haze = bctx.createLinearGradient(0, 0, 0, rh);
        haze.addColorStop(0, '#08144c30');
        haze.addColorStop(0.52, timeOfDay === 'night' ? '#6359aa30' : '#f5faff35');
        haze.addColorStop(1, '#13205455');
        bctx.fillStyle = haze;
        bctx.fillRect(0, 0, rw, rh);
        if (timeOfDay === 'night') {
          const nightOverlay = bctx.createLinearGradient(0, 0, 0, rh);
          if (biome.id === 'cerulean_caverns') {
            // Subterranean cave: deepen ambient cavern blue slightly instead of outdoor night sky.
            nightOverlay.addColorStop(0, 'rgba(2, 6, 23, 0.28)');
            nightOverlay.addColorStop(1, 'rgba(15, 23, 62, 0.22)');
          } else {
            nightOverlay.addColorStop(0, 'rgba(7, 11, 34, 0.62)');
            nightOverlay.addColorStop(1, 'rgba(30, 27, 75, 0.48)');
          }
          bctx.fillStyle = nightOverlay;
          bctx.fillRect(0, 0, rw, rh);
        } else if (timeOfDay === 'dawn' && biome.id !== 'cerulean_caverns') {
          const dawnOverlay = bctx.createLinearGradient(0, 0, 0, rh);
          dawnOverlay.addColorStop(0, 'rgba(49, 46, 129, 0.34)');
          dawnOverlay.addColorStop(0.55, 'rgba(219, 39, 119, 0.24)');
          dawnOverlay.addColorStop(1, 'rgba(251, 146, 60, 0.34)');
          bctx.fillStyle = dawnOverlay;
          bctx.fillRect(0, 0, rw, rh);
        }
      } else {
        const skyGrad = bctx.createLinearGradient(0, 0, 0, rh);
        if (timeOfDay === 'night') {
          skyGrad.addColorStop(0, '#070B1E');
          skyGrad.addColorStop(1, '#1E1B4B');
        } else if (timeOfDay === 'dawn') {
          skyGrad.addColorStop(0, '#312E81');
          skyGrad.addColorStop(0.55, '#DB2777');
          skyGrad.addColorStop(1, '#FB923C');
        } else {
          skyGrad.addColorStop(0, biome.skyTop);
          skyGrad.addColorStop(1, biome.skyBottom);
        }
        bctx.fillStyle = skyGrad;
        bctx.fillRect(0, 0, rw, rh);
      }

      lightPanorama(bctx, biome, timeOfDay, rw, rh);
      if (ultra) UltraScene.bakeSky(bctx, biome.id, timeOfDay, rw, rh);
      // Never paint outdoor stars onto an enclosed cave roof or thick volcanic ash plume.
      if (timeOfDay === 'night' && biome.id !== 'cerulean_caverns' && biome.id !== 'cinnabar_volcano') {
        bctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
        for (let s = 0; s < 55; s++) {
          const sx = (s * 193 + 37) % rw;
          const sy = (s * 89 + 19) % Math.round(rh * 0.62);
          const sr = s % 3 === 0 ? 1.8 : 1.1;
          bctx.fillRect(sx, sy, sr, sr);
        }
      }

      if (biome.celestialType === 'sun' && timeOfDay !== 'night') {
        paintSun(bctx, rw, rh, timeOfDay === 'dawn');
      } else if (biome.celestialType === 'moon' || biome.celestialType === 'sun') {
        paintMoon(bctx, rw, rh);
      } else if (biome.celestialType === 'smoke_glow' && !hasSkyImg) {
        const glow = bctx.createRadialGradient(rw * 0.5, rh * 0.75, 30, rw * 0.5, rh * 0.75, rw * 0.6);
        glow.addColorStop(0, 'rgba(251, 146, 60, 0.35)');
        glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
        bctx.fillStyle = glow;
        bctx.fillRect(0, 0, rw, rh);
      }
    }
  }

  // Keep atmospheric depth parallax bands even when a panorama skyImg is present,
  // so every biome preserves genuine multi-speed parallax depth instead of a single flat image.
  const panoramaMode = Boolean(skyImg);

  // Parallax hill bands (~48% of screen height, bucketed to 64px)
  const targetBandH = Math.max(224, Math.ceil((rh * 0.48) / 64) * 64);
  const farImg = assetLoader.getBiomeBackgroundLayer(biome.id, 'hills_far');
  const midImg = assetLoader.getBiomeBackgroundLayer(biome.id, 'hills_mid');
  const hasFarImg = farImg !== null;
  const hasMidImg = midImg !== null;

  if (
    !canvasRenderer.midHillCanvas ||
    canvasRenderer.hillPanorama !== panoramaMode ||
    canvasRenderer.hillBiomeId !== biome.id ||
    canvasRenderer.hillBandH !== targetBandH ||
    canvasRenderer.hillHasFarSprite !== hasFarImg ||
    canvasRenderer.hillHasMidSprite !== hasMidImg ||
    canvasRenderer.hillTimeOfDay !== timeOfDay
  ) {
    canvasRenderer.hillPanorama = panoramaMode;
    canvasRenderer.hillBiomeId = biome.id;
    canvasRenderer.hillBandH = targetBandH;
    canvasRenderer.hillHasFarSprite = hasFarImg;
    canvasRenderer.hillHasMidSprite = hasMidImg;
    canvasRenderer.hillTimeOfDay = timeOfDay;

    const lift = Math.round(targetBandH * 0.58);
    const startBand = (c: HTMLCanvasElement, far: boolean) => {
      c.height = targetBandH + (far ? lift : 0);
      const g = c.getContext('2d');
      if (g && far) {
        paintLandmarks(g, biome, c.width, c.height, timeOfDay);
        g.translate(0, lift);
      }
      return g;
    };

    const bakeProceduralHill = (baseY: number, amp: number, cycles: number, color: string, alpha: number) => {
      const stripW = 2048;
      const c = document.createElement('canvas');
      c.width = stripW;
      const hctx = startBand(c, cycles === 2);
      if (!hctx) return c;
      hctx.globalAlpha = alpha;
      hctx.fillStyle = color;
      hctx.beginPath();
      hctx.moveTo(0, targetBandH);
      for (let x = 0; x <= stripW; x += 8) {
        const theta = (x / stripW) * Math.PI * 2 * cycles;
        // Integer harmonics meet seamlessly at the wrap point, even when scrolling backwards.
        const ridge = Math.sin(theta) + Math.cos(theta * 2) * 0.35
          + Math.sin(theta * 5 + cycles) * 0.17 + Math.cos(theta * 13) * 0.06;
        const y = baseY + ridge * amp;
        hctx.lineTo(x, y);
      }
      hctx.lineTo(stripW, targetBandH);
      hctx.closePath();
      hctx.fill();
      hctx.globalAlpha = 1;
      hctx.resetTransform();
      applyHillTimeTint(hctx, stripW, c.height, timeOfDay);
      return c;
    };

    const bakeSpriteHill = (img: HTMLImageElement, alpha: number, yLiftPx: number) => {
      const aspect = (img.naturalWidth || 2048) / Math.max(1, img.naturalHeight || 512);
      // Scale preserving exact 4:1 aspect ratio so trees, tombstones & stalagmites never squash or stretch
      const drawH = Math.round(targetBandH * 0.96);
      const stripW = Math.max(1024, Math.round(drawH * aspect));
      const c = document.createElement('canvas');
      // Dense screens get the strip at up to the sprite's own resolution instead of a 1x enlargement
      const sharp = yLiftPx > 0 ? 1 : Math.max(1, Math.min(effDpr, (img.naturalHeight || 512) / drawH));
      c.width = Math.round(stripW * sharp);
      if (sharp > 1) {
        c.height = Math.round(targetBandH * sharp);
        canvasRenderer.hillScale = c.width / stripW;
      }
      const hctx = sharp > 1 ? c.getContext('2d') : startBand(c, yLiftPx > 0);
      if (!hctx) return c;
      if (sharp > 1) hctx.scale(c.width / stripW, c.height / targetBandH);
      hctx.imageSmoothingEnabled = true;
      hctx.imageSmoothingQuality = 'high';
      hctx.globalAlpha = alpha;
      const drawY = targetBandH - drawH - yLiftPx;
      hctx.drawImage(img, 0, drawY, stripW, drawH);
      // If lifted slightly upward (far layer), extend bottom pixels cleanly so no gap shows under the strip
      if (yLiftPx > 0) {
        hctx.drawImage(
          img,
          0,
          Math.max(0, (img.naturalHeight || 512) - 4),
          img.naturalWidth || 2048,
          4,
          0,
          targetBandH - yLiftPx,
          stripW,
          yLiftPx + 2,
        );
      }
      hctx.globalAlpha = 1;
      hctx.resetTransform();
      applyHillTimeTint(hctx, c.width, c.height, timeOfDay);
      return c;
    };

    // The painted panorama already has its own mountains, towers and waterfalls. The flat vector
    // landmarks and the far strip showed through it half transparent, so they only stand in for
    // a panorama that has not loaded.
    canvasRenderer.hillScale = 1;
    canvasRenderer.farHillCanvas = panoramaMode ? null : farImg
      ? bakeSpriteHill(farImg, 0.88, Math.round(targetBandH * 0.08))
      : bakeProceduralHill(targetBandH * 0.36, 54, 2, biome.farHillsColor, 0.55);

    canvasRenderer.midHillCanvas = midImg
      ? bakeSpriteHill(midImg, panoramaMode ? 0.56 : 0.96, 0)
      : bakeProceduralHill(targetBandH * 0.62, 40, 3, biome.midHillsColor, panoramaMode ? 0.42 : 0.72);
  }
}

export function drawTiledStrip(
  ctx: CanvasRenderingContext2D,
  strip: HTMLCanvasElement | null,
  vw: number,
  topY: number,
  scrollX: number,
  scale: number = 1,
  dpr: number = 1,
): void {
  if (!strip) return;
  const sw = strip.width / scale;
  const offset = ((scrollX % sw) + sw) % sw;
  // Tiles meet on whole device pixels: a fractional edge left a hairline between them
  const snap = (x: number) => Math.round(x * dpr) / dpr;
  for (let i = 0; i * sw - offset < vw; i++) {
    const left = snap(i * sw - offset);
    ctx.drawImage(strip, left, topY, snap((i + 1) * sw - offset) - left, strip.height / scale);
  }
}

let auroraSprite: HTMLCanvasElement | null = null;

/** One soft curtain: vertical rays of uneven height that fade at both ends. Baked once. */
function auroraCurtain(): HTMLCanvasElement {
  if (auroraSprite) return auroraSprite;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  for (let x = 0; x < 512; x += 2) {
    const a = (x / 512) * Math.PI * 2;
    // Whole harmonics, so the curtain wraps without a seam
    const lift = Math.sin(a) * 12 + Math.sin(a * 2 + 1.3) * 7;
    const glow = 0.5 + 0.28 * Math.sin(a * 3 + 0.6) + 0.22 * Math.sin(a * 11 + 2);
    const ray = g.createLinearGradient(0, 6 + lift, 0, 104 + lift);
    ray.addColorStop(0, 'rgba(150, 130, 255, 0)');
    ray.addColorStop(0.55, `rgba(120, 190, 240, ${(0.2 * glow).toFixed(3)})`);
    ray.addColorStop(0.82, `rgba(94, 240, 200, ${(0.44 * glow).toFixed(3)})`);
    ray.addColorStop(1, 'rgba(94, 240, 200, 0)');
    g.fillStyle = ray;
    g.fillRect(x, 0, 2, 128);
  }
  auroraSprite = c;
  return c;
}

/** Light drifting over the painted aurora. Its hard lower edge used to cut the sky in bands. */
export function drawAurora(ctx: CanvasRenderingContext2D, vw: number, vh: number, t: number): void {
  const curtain = auroraCurtain();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.imageSmoothingQuality = 'low';
  for (let band = 0; band < 2; band++) {
    const w = vw * (band ? 1.5 : 1.15);
    const x = -(((t * (band ? 9 : 14)) % w) + w) % w;
    ctx.globalAlpha = (band ? 0.34 : 0.46) * (0.8 + 0.2 * Math.sin(t * 0.6 + band * 2));
    for (let left = x; left < vw; left += w) {
      ctx.drawImage(curtain, left, vh * (band ? 0.07 : -0.02), w + 1, vh * 0.4);
    }
  }
  ctx.restore();
}
