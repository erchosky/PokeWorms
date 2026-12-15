import type { CharacterLight } from './characterLight';
import { finishedObject } from './spriteFinish';
import { getSkinById } from '../data/pokemonSkins';
import { TYPE_META } from '../data/typeChart';
import { getWeaponById, WeaponId } from '../data/weapons';
import { HyperBeamState, ProjectileEntity, WormEntity } from '../engine/types';
import { assetLoader, hasProjectileSprite } from './AssetLoader';

const OUTLINE = '#1a1a1a';

type WeaponAnimStyle =
  | 'launcher'
  | 'throwable'
  | 'orb'
  | 'melee'
  | 'drill'
  | 'gadget'
  | 'vine';

interface HeldWeaponRig {
  w: number;
  h: number;
  offsetX: number;
  offsetY: number;
  style: WeaponAnimStyle;
  keepUpright?: boolean;
  hands: ReadonlyArray<readonly [number, number]>;
  muzzleX?: number;
  muzzleY?: number;
  muzzleColor?: string;
}

const HELD_WEAPON_RIG: Record<WeaponId, HeldWeaponRig> = {
  flamethrower: {
    w: 48,
    h: 24,
    offsetX: 9,
    offsetY: 1,
    style: 'launcher',
    hands: [[0, 6], [12, 6]],
    muzzleX: 30,
    muzzleY: -2,
    muzzleColor: '#FB923C',
  },
  hydro_pump: {
    w: 48,
    h: 24,
    offsetX: 9,
    offsetY: 1,
    style: 'launcher',
    hands: [[0, 6], [12, 6]],
    muzzleX: 30,
    muzzleY: -2,
    muzzleColor: '#38BDF8',
  },
  hyper_beam: {
    w: 50,
    h: 25,
    offsetX: 10,
    offsetY: 1,
    style: 'launcher',
    hands: [[1, 6], [14, 6]],
    muzzleX: 31,
    muzzleY: -1,
    muzzleColor: '#FDE047',
  },
  dig: {
    w: 48,
    h: 24,
    offsetX: 10,
    offsetY: 1,
    style: 'drill',
    hands: [[0, 6], [10, 5]],
  },
  iron_tail: {
    w: 50,
    h: 25,
    offsetX: 15,
    offsetY: -1,
    style: 'melee',
    hands: [[2, 3]],
  },
  vine_whip: {
    w: 46,
    h: 23,
    offsetX: 11,
    offsetY: 1,
    style: 'vine',
    hands: [[3, 5], [13, 4]],
  },
  seed_bomb: {
    w: 22,
    h: 22,
    offsetX: 14,
    offsetY: -2,
    style: 'throwable',
    hands: [[10, 5]],
  },
  sludge_bomb: {
    w: 22,
    h: 22,
    offsetX: 14,
    offsetY: -1,
    style: 'throwable',
    hands: [[9, 5]],
  },
  draco_meteor: {
    w: 23,
    h: 23,
    offsetX: 14,
    offsetY: -1,
    style: 'throwable',
    hands: [[9, 5]],
  },
  super_pokeball: {
    w: 24,
    h: 24,
    offsetX: 14,
    offsetY: -2,
    style: 'throwable',
    hands: [[10, 5]],
  },
  rolling_voltorb: {
    w: 22,
    h: 22,
    offsetX: 14,
    offsetY: -1,
    style: 'throwable',
    hands: [[10, 5]],
  },
  shadow_ball: {
    w: 26,
    h: 26,
    offsetX: 15,
    offsetY: -1,
    style: 'orb',
    hands: [[6, -6], [6, 6]],
  },
  rain_dance: {
    w: 25,
    h: 25,
    offsetX: 14,
    offsetY: -4,
    style: 'orb',
    keepUpright: true,
    hands: [[7, 5]],
  },
  sunny_day: {
    w: 26,
    h: 26,
    offsetX: 14,
    offsetY: -4,
    style: 'orb',
    keepUpright: true,
    hands: [[7, 5]],
  },
  thunder: {
    w: 24,
    h: 24,
    offsetX: 13,
    offsetY: -4,
    style: 'gadget',
    keepUpright: true,
    hands: [[9, 4]],
  },
  teleport: {
    w: 28,
    h: 28,
    offsetX: 13,
    offsetY: -3,
    style: 'gadget',
    keepUpright: true,
    hands: [[6, 5]],
  },
  rock_girder: {
    w: 40,
    h: 20,
    offsetX: 15,
    offsetY: -2,
    style: 'gadget',
    keepUpright: true,
    hands: [[8, 4]],
  },
  protect: {
    w: 44,
    h: 22,
    offsetX: 11,
    offsetY: 1,
    style: 'gadget',
    keepUpright: true,
    hands: [[1, 6], [10, 6]],
  },
  heal_pulse: {
    w: 44,
    h: 22,
    offsetX: 11,
    offsetY: 1,
    style: 'gadget',
    keepUpright: true,
    hands: [[1, 6], [10, 6]],
  },
};

let shadowBallSprite: HTMLCanvasElement | null = null;
function getShadowBallSprite(): HTMLCanvasElement | null {
  if (shadowBallSprite) return shadowBallSprite;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const g = c.getContext('2d');
  if (!g) return null;
  const grad = g.createRadialGradient(24, 24, 2, 24, 24, 22);
  grad.addColorStop(0, '#1E1B4B');
  grad.addColorStop(0.55, '#7C3AED');
  grad.addColorStop(1, 'rgba(192, 132, 252, 0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(24, 24, 22, 0, Math.PI * 2);
  g.fill();
  shadowBallSprite = c;
  return c;
}

let hyperBeamChargeSprite: HTMLCanvasElement | null = null;
function getHyperBeamChargeSprite(): HTMLCanvasElement | null {
  if (hyperBeamChargeSprite) return hyperBeamChargeSprite;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const g = c.getContext('2d');
  if (!g) return null;
  const grad = g.createRadialGradient(48, 48, 4, 48, 48, 46);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.5, '#FACC15');
  grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(48, 48, 46, 0, Math.PI * 2);
  g.fill();
  hyperBeamChargeSprite = c;
  return c;
}

export class WeaponRenderer {
  /** Compute world-space muzzle position of the active weapon for VFX anticipation & flash anchoring. */
  static getWeaponMuzzleWorldPos(
    worm: WormEntity,
    weaponId: WeaponId,
    drawX: number = worm.x,
    drawY: number = worm.y,
  ): { x: number; y: number; color: string } {
    const rig = HELD_WEAPON_RIG[weaponId];
    const weapon = getWeaponById(weaponId);
    const pivotX = drawX + worm.facing * 8;
    const pivotY = drawY - 1;
    const mx = rig.muzzleX ?? rig.offsetX + rig.w * 0.35;
    const my = rig.muzzleY ?? rig.offsetY;
    const color = rig.muzzleColor ?? TYPE_META[weapon.type].color;
    if (rig.keepUpright) {
      return { x: pivotX + mx * worm.facing, y: pivotY + my, color };
    }
    const worldAngle = worm.facing === 1 ? -worm.aimAngle : Math.PI + worm.aimAngle;
    const cos = Math.cos(worldAngle);
    const sin = Math.sin(worldAngle);
    const ly = worm.facing === -1 ? -my : my;
    return {
      x: pivotX + mx * cos - ly * sin,
      y: pivotY + mx * sin + ly * cos,
      color,
    };
  }

  /**
   * Draws shaded floating hands holding the equipped weapon, directional aiming reticle,
   * and curved charge bar when holding Space.
   */
  static drawEquippedWeaponAndAim(
    ctx: CanvasRenderingContext2D,
    worm: WormEntity,
    weaponId: WeaponId,
    showAim: boolean,
    time: number,
    drawX: number = worm.x,
    drawY: number = worm.y,
    light?: CharacterLight,
  ): void {
    const weapon = getWeaponById(weaponId);
    const skin = getSkinById(worm.skinId);
    const worldAngle =
      worm.facing === 1 ? -worm.aimAngle : Math.PI + worm.aimAngle;
    const dirX = Math.cos(worldAngle);
    const dirY = Math.sin(worldAngle);
    // Natural front pivot overlapping the worm sprite chest/hand area (uses interpolated drawX/drawY!)
    const pivotX = drawX + worm.facing * 8;
    const pivotY = drawY - 1;

    // 1. Directional Crosshair Reticle
    if (showAim && !weapon.requiresTargetClick && !worm.rope.active) {
      // Leave room for the power gauge, including its rounded end at full charge.
      const reticleDist = worm.isCharging ? 100 : 56;
      const rx = pivotX + dirX * reticleDist;
      const ry = pivotY + dirY * reticleDist;
      const pulse = 1 + Math.sin(time * 9) * 0.1;

      ctx.save();
      // Draw crisp aim guide dots without calling setLineDash every frame!
      ctx.strokeStyle = 'rgba(17, 24, 49, 0.72)';
      ctx.lineWidth = 1.3;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      for (let d = 20; d < reticleDist - 14; d += 8) {
        ctx.beginPath();
        ctx.arc(pivotX + dirX * d, pivotY + dirY * d, 1.8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fill();
      }

      // Reticle target
      ctx.translate(rx, ry);
      ctx.scale(pulse, pulse);
      const reticleImg = assetLoader.getUiSprite('crosshair');
      if (reticleImg) {
        ctx.drawImage(reticleImg, 0, 0, 250, 250, -13, -13, 26, 26);
        // Centre dot keeps the weapon's element colour
        ctx.fillStyle = OUTLINE;
        ctx.beginPath();
        ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = TYPE_META[weapon.type].color;
        ctx.beginPath();
        ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = TYPE_META[weapon.type].color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.moveTo(-12, 0);
        ctx.lineTo(-5, 0);
        ctx.moveTo(5, 0);
        ctx.lineTo(12, 0);
        ctx.moveTo(0, -12);
        ctx.lineTo(0, -5);
        ctx.moveTo(0, 5);
        ctx.lineTo(0, 12);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Tapered Power Charge Bar + Golden Perfect-Shot Sweet Spot (0.72..0.82)
    if (worm.isCharging && worm.chargeRatio > 0) {
      ctx.save();
      ctx.translate(pivotX, pivotY);
      ctx.rotate(worldAngle);
      const maxLen = 58;
      const ratio = Math.min(1, Math.max(0.05, worm.chargeRatio));
      const inSweetSpot = ratio >= 0.72 && ratio <= 0.82;
      const x0 = 16;
      const x1 = x0 + ratio * maxLen;
      const r0 = 2.8;
      const r1 = 2.8 + ratio * 5.2;

      // Subtle guide outline + golden sweet-spot bracket (72%-82%)
      const sweetX0 = x0 + 0.72 * maxLen;
      const sweetX1 = x0 + 0.82 * maxLen;
      ctx.fillStyle = inSweetSpot ? 'rgba(250, 204, 21, 0.55)' : 'rgba(250, 204, 21, 0.25)';
      ctx.fillRect(sweetX0, -9.5, sweetX1 - sweetX0, 19);
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(sweetX0, -9.5, sweetX1 - sweetX0, 19);

      ctx.fillStyle = inSweetSpot
        ? '#FEF08A'
        : ratio < 0.45
          ? '#22C55E'
          : ratio < 0.78
            ? '#FACC15'
            : '#EF4444';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x0, -r0);
      ctx.lineTo(x1, -r1);
      ctx.arc(x1, 0, r1, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.lineTo(x0, r0);
      ctx.arc(x0, 0, r0, Math.PI * 0.5, -Math.PI * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 3. Weapon rotating cleanly on front pivot over the sprite (with living recoil, charge windup & glow!)
    const rig = HELD_WEAPON_RIG[weaponId];
    const heldImg = assetLoader.getHeldWeapon(weaponId);

    ctx.save();
    ctx.translate(pivotX, pivotY);
    if (rig.keepUpright) {
      if (worm.facing === -1) {
        ctx.scale(-1, 1);
      }
    } else {
      ctx.rotate(worldAngle);
      if (worm.facing === -1) {
        ctx.scale(1, -1);
      }
    }

    const handColor = skin.visuals.bodyColor;
    const handShade = skin.visuals.bodyShade;
    const drawHand = (hx: number, hy: number) => {
      // Shaded 3D spherical hand with key highlight, ground bounce & flash response (no flat circles)
      const grad = ctx.createRadialGradient(hx - 1.3, hy - 1.4, 0.5, hx, hy, 4.0);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.28, handColor);
      grad.addColorStop(1, handShade);
      ctx.fillStyle = grad;
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(hx, hy, 3.6, 0, Math.PI * 2);
      ctx.fill();
      if (light && light.power > 0.05) {
        const [fr, fg, fb] = light.flash;
        ctx.fillStyle = `rgba(${Math.round(fr * 255)},${Math.round(fg * 255)},${Math.round(fb * 255)},${(light.power * 0.55).toFixed(2)})`;
        ctx.fill();
      }
      ctx.stroke();
    };

    if (heldImg) {
      const charge = worm.isCharging ? Math.min(1, Math.max(0, worm.chargeRatio)) : 0;
      let animX = 0;
      let animY = 0;
      let animRot = 0;
      let animScale = 1;

      if (rig.style === 'launcher') {
        // Tactile recoil pullback + subtle barrel tremor as power builds!
        animX = -charge * 5.5 + (charge > 0.65 ? Math.sin(time * 58) * charge * 1.1 : 0);
        animY = Math.sin(time * 3.5) * 0.6;
      } else if (rig.style === 'throwable') {
        // Wind-back arc when charging a throw
        animX = -charge * 7.5;
        animY = Math.sin(time * 4.5) * 1.0 - charge * 2.5;
        animRot = -charge * 0.42;
      } else if (rig.style === 'orb') {
        // Mystical levitation pulse
        animY = Math.sin(time * 5.2) * 2.2;
        animScale = 1 + Math.sin(time * 9) * 0.06 + charge * 0.14;
      } else if (rig.style === 'drill') {
        // High-frequency drill rumble
        animX = Math.sin(time * 44) * 1.1;
        animY = Math.cos(time * 38) * 0.7;
      } else if (rig.style === 'melee') {
        // Ready-to-swing bat sway
        animRot = -0.14 + Math.sin(time * 4) * 0.06;
      } else if (rig.style === 'gadget') {
        animY = Math.sin(time * 3.8) * 1.1;
      }

      // Machworm extra floating fists on melee weapons!
      if (skin.visuals.extraHands === 4 && weapon.isMelee) {
        drawHand(8, -11);
        drawHand(11, 10);
      }

      ctx.save();
      ctx.translate(rig.offsetX + animX, rig.offsetY + animY);
      if (animRot !== 0) ctx.rotate(animRot);
      if (animScale !== 1) ctx.scale(animScale, animScale);

      // Subtle mystic glow behind elemental orbs
      if (rig.style === 'orb') {
        ctx.save();
        ctx.globalAlpha = 0.28 + Math.sin(time * 8) * 0.1;
        ctx.fillStyle = TYPE_META[weapon.type].color;
        ctx.beginPath();
        ctx.arc(0, 0, rig.w * 0.56, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.drawImage(finishedObject(heldImg), -rig.w * 0.5, -rig.h * 0.5, rig.w, rig.h);
      // Apply dynamic flash/charge highlight to the held weapon so it shares lighting with the character!
      if (light && (light.power > 0.05 || charge > 0.15)) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        if (light.power > 0.05) {
          const [fr, fg, fb] = light.flash;
          ctx.globalAlpha = Math.min(0.45, light.power * 0.42);
          ctx.fillStyle = `rgb(${Math.round(fr * 255)},${Math.round(fg * 255)},${Math.round(fb * 255)})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, rig.w * 0.44, rig.h * 0.42, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        if (charge > 0.15) {
          ctx.globalAlpha = charge * 0.25;
          ctx.fillStyle = rig.muzzleColor ?? '#FDE047';
          ctx.beginPath();
          ctx.ellipse(rig.w * 0.18, 0, rig.w * 0.34, rig.h * 0.34, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();

      // Dynamic barrel muzzle energy/flame build-up while charging launchers!
      if (rig.style === 'launcher' && charge > 0.05 && rig.muzzleX !== undefined && rig.muzzleY !== undefined) {
        const mx = rig.muzzleX + animX;
        const my = rig.muzzleY + animY;
        const glowR = 3.5 + charge * 7 + Math.sin(time * 40) * 1.3;
        ctx.save();
        ctx.globalAlpha = 0.5 + charge * 0.45;
        ctx.fillStyle = rig.muzzleColor ?? '#FACC15';
        ctx.beginPath();
        ctx.arc(mx, my, glowR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(mx, my, glowR * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Radio signal waves on Thunder walkie-talkie when aiming an airstrike!
      if (weaponId === 'thunder' && showAim) {
        const wave = (time * 2.2) % 1;
        ctx.save();
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = 1 - wave;
        ctx.beginPath();
        ctx.arc(rig.offsetX - 3, rig.offsetY - 12, 4 + wave * 11, -Math.PI * 0.85, -Math.PI * 0.15);
        ctx.stroke();
        ctx.restore();
      }

      // Draw floating cartoon hands on the weapon's real grip positions!
      for (let i = 0; i < rig.hands.length; i++) {
        const [hx, hy] = rig.hands[i];
        drawHand(hx + animX * 0.75, hy + animY * 0.65);
      }

      ctx.restore();
      return;
    }

    // Fallback procedural weapon art (only while image loads or in headless test environments)
    // Machworm extra floating fists on melee weapons!
    if (skin.visuals.extraHands === 4 && weapon.isMelee) {
      drawHand(8, -11);
      drawHand(11, 10);
    }

    if (weaponId === 'flamethrower' || weaponId === 'hydro_pump') {
      // Bazooka / Hydro cannon tube
      ctx.fillStyle = weaponId === 'flamethrower' ? '#EA580C' : '#2563EB';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-8, -5, 26, 9, 3);
      ctx.fill();
      ctx.stroke();
      // Flared muzzle
      ctx.fillStyle = weaponId === 'flamethrower' ? '#FACC15' : '#38BDF8';
      ctx.fillRect(15, -6, 5, 11);
      ctx.strokeRect(15, -6, 5, 11);
      drawHand(2, 4);
      drawHand(11, 4);
    } else if (
      weaponId === 'seed_bomb' ||
      weaponId === 'sludge_bomb' ||
      weaponId === 'draco_meteor' ||
      weaponId === 'super_pokeball'
    ) {
      const orbColor =
        weaponId === 'seed_bomb'
          ? '#22C55E'
          : weaponId === 'sludge_bomb'
            ? '#9333EA'
            : weaponId === 'draco_meteor'
              ? '#6366F1'
              : '#EC4899';
      ctx.fillStyle = orbColor;
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(13, 0, weaponId === 'super_pokeball' ? 7 : 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (weaponId === 'super_pokeball') {
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(10, -10, 6, 3);
      }
      drawHand(9, 4);
    } else if (weaponId === 'shadow_ball') {
      const pulse = 5 + Math.sin(time * 14) * 1.2;
      ctx.fillStyle = '#5B21B6';
      ctx.strokeStyle = '#C084FC';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(14, 0, pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawHand(8, -5);
      drawHand(8, 5);
    } else if (weaponId === 'iron_tail') {
      // Metallic baseball bat / iron tail blade
      ctx.fillStyle = '#CBD5E1';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(4, -2);
      ctx.lineTo(24, -6);
      ctx.lineTo(26, 2);
      ctx.lineTo(4, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawHand(6, 2);
    } else if (weaponId === 'dig') {
      // Spinning rock drill
      const spin = Math.sin(time * 30) * 1.5;
      ctx.fillStyle = '#B45309';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(5, -6);
      ctx.lineTo(24, spin);
      ctx.lineTo(5, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawHand(5, 5);
    } else if (weaponId === 'vine_whip') {
      ctx.strokeStyle = '#15803D';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.quadraticCurveTo(13, -5, 20, 0);
      ctx.stroke();
      drawHand(6, 2);
    } else if (weaponId === 'hyper_beam') {
      // Golden energy cannon
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-4, -6, 22, 12, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(18, 0, 4.5 + Math.sin(time * 18) * 1.5, 0, Math.PI * 2);
      ctx.fill();
      drawHand(6, 6);
    } else {
      // Radio / Psychic beacon / Voltorb held
      ctx.fillStyle = weaponId === 'rolling_voltorb' ? '#EF4444' : '#38BDF8';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(12, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawHand(7, 4);
    }

    ctx.restore();
  }

  /**
   * Draws active Látigo Cepa rope.
   */
  static drawVineRope(
    ctx: CanvasRenderingContext2D,
    worm: WormEntity,
    drawX: number = worm.x,
    drawY: number = worm.y,
  ): void {
    if (!worm.rope.active) return;
    const endX = worm.rope.shooting ? worm.rope.tipX : worm.rope.anchorX;
    const endY = worm.rope.shooting ? worm.rope.tipY : worm.rope.anchorY;

    ctx.save();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(drawX, drawY - 4);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    ctx.strokeStyle = '#22C55E';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Small leaves along vine
    const dx = endX - drawX;
    const dy = endY - (drawY - 4);
    const steps = Math.max(2, Math.floor(Math.hypot(dx, dy) / 36));
    const leafImg = assetLoader.getExtraProjectile('vine_leaf');
    const anchorImg = assetLoader.getExtraProjectile('vine_anchor');
    const ropeAngle = Math.atan2(dy, dx);
    if (leafImg) {
      const lw = 11;
      const lh = (lw * leafImg.naturalHeight) / leafImg.naturalWidth;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        ctx.save();
        ctx.translate(drawX + dx * t, drawY - 4 + dy * t);
        ctx.rotate(ropeAngle + (i % 2 === 0 ? -0.9 : 0.9));
        ctx.drawImage(leafImg, 0, -lh * 0.5, lw, lh);
        ctx.restore();
      }
    }
    if (anchorImg) {
      const aw = 20;
      const ah = aw * 174 / 242;
      ctx.save();
      ctx.translate(endX, endY);
      ctx.rotate(ropeAngle);
      // Bud (right side of the art) points along the rope, toward the anchor point
      ctx.drawImage(anchorImg, 0, 0, 242, 174, -aw * 0.7, -ah * 0.5, aw, ah);
      ctx.restore();
      ctx.restore();
      return;
    }
    ctx.fillStyle = '#4ADE80';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.2;
    for (let i = 1; i < (leafImg ? 0 : steps); i++) {
      const t = i / steps;
      ctx.beginPath();
      ctx.ellipse(
        drawX + dx * t,
        drawY - 4 + dy * t,
        4.5,
        2.2,
        i % 2 === 0 ? 0.6 : -0.6,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
    }

    // Anchor bud
    ctx.fillStyle = '#15803D';
    ctx.beginPath();
    ctx.arc(endX, endY, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Draws Hyper Beam charging core and full vaporization beam.
   */
  static drawHyperBeam(
    ctx: CanvasRenderingContext2D,
    beam: HyperBeamState,
    time: number,
  ): void {
    ctx.save();
    if (beam.phase === 'charging') {
      const progress = Math.max(0, Math.min(1, 1 - beam.timer / 0.8));
      const r = (8 + progress * 22 + Math.sin(time * 40) * 3) * 1.6;
      const orb = assetLoader.getExtraProjectile('hyper_beam');
      const spr = getHyperBeamChargeSprite();
      if (orb) {
        if (spr) ctx.drawImage(spr, beam.originX - r * 1.25, beam.originY - r * 1.25, r * 2.5, r * 2.5);
        ctx.translate(beam.originX, beam.originY);
        ctx.rotate(time * 3);
        ctx.drawImage(orb, 0, 0, 244, 244, -r, -r, r * 2, r * 2);
      } else if (spr) {
        ctx.drawImage(spr, beam.originX - r, beam.originY - r, r * 2, r * 2);
      } else {
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(beam.originX, beam.originY, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const alpha = Math.min(1, beam.timer / 0.3);
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';

      // Outer golden glow
      ctx.strokeStyle = '#F97316';
      ctx.lineWidth = beam.width + 14;
      ctx.beginPath();
      ctx.moveTo(beam.originX, beam.originY);
      ctx.lineTo(beam.endX, beam.endY);
      ctx.stroke();

      // Mid yellow beam
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = beam.width;
      ctx.stroke();

      // Blazing white core
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = beam.width * 0.45;
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Draws all active projectiles in flight / rolling / ticking.
   */
  static drawProjectile(
    ctx: CanvasRenderingContext2D,
    proj: ProjectileEntity,
    time: number,
    drawX: number = proj.x,
    drawY: number = proj.y,
  ): void {
    ctx.save();
    ctx.translate(drawX, drawY);

    if (proj.kind === 'voltorb') {
      const spr = assetLoader.getProjectile('rolling_voltorb');
      if (spr) {
        // Urgent warning pulse right before self-destruct!
        if (proj.fuse > 0 && proj.fuse <= 1.5) {
          const warnPulse = 0.25 + Math.abs(Math.sin(time * 24)) * 0.45;
          ctx.fillStyle = `rgba(239, 68, 68, ${warnPulse.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(0, 0, proj.radius * 1.55, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.save();
        ctx.rotate(proj.rotation);
        const size = proj.radius * 2.55;
        ctx.drawImage(finishedObject(spr), -size * 0.5, -size * 0.5, size, size);
        ctx.restore();
        WeaponRenderer.drawFuseBadge(ctx, proj.fuse);
        ctx.restore();
        return;
      }

      // Fallback procedural Rolling Voltorb
      ctx.save();
      ctx.rotate(proj.rotation);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, proj.radius, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, proj.radius, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = '#EF4444';
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, proj.radius, 0, Math.PI * 2);
      ctx.stroke();

      // Angry eyes
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-5, -4);
      ctx.lineTo(-1, -1);
      ctx.lineTo(-5, -1);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(5, -4);
      ctx.lineTo(1, -1);
      ctx.lineTo(5, -1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Fuse countdown badge
      WeaponRenderer.drawFuseBadge(ctx, proj.fuse);
      ctx.restore();
      return;
    }

    if (proj.kind === 'holy') {
      // Súper Pokéball with golden halo!
      if (proj.holyStopped) {
        const haloPulse = 15 + Math.sin(time * 22) * 3;
        ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
        ctx.beginPath();
        ctx.arc(0, 0, haloPulse + 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, haloPulse, 0, Math.PI * 2);
        ctx.stroke();
      }
      const spr = assetLoader.getProjectile('super_pokeball');
      if (spr) {
        ctx.save();
        // Settle upright during divine choir countdown, spin while flying!
        ctx.rotate(proj.holyStopped ? Math.sin(time * 16) * 0.08 : proj.rotation);
        const size = proj.radius * 2.75;
        ctx.drawImage(finishedObject(spr), -size * 0.5, -size * 0.5, size, size);
        ctx.restore();
        ctx.restore();
        return;
      }

      ctx.rotate(proj.rotation);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, proj.radius, 0, Math.PI * 2);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, proj.radius, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = '#EC4899';
      ctx.fill();
      ctx.stroke();
      // Gold band + center button
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-proj.radius, 0);
      ctx.lineTo(proj.radius, 0);
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (proj.kind === 'lightning_bolt') {
      ctx.rotate(proj.rotation);
      const boltImg = assetLoader.getExtraProjectile('thunder');
      if (boltImg) {
        const w = 40;
        const h = (w * boltImg.naturalHeight) / boltImg.naturalWidth;
        ctx.drawImage(boltImg, -w * 0.6, -h * 0.5, w, h);
        ctx.restore();
        return;
      }
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-18, -3);
      ctx.lineTo(-4, 4);
      ctx.lineTo(4, -4);
      ctx.lineTo(16, 0);
      ctx.stroke();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (proj.kind === 'piercing') {
      const r = (proj.radius + Math.sin(time * 25) * 1.3) * 1.6;
      const aura = getShadowBallSprite();
      if (aura) {
        ctx.drawImage(aura, -r * 1.15, -r * 1.15, r * 2.3, r * 2.3);
      }
      const spr = assetLoader.getProjectile('shadow_ball');
      if (spr) {
        ctx.save();
        ctx.rotate(time * 8);
        const size = proj.radius * 2.7;
        ctx.drawImage(finishedObject(spr), -size * 0.5, -size * 0.5, size, size);
        ctx.restore();
      } else if (!aura) {
        ctx.fillStyle = '#7C3AED';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (proj.weaponId === 'flamethrower') {
      ctx.rotate(proj.rotation);
      const fireImg = assetLoader.getExtraProjectile('flamethrower');
      if (fireImg) {
        const w = 30 * (1 + Math.sin(time * 30) * 0.06);
        const h = (w * fireImg.naturalHeight) / fireImg.naturalWidth;
        // The sprite's nose is on the right: keep it at the projectile's position
        ctx.drawImage(fireImg, -w * 0.72, -h * 0.5, w, h);
        ctx.restore();
        return;
      }
      // Fiery rocket projectile
      ctx.fillStyle = '#F97316';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 9, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(3, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (proj.weaponId === 'hydro_pump') {
      ctx.rotate(proj.rotation);
      const jetImg = assetLoader.getExtraProjectile('hydro_pump');
      if (jetImg) {
        const w = 32;
        // The bottom half of the source is transparent. Centre the jet on its trajectory.
        const h = w * 98 / 244;
        ctx.drawImage(jetImg, 0, 0, 244, 98, -w * 0.78, -h * 0.5, w, h);
        ctx.restore();
        return;
      }
      ctx.fillStyle = '#38BDF8';
      ctx.strokeStyle = '#1D4ED8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.ellipse(2, -1, 5, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Draco Meteor fragments: the flaming rock sprite, turned to face its fall
    if (proj.kind === 'cluster_child' && proj.weaponId === 'draco_meteor') {
      const fragImg = assetLoader.getExtraProjectile('draco_meteor_cluster');
      if (fragImg) {
        // The art travels toward the lower left (3π/4); align that with the velocity
        const heading = Math.atan2(proj.vy, proj.vx);
        ctx.rotate(heading - Math.PI * 0.75);
        const size = Math.max(16, proj.radius * 3.4);
        ctx.drawImage(fragImg, 33, 29, 132, 132, -size * 0.32, -size * 0.68, size, size);
        if (proj.fuse > 0) {
          ctx.rotate(-(heading - Math.PI * 0.75));
          WeaponRenderer.drawFuseBadge(ctx, proj.fuse);
        }
        ctx.restore();
        return;
      }
    }

    // Grenades (Seed Bomb, Sludge Bomb, Draco Meteor, cluster children)
    const grenadeSpr = hasProjectileSprite(proj.weaponId)
      ? assetLoader.getProjectile(proj.weaponId)
      : null;

    if (grenadeSpr) {
      ctx.save();
      if (proj.weaponId === 'sludge_bomb' && proj.stuck) {
        // Subtle toxic splat squash when stuck to terrain!
        const squelch = 1 + Math.sin(time * 16) * 0.06;
        ctx.scale(1.16 * squelch, 0.86 / squelch);
      } else {
        ctx.rotate(proj.rotation);
      }
      const mult = proj.kind === 'cluster_child' ? 2.5 : 2.85;
      const size = Math.max(14, proj.radius * mult);
      ctx.drawImage(finishedObject(grenadeSpr), -size * 0.5, -size * 0.5, size, size);
      ctx.restore();
    } else {
      ctx.save();
      ctx.rotate(proj.rotation);
      const fill =
        proj.weaponId === 'seed_bomb'
          ? '#22C55E'
          : proj.weaponId === 'sludge_bomb'
            ? '#9333EA'
            : '#6366F1';
      ctx.fillStyle = fill;
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, proj.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Accent detail
      ctx.fillStyle =
        proj.weaponId === 'seed_bomb'
          ? '#BBF7D0'
          : proj.weaponId === 'sludge_bomb'
            ? '#E879F9'
            : '#F97316';
      ctx.beginPath();
      ctx.arc(-2, -2, proj.radius * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (proj.fuse > 0) {
      WeaponRenderer.drawFuseBadge(ctx, proj.fuse);
    }

    ctx.restore();
  }

  private static drawFuseBadge(ctx: CanvasRenderingContext2D, fuse: number): void {
    ctx.save();
    ctx.font = '900 11px ui-rounded, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = `${Math.max(1, Math.ceil(fuse))}`;
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-8, -22, 16, 14, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = fuse <= 1.2 ? '#EF4444' : '#FFFFFF';
    ctx.fillText(label, 0, -15);
    ctx.restore();
  }
}
