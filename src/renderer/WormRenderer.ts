import { characterLight, type CharacterFlash, type CharacterPass } from './characterLight';
import type { BiomeId } from '../data/biomes';
import type { TimeOfDay } from '../engine/types';
import { characterMotion, drawCharacterEyes, drawSignature, paintCharacter, paintFlash } from './characterRig';
import { finishedObject } from './spriteFinish';
import { getHeldItemById, HeldItemId } from '../data/heldItems';
import { getSkinById, PokemonSkinId } from '../data/pokemonSkins';
import { SpeechBubbleEntity, WormEntity } from '../engine/types';
import { assetLoader } from './AssetLoader';
import { spriteLoader } from './SpriteLoader';
import { computeProceduralPose, type ProceduralPose } from './wormAnimation';
import {
  getOrBakeEffBadge,
  getOrBakeOverhead,
  getOrBakeSpeechBubble,
  getOrBakeTombstone,
  type TombstoneStyle,
} from './wormUiBitmaps';

export type { TombstoneStyle } from './wormUiBitmaps';

export interface WormDrawOptions {
  x: number;
  y: number;
  facing: 1 | -1;
  aimAngle: number;
  skinId: PokemonSkinId;
  animState: WormEntity['animState'];
  walkCycle: number;
  slopeAngle: number;
  hp: number;
  maxHp: number;
  displayHp?: number;
  recentDamageTaken?: number;
  shieldActive?: boolean;
  isCharging: boolean;
  airSpinAngle: number;
  hurtTimer?: number;
  skidding?: boolean;
  tumbling?: boolean;
  motionFps?: number;
  dyingPhase?: 'none' | 'countdown';
  dyingTimer?: number;
  status?: WormEntity['status'];
  time: number;
  scale?: number;
  teamColor?: string;
  name?: string;
  ownerName?: string;
  /** Colour of the owner's online rank (Silver or above), drawn as a medal on the name plate. */
  rankColor?: string;
  botControlled?: boolean;
  disconnected?: boolean;
  showOverhead?: boolean;
  isActive?: boolean;
  evolved?: boolean;
  stamina?: number;
  maxStamina?: number;
  heldItem?: HeldItemId;
  heldItemUsed?: boolean;
  hasGrudge?: boolean;
  aimedAt?: boolean;
  effectivenessHint?: { label: string; color: string; highlight: boolean } | null;
  teamShape?: '▲' | '●' | '■' | '◆';
  /** Extra size for the name/HP plate and turn arrow, so they stay readable on any screen. */
  overheadScale?: number;
  /** Horizontal camera limits and the plate footprint for floating text, in world px. */
  viewLeft?: number;
  viewRight?: number;
  reservePlate?: (left: number, top: number, right: number, bottom: number) => void;
  /** Stable id enabling the procedural animation layer (landing squash, recoil, turn, idle quirks). */
  wormId?: string;
  chargeRatio?: number;
  grounded?: boolean;
  vx?: number;
  vy?: number;
  /** Shiny (variocolor) palette: cosmetic only, earned through creature mastery. */
  shiny?: boolean;
  hdSprite?: HTMLCanvasElement;
  biome?: BiomeId;
  daylight?: TimeOfDay;
  flashes?: readonly CharacterFlash[];
  shader?: CharacterPass;
  /** When true, the unified GPU scene already rendered the body/shadow/aura; draw only crisp overlays & eyes/visors. */
  skipBody?: boolean;
}

const OUTLINE = '#141416';
const BASE_SPRITE_DRAW_SIZE = 49;

/** Side of the body picture in world pixels, before the story scale. Shared by Canvas and Ultra. */
export function wormBodySize(skinId: PokemonSkinId, inMatch: boolean): number {
  return BASE_SPRITE_DRAW_SIZE * (inMatch ? 1.15 : 1) * (skinId === 'snorworm' ? 1.08 : 1);
}
// Contact line in the original illustration, measured on the 128 px bake.
// Most skins have a five-pixel transparent gutter. Ludicoworm has 23 px.
const footLine: Partial<Record<PokemonSkinId, number>> = {
  ludicoworm: 105 / 128,
  gloomworm: 120 / 128,
};

let contactShadowSprite: HTMLCanvasElement | null | undefined;
function getContactShadowSprite(): HTMLCanvasElement | null {
  if (contactShadowSprite !== undefined) return contactShadowSprite;
  if (typeof document === 'undefined') {
    contactShadowSprite = null;
    return null;
  }
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (!g) {
    contactShadowSprite = null;
    return null;
  }
  const shade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  shade.addColorStop(0, '#070820c4');
  shade.addColorStop(.52, '#0f123482');
  shade.addColorStop(1, '#10102e00');
  g.fillStyle = shade;
  g.fillRect(0, 0, 64, 64);
  contactShadowSprite = c;
  return c;
}

export function drawContactShadow(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const sprite = getContactShadowSprite();
  if (sprite) {
    ctx.drawImage(sprite, x - w, y - h, w * 2, h * 2);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w, h);
  const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shade.addColorStop(0, '#070820c4');
  shade.addColorStop(.52, '#0f123482');
  shade.addColorStop(1, '#10102e00');
  ctx.fillStyle = shade;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

// Draw in terrain space so the dust follows the slope without stretching with the body.
function drawFootDust(ctx: CanvasRenderingContext2D, opts: WormDrawOptions, pose: ProceduralPose) {
  const impact = pose.landing;
  if (!impact && !pose.stride) return;
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.fillStyle = '#fff2ca';
  const alpha = ctx.globalAlpha;
  for (let i = 0; i < (impact ? 6 : 3); i++) {
    const age = impact ? impact.age : (opts.walkCycle / Math.PI / 2 + i / 3) % 1;
    const strength = impact ? impact.strength : pose.stride ?? 0;
    const side = impact && i % 2 ? 1 : -1;
    const x = side * (14 + age * (impact ? 22 : 14) * (.7 + (i % 3) * .17));
    const y = 13 - Math.sin(age * 2.4) * (2 + (i % 3) * 2) * strength;
    const r = (impact ? 3.4 : 2.1) * (1 - age * .8);
    ctx.globalAlpha = alpha * strength * (impact ? .85 : .55) * Math.sin(age * Math.PI);
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.4, r, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export class WormRenderer {
  /** Two tiny twinkling stars around a shiny worm (cheap: a few paths, no allocations). */
  static drawShinySparkles(ctx: CanvasRenderingContext2D, t: number, seedKey: string): void {
    let seed = 0;
    for (let i = 0; i < seedKey.length; i++) seed = (seed * 33 + seedKey.charCodeAt(i)) % 997;
    const prevAlpha = ctx.globalAlpha;
    ctx.fillStyle = '#FFF7C2';
    for (let k = 0; k < 2; k++) {
      const phase = (t * 0.9 + seed * 0.013 + k * 0.5) % 1;
      const a = Math.sin(phase * Math.PI);
      if (a < 0.15) continue;
      const ang = seed + k * 2.4 + Math.floor(t * 0.9 + k * 0.5) * 1.7;
      const px = Math.cos(ang) * 17;
      const py = -6 + Math.sin(ang) * 15;
      const r = 1.2 + a * 2.6;
      ctx.globalAlpha = prevAlpha * a;
      ctx.beginPath();
      ctx.moveTo(px, py - r * 1.8);
      ctx.lineTo(px + r * 0.45, py - r * 0.45);
      ctx.lineTo(px + r * 1.8, py);
      ctx.lineTo(px + r * 0.45, py + r * 0.45);
      ctx.lineTo(px, py + r * 1.8);
      ctx.lineTo(px - r * 0.45, py + r * 0.45);
      ctx.lineTo(px - r * 1.8, py);
      ctx.lineTo(px - r * 0.45, py - r * 0.45);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = prevAlpha;
  }

  static drawWorm(ctx: CanvasRenderingContext2D, opts: WormDrawOptions): void {
    const skin = getSkinById(opts.skinId);
    const scale = opts.scale ?? 1;
    const t = opts.time;
    const hurtTimer = opts.hurtTimer ?? 0;
    const pose = computeProceduralPose(opts);
    const isDying = opts.dyingPhase === 'countdown';

    ctx.save();
    ctx.translate(opts.x, opts.y);

    if (opts.grounded && !isDying) {
      ctx.save();
      ctx.scale(scale, scale);
      ctx.rotate(opts.slopeAngle);
      if (!opts.skipBody) {
        // A hard contact core and a cast penumbra parallel to the slope.
        // The key moves toward the horizon at dawn, lengthening the cast.
        if (opts.biome) {
          const dawn = opts.daylight === 'dawn';
          const opacity = ctx.globalAlpha;
          ctx.globalAlpha = opacity * (opts.daylight === 'night' ? .48 : .62);
          drawContactShadow(ctx, dawn ? 13 : 7, 18, dawn ? 31 : 27, 6);
          ctx.globalAlpha = opacity;
        }
        drawContactShadow(ctx, 0, 16, 23 * pose.scaleX, 4);
      }
      drawFootDust(ctx, opts, pose);
      if (opts.isActive && opts.showOverhead) {
        const pulse = (Math.sin(t * 4) + 1) / 2;
        ctx.strokeStyle = opts.teamColor ?? '#FACC15';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 12, 21 + pulse * 3, 5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha *= 0.3 + pulse * 0.4;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
    }

    if (opts.evolved && !opts.skipBody) {
      const pulse = 1 + Math.sin(t * 8) * 0.12;
      ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 28 * pulse * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 22 * pulse * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (skin.visuals.backFeature === 'psychic_aura' && !opts.skipBody) {
      const pulse = 1 + Math.sin(t * 6) * 0.1;
      const r = 30 * pulse * scale;
      const aura = ctx.createRadialGradient(0, -6 * scale, 0, 0, -6 * scale, r);
      aura.addColorStop(0, '#f9d1ffad');
      aura.addColorStop(.6, '#b477ff66');
      aura.addColorStop(1, '#914fff00');
      ctx.fillStyle = aura;
      ctx.fillRect(-r, -r - 6 * scale, 2 * r, 2 * r);
    }

    // Keep feet on their physics anchor and let taller story guardians clear
    // their own HUD. Portraits use the original framing.
    const drawSize = wormBodySize(opts.skinId, Boolean(opts.wormId));
    const plateY = (15 - drawSize) * scale;
    const hasOwnerLine = Boolean(opts.ownerName && opts.ownerName !== opts.name);
    // Grow the plate + arrow upward from just above the head (the worm itself keeps its size)
    const overheadScale = opts.overheadScale ?? 1;
    const scaleOverhead = Boolean(opts.showOverhead && opts.name) && !isDying;
    let plateX = 0;
    const tag = scaleOverhead ? getOrBakeOverhead(
      opts.evolved ? `⭐ ${opts.name}` : opts.name!,
      opts.ownerName,
      opts.hp,
      opts.maxHp,
      opts.teamColor ?? '#FACC15',
      Boolean(opts.botControlled),
      Boolean(opts.disconnected),
      opts.teamShape,
      opts.rankColor,
      opts.recentDamageTaken,
    ) : null;
    if (scaleOverhead) {
      const half = Math.max(tag ? tag.w / 2 : 0, opts.effectivenessHint ? 42 : 0) * overheadScale;
      const center = Math.max((opts.viewLeft ?? -Infinity) + half, Math.min((opts.viewRight ?? Infinity) - half, opts.x));
      plateX = center - opts.x;
      if (tag && opts.reservePlate) {
        const rise = tag.h + (opts.isActive || opts.effectivenessHint ? 22 : 2);
        opts.reservePlate(center - half, opts.y + plateY - rise * overheadScale, center + half, opts.y + 17 * scale);
      }
      ctx.save();
      ctx.translate(plateX, plateY);
      ctx.scale(overheadScale, overheadScale);
      ctx.translate(0, 16);
    }
    if (opts.isActive && opts.showOverhead && !isDying) {
      const ay = (hasOwnerLine ? -78 : -64) + Math.sin(t * 7) * 2;
      ctx.fillStyle = '#ffdb35';
      ctx.strokeStyle = '#0a1532';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, ay + 8);
      ctx.lineTo(-10, ay - 4);
      ctx.lineTo(-10, ay - 9);
      ctx.lineTo(0, ay - 5);
      ctx.lineTo(10, ay - 9);
      ctx.lineTo(10, ay - 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Cached offscreen overhead tag (Name + Owner + HP + 🤖/📵 badge, zero per-frame text stroke!)
    if (opts.showOverhead && opts.name && !isDying) {
      if (tag) {
        ctx.drawImage(tag.canvas, -tag.w * 0.5, -tag.h - 17, tag.w, tag.h);
      }

      // The live drain runs inside the pre-baked health track.
      if (opts.maxHp > 0) {
        const bw = 34;
        const bh = 3;
        const by = -24;
        const curRatio = Math.max(0, Math.min(1, opts.hp / opts.maxHp));
        const dispRatio = Math.max(curRatio, Math.min(1, (opts.displayHp ?? opts.hp) / opts.maxHp));
        ctx.fillStyle = '#24375a';
        ctx.fillRect(-bw * 0.5 - 1, by - 1, bw + 2, bh + 2);
        if (dispRatio > curRatio + 0.005) {
          ctx.fillStyle = '#F87171';
          ctx.fillRect(-bw * 0.5, by, bw * dispRatio, bh);
        }
        ctx.fillStyle = curRatio > 0.5 ? '#4ADE80' : curRatio > 0.25 ? '#FACC15' : '#EF4444';
        ctx.fillRect(-bw * 0.5, by, bw * curRatio, bh);
      }

      if (scaleOverhead) ctx.restore();

      // Active worm Stamina mini-bar underneath feet (only during active turn!)
      if (opts.isActive && opts.maxStamina && opts.maxStamina > 0) {
        const ratio = Math.max(0, Math.min(1, (opts.stamina ?? opts.maxStamina) / opts.maxStamina));
        const bw = 34;
        const bh = 4;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillRect(-bw * 0.5 - 1, 19, bw + 2, bh + 2);
        ctx.fillStyle = ratio > 0.3 ? '#38BDF8' : '#F97316';
        ctx.fillRect(-bw * 0.5, 20, bw * ratio, bh);
      }

      // Illustrated Held Item visual when equipped and unused!
      if (opts.heldItem === 'air_balloon' && !opts.heldItemUsed) {
        const bBob = Math.sin(t * 4.5 + opts.x) * 3;
        const bSway = Math.sin(t * 2.8 + opts.x * 0.2) * 0.14;
        const bX = 16 + Math.sin(t * 2.8 + opts.x * 0.2) * 2.5;
        const bY = -28 + bBob;
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(7, -8);
        ctx.quadraticCurveTo(13, -16 + bBob * 0.4, bX, bY + 7);
        ctx.stroke();
        const balloonImg = assetLoader.getHeldItem('air_balloon');
        if (balloonImg) {
          ctx.save();
          ctx.translate(bX, bY);
          ctx.rotate(bSway);
          ctx.drawImage(finishedObject(balloonImg), -10, -11, 20, 20);
          ctx.restore();
        } else {
          ctx.fillStyle = '#EC4899';
          ctx.strokeStyle = OUTLINE;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(bX, bY - 2, 6, 7.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else if (opts.heldItem && opts.heldItem !== 'none' && !opts.heldItemUsed) {
        const itemImg = assetLoader.getHeldItem(opts.heldItem);
        if (itemImg) {
          ctx.save();
          if (opts.heldItem === 'heavy_boots') {
            // Grounded heavy boots icon tucked cleanly beside the worm's base
            ctx.drawImage(finishedObject(itemImg), 10, 1, 18, 18);
          } else if (opts.heldItem === 'focus_sash') {
            // Fluttering red martial sash floating beside the worm
            const flutter = Math.sin(t * 6 + opts.x) * 0.1;
            ctx.translate(20, -11 + Math.sin(t * 4 + opts.x) * 1.4);
            ctx.rotate(flutter);
            ctx.drawImage(finishedObject(itemImg), -9.5, -9.5, 19, 19);
          } else {
            // Leftovers apple bobbing with subtle green heal glint when injured
            const bob = Math.sin(t * 3.8 + opts.x) * 1.8;
            if (opts.hp < opts.maxHp) {
              ctx.fillStyle = 'rgba(74, 222, 128, 0.28)';
              ctx.beginPath();
              ctx.arc(20, -11 + bob, 9.5 + Math.sin(t * 7) * 1.2, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.drawImage(finishedObject(itemImg), 11.5, -19.5 + bob, 17, 17);
          }
          ctx.restore();
        } else {
          const itemDef = getHeldItemById(opts.heldItem);
          ctx.font = '10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(itemDef.emoji, 19, -12);
        }
      }

      // Grudge rivalry badge
      if (opts.hasGrudge) {
        const grudgeImg = assetLoader.getWormFx('grudge_badge');
        if (grudgeImg) {
          const throb = 1 + Math.max(0, Math.sin(t * 7)) * 0.14;
          const sz = 12 * throb;
          ctx.drawImage(grudgeImg, 0, 0, 106, 106, -19 - sz * 0.5, -18 - sz * 0.5, sz, sz);
        } else {
          ctx.font = '12px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('💢', -19, -14);
        }
      }

      // Aim panic sweat drop when an enemy aims straight at this worm!
      const sweatImg = opts.aimedAt ? assetLoader.getWormFx('sweat_drop') : null;
      if (sweatImg) {
        const drip = (t * 3) % 1;
        const sweatY = -20 + drip * 8;
        const prevAlpha = ctx.globalAlpha;
        ctx.globalAlpha = prevAlpha * (1 - drip * 0.6);
        ctx.drawImage(sweatImg, 6, 0, 76, 104, -14 * opts.facing - 3, sweatY - 4.5, 6, 8);
        ctx.globalAlpha = prevAlpha;
      } else if (opts.aimedAt) {
        const sweatY = -18 + ((t * 24) % 8);
        ctx.fillStyle = '#38BDF8';
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(-14 * opts.facing, sweatY, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Cached offscreen contextual type-effectiveness badge (zero per-frame measureText / roundRect!)
      if (opts.effectivenessHint) {
        const h = opts.effectivenessHint;
        const badge = getOrBakeEffBadge(h.label, h.color, h.highlight);
        if (badge) {
          // Sits above the name plate, so it grows with it (same pivot just above the head)
          if (scaleOverhead) {
            ctx.save();
            ctx.translate(plateX, plateY);
            ctx.scale(overheadScale, overheadScale);
            ctx.translate(0, 16);
          }
          ctx.drawImage(badge.canvas, -badge.w * 0.5, -78 - (hasOwnerLine ? 14 : 0), badge.w, badge.h);
          if (scaleOverhead) ctx.restore();
        }
      }
    }

    const lowHp = opts.hp > 0 && opts.hp < 30;
    const isFlying = opts.animState === 'flying' && opts.tumbling;
    // The head and tail settle just after the body compresses on contact.
    const impact = pose.landing;
    const settle = impact ? Math.sin(impact.age * Math.PI * 2) * (1 - impact.age) * impact.strength : 0;
    const motion = characterMotion(skin, opts, pose.zzz, pose.stride, pose.recoil, settle);
    const isVictory = opts.animState === 'victory';

    let scaleX = 1;
    let scaleY = 1;
    let bounceY = 0;
    let extraTilt = 0;

    if (isDying) {
      const shake = Math.sin(t * 55) * 2.5;
      bounceY = -Math.abs(Math.sin(t * 18)) * 3;
      scaleX = 1 + Math.sin(t * 28) * 0.1;
      scaleY = 1 - Math.sin(t * 28) * 0.08;
      ctx.translate(shake, 0);
    } else if (isVictory) {
      const hop = Math.abs(Math.sin(t * 8.5));
      bounceY = -hop * 10;
      scaleY = 1 + hop * 0.08 - 0.03;
      scaleX = 1 - hop * 0.05 + 0.02;
      extraTilt = Math.sin(t * 8.5) * 0.09;
    } else if (!isFlying) {
      const drive = Math.cos(opts.walkCycle) * motion.run;
      scaleX = 1 + drive * .04 - motion.inhale * .013;
      scaleY = 1 - drive * .05 + motion.inhale * (lowHp ? .035 : .019);
      extraTilt = opts.facing * motion.run * (.07 + Math.sin(opts.walkCycle) * .065);
      if (opts.isCharging) {
        scaleY *= 0.94;
        scaleX *= 1.06;
      }
    }

    scaleX *= pose.scaleX;
    scaleY *= pose.scaleY;
    bounceY += pose.bounceY;
    extraTilt += pose.tilt;

    const footPivotY = 16 * scale;
    ctx.save();

    if (isFlying || opts.skidding) {
      ctx.rotate(opts.airSpinAngle);
      ctx.scale(opts.facing * scale, scale);
    } else {
      if (pose.flip) ctx.rotate(pose.flip);
      ctx.translate(pose.offsetX * scale, footPivotY + bounceY * scale);
      ctx.rotate(opts.slopeAngle * 0.8 + extraTilt);
      ctx.scale(opts.facing * scale * scaleX, scale * scaleY);
      ctx.translate(0, -16);
    }

    const sprite = opts.hdSprite ?? (opts.shiny ? spriteLoader.getShiny(opts.skinId) : null) ?? spriteLoader.getSprite(opts.skinId);

    if (sprite) {
      const drawX = -drawSize * 0.5;
      const drawY = opts.wormId ? 16 - drawSize * (footLine[opts.skinId] ?? 123 / 128) : 17 - drawSize;
      if (opts.skipBody) {
        drawCharacterEyes(ctx, skin, motion, drawX, drawY, drawSize, skin.visuals.bodyColor);
        if (!opts.shiny && !isDying) drawSignature(ctx, opts.skinId, motion, drawX, drawY, drawSize);
      } else {
        const angle = isFlying || opts.skidding ? opts.airSpinAngle
          : (pose.flip ?? 0) + opts.slopeAngle * .8 + extraTilt;
        const light = opts.biome && opts.daylight && opts.flashes
          ? characterLight(opts.biome, opts.daylight, opts.x, opts.y, opts.facing, angle,
            opts.flashes, opts.isCharging ? opts.chargeRatio ?? 0 : 0) : undefined;
        paintCharacter(ctx, sprite, skin, motion, drawX, drawY, drawSize, light, opts.shader);

        if (!opts.shiny && !isDying) drawSignature(ctx, opts.skinId, motion, drawX, drawY, drawSize);
        const showFlash = hurtTimer > 0 || (isDying && Math.sin(t * 36) > 0);
        if (showFlash) {
          paintFlash(ctx, sprite, drawX, drawY, drawSize,
            isDying ? .75 : Math.min(.85, hurtTimer * 1.8) * (1 - .6 * (light?.power ?? 0)), opts.wormId);
        }
      }
    } else if (!opts.skipBody) {
      WormRenderer.drawFallbackSilhouette(ctx, skin.visuals.bodyColor, skin.visuals.bellyColor);
    }

    if (opts.shiny && sprite && !isDying) {
      WormRenderer.drawShinySparkles(ctx, t, opts.wormId ?? opts.skinId);
    }

    if (lowHp && !isFlying && !isDying) {
      const dropY = -18 + ((t * 18) % 10);
      ctx.fillStyle = '#38BDF8';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-10, dropY - 4);
      ctx.quadraticCurveTo(-7, dropY + 1, -10, dropY + 3);
      ctx.quadraticCurveTo(-13, dropY + 1, -10, dropY - 4);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    if (pose.zzz > 0 && !isDying) {
      ctx.save();
      ctx.font = '900 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = OUTLINE;
      ctx.fillStyle = '#E0F2FE';
      for (let i = 0; i < 3; i++) {
        const k = ((t * 0.55 + i / 3) % 1);
        ctx.globalAlpha = pose.zzz * Math.sin(k * Math.PI);
        const zx = 12 * opts.facing + k * 12 * opts.facing + Math.sin(t * 2 + i) * 2;
        const zy = -30 - k * 22;
        const size = 0.7 + k * 0.6;
        ctx.save();
        ctx.translate(zx, zy);
        ctx.scale(size, size);
        ctx.strokeText('z', 0, 0);
        ctx.fillText('z', 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }

    if (opts.skidding) {
      for (let i = 0; i < 3; i++) {
        const a = t * 8 + (i * Math.PI * 2) / 3;
        const sx = Math.cos(a) * 14;
        const sy = -20 + Math.sin(a) * 4;
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    if (isDying) {
      const sparkX = Math.sin(t * 30) * 3;
      const sparkY = -22;
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(sparkX, sparkY);
      ctx.stroke();

      ctx.fillStyle = Math.sin(t * 40) > 0 ? '#FEF08A' : '#EF4444';
      ctx.beginPath();
      ctx.arc(sparkX, sparkY, 5 + Math.sin(t * 50) * 2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (opts.status && !isDying) {
      WormRenderer.drawStatusOverlaysLocal(ctx, opts.status, t, scale);
    }

    // Protect defensive energy shield dome!
    if (opts.shieldActive && !isDying) {
      const pulse = 1 + Math.sin(t * 7) * 0.06;
      const r = 24 * pulse * scale;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, -1, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, -1, r * 0.78, -Math.PI * 0.7, -Math.PI * 0.25);
      ctx.stroke();
    }

    ctx.restore();
  }

  private static drawFallbackSilhouette(
    ctx: CanvasRenderingContext2D,
    bodyColor: string,
    bellyColor: string,
  ): void {
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 1, 11, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = bellyColor;
    ctx.beginPath();
    ctx.ellipse(4, 3, 5, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(4, -7, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  /** Fade alpha of a speech bubble (0 = invisible). */
  static speechBubbleAlpha(bubble: SpeechBubbleEntity): number {
    const fadeIn = Math.min(1, (bubble.maxLife - bubble.life) * 8);
    const fadeOut = Math.min(1, bubble.life * 3.5);
    return Math.max(0, Math.min(fadeIn, fadeOut));
  }

  /**
   * Screen-space placement of a speech bubble above its anchor, kept inside the viewport.
   * Returns the bubble's centre and size, or null if it can't be baked.
   */
  static layoutSpeechBubble(
    bubble: SpeechBubbleEntity,
    anchorX: number,
    anchorY: number,
    textScale: number,
    viewportW: number,
    viewportH: number,
    hudScale: number = 1,
  ): { x: number; y: number; w: number; h: number } | null {
    const cached = getOrBakeSpeechBubble(bubble.text, bubble.color, textScale);
    if (!cached) return null;
    const marginX = cached.w * 0.5 + 10;
    const x = Math.max(marginX, Math.min(viewportW - marginX, anchorX));
    const y = WormRenderer.clampSpeechBubbleY(anchorY - cached.h * 0.55, cached.h, viewportH, hudScale);
    return { x, y, w: cached.w, h: cached.h };
  }

  /** Keeps a bubble centre between the top HUD and the bottom HUD (which grow with the UI scale). */
  static clampSpeechBubbleY(y: number, h: number, viewportH: number, hudScale: number = 1): number {
    return Math.max(h * 0.5 + 58 * hudScale, Math.min(viewportH - h * 0.5 - 86 * hudScale, y));
  }

  /** Draws a speech bubble centred at (centerX, centerY) in screen space. */
  static drawSpeechBubble(
    ctx: CanvasRenderingContext2D,
    bubble: SpeechBubbleEntity,
    centerX: number,
    centerY: number,
    textScale: number = 1,
  ): void {
    const alpha = WormRenderer.speechBubbleAlpha(bubble);
    if (alpha <= 0.02) return;

    const cached = getOrBakeSpeechBubble(bubble.text, bubble.color, textScale);
    if (!cached) return;

    const pop = 0.88 + Math.min(1, (bubble.maxLife - bubble.life) * 10) * 0.12;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(centerX), Math.round(centerY));
    if (pop < 0.999) ctx.scale(pop, pop);
    ctx.drawImage(cached.canvas, -cached.w * 0.5, -cached.h * 0.5, cached.w, cached.h);
    ctx.restore();
  }

  private static drawStatusOverlaysLocal(
    ctx: CanvasRenderingContext2D,
    status: WormEntity['status'],
    t: number,
    scale: number,
  ): void {
    if (status.burnTurns <= 0 && status.poisonTurns <= 0 && status.paralyzeTurns <= 0) {
      return;
    }
    if (scale !== 1) ctx.scale(scale, scale);

    if (status.burnTurns > 0) {
      const burnImg = assetLoader.getWormFx('status_burn');
      if (burnImg) {
        const prevAlpha = ctx.globalAlpha;
        for (let i = 0; i < 3; i++) {
          const cycle = (t * 1.45 + i * 0.333) % 1;
          const ang = t * 4.4 + i * 2.1;
          const fx = Math.cos(ang) * 15;
          const fy = 9 - cycle * 28;
          const sz = (13 - cycle * 4) * (0.9 + Math.sin(t * 16 + i) * 0.1);
          ctx.globalAlpha = prevAlpha * Math.sin(cycle * Math.PI);
          ctx.drawImage(burnImg, fx - sz * 0.5, fy - sz * 0.5, sz, sz);
        }
        ctx.globalAlpha = prevAlpha;
      } else {
        for (let i = 0; i < 4; i++) {
          const ang = t * 5.2 + i * 1.6;
          const fx = Math.cos(ang) * 16;
          const fy = 6 - ((t * 32 + i * 9) % 28);
          ctx.fillStyle = i % 2 === 0 ? '#F97316' : '#FDE047';
          ctx.beginPath();
          ctx.arc(fx, fy, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    const poisonImg = status.poisonTurns > 0 ? assetLoader.getWormFx('status_poison') : null;
    if (poisonImg) {
      const prevAlpha = ctx.globalAlpha;
      for (let i = 0; i < 3; i++) {
        const cycle = (t * 0.95 + i * 0.333) % 1;
        const bx = Math.sin(t * 3.2 + i * 1.8) * 14;
        const by = 8 - cycle * 28;
        const sz = 8 + cycle * 5;
        ctx.globalAlpha = prevAlpha * Math.sin(cycle * Math.PI);
        ctx.drawImage(poisonImg, 27, 41, 74, 74, bx - sz * 0.5, by - sz * 0.5, sz, sz);
      }
      ctx.globalAlpha = prevAlpha;
    } else if (status.poisonTurns > 0) {
      for (let i = 0; i < 4; i++) {
        const bx = Math.sin(t * 3.2 + i * 1.8) * 15;
        const by = 8 - ((t * 22 + i * 8) % 28);
        ctx.fillStyle = '#C084FC';
        ctx.strokeStyle = '#581C87';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    const paralyzeImg = status.paralyzeTurns > 0 ? assetLoader.getWormFx('status_paralyze') : null;
    if (paralyzeImg) {
      // Two sparks that snap between sides like an electric twitch
      const flick = Math.floor(t * 9) % 2;
      const jitter = Math.sin(t * 35) * 3;
      const sz = 13;
      ctx.drawImage(paralyzeImg, 0, 0, 110, 110, (flick ? -17 : 11) - sz * 0.5 + 3, -8 + jitter - sz * 0.5, sz, sz);
      ctx.drawImage(paralyzeImg, 0, 0, 110, 110, (flick ? 14 : -15) - sz * 0.35, 2 - jitter - sz * 0.35, sz * 0.7, sz * 0.7);
    } else if (status.paralyzeTurns > 0) {
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.2;
      const jitter = Math.sin(t * 35) * 4;
      ctx.beginPath();
      ctx.moveTo(-17, -10 + jitter);
      ctx.lineTo(-11, -4);
      ctx.lineTo(-16, 3);
      ctx.moveTo(17, -8 - jitter);
      ctx.lineTo(12, 0);
      ctx.lineTo(17, 6);
      ctx.stroke();
    }
  }

  static drawTombstone(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    name: string,
    angle: number = 0,
    style: TombstoneStyle = 'pokeball',
  ): void {
    const sprite = getOrBakeTombstone(name, style);
    if (sprite) {
      if (angle !== 0) {
        ctx.save();
        ctx.translate(x, y + 4);
        ctx.rotate(angle);
        ctx.drawImage(sprite.canvas, -32, -35, sprite.w, sprite.h);
        ctx.restore();
      } else {
        ctx.drawImage(sprite.canvas, x - 32, y - 31, sprite.w, sprite.h);
      }
      return;
    }
    // Non-DOM fallback
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(x - 10, y - 6, 20, 14);
  }
}
