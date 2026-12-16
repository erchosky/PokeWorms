import { readGamepads } from '../engine/InputManager';
import { isTouchUi } from './inputMode';

/**
 * Calibrated vibration for phones (Vibration API, Android) and pads (Gamepad haptics, dual
 * rumble). Every pattern is short and soft: feedback, not noise. Off with the player's switch
 * and when the OS asks for reduced motion.
 */

const STORAGE_KEY = 'pokeworms_haptics_v1';

let enabled = readEnabled();

function readEnabled(): boolean {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function isHapticsEnabled(): boolean {
  return enabled;
}

export function setHapticsEnabled(on: boolean): void {
  enabled = on;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, on ? '1' : '0');
  } catch {
    // private mode: this session still honours it
  }
  if (!on) stopHaptics();
}

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

interface Rumble {
  /** Phone pattern (ms on/off). */
  phone: number | number[];
  /** Pad effect: duration in ms and motor strengths 0..1. */
  pad?: { ms: number; strong: number; weak: number };
}

function padActuators(): GamepadHapticActuator[] {
  const out: GamepadHapticActuator[] = [];
  for (const p of readGamepads()) {
    const act = (p as (Gamepad & { vibrationActuator?: GamepadHapticActuator }) | null)?.vibrationActuator;
    if (p && p.connected && act) out.push(act);
  }
  return out;
}

export function rumble(r: Rumble): void {
  if (!enabled || reducedMotion() || typeof navigator === 'undefined') return;
  if (r.pad) {
    for (const act of padActuators()) {
      try {
        void act.playEffect?.('dual-rumble', {
          duration: r.pad.ms,
          strongMagnitude: Math.max(0, Math.min(1, r.pad.strong)),
          weakMagnitude: Math.max(0, Math.min(1, r.pad.weak)),
        }).catch(() => {});
      } catch {
        // pad without haptics
      }
    }
  }
  // Chrome refuses (and logs) vibration before the first tap on the page
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  if (isTouchUi() && typeof navigator.vibrate === 'function' && activation?.hasBeenActive !== false) {
    try {
      navigator.vibrate(r.phone);
    } catch {
      // unsupported (iOS Safari): silently nothing
    }
  }
}

export function stopHaptics(): void {
  try {
    const activation = typeof navigator === 'undefined' ? undefined
      : (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && activation?.hasBeenActive !== false) {
      navigator.vibrate(0);
    }
  } catch {
    // ignore
  }
  for (const act of padActuators()) {
    try {
      void act.reset?.().catch(() => {});
    } catch {
      // ignore
    }
  }
}

/** Charging a shot: a tick that gets longer and stronger with the power (call ~8 times/s). */
export function hapticCharge(ratio: number): void {
  const r = Math.max(0, Math.min(1, ratio));
  rumble({ phone: Math.round(6 + r * 18), pad: { ms: 90, strong: r * 0.35, weak: 0.15 + r * 0.45 } });
}

/** Explosion: a dry thump scaled by the blast. */
export function hapticExplosion(intensity: number): void {
  const k = Math.max(0, Math.min(1, intensity / 22));
  rumble({ phone: Math.round(18 + k * 42), pad: { ms: Math.round(90 + k * 140), strong: 0.35 + k * 0.55, weak: 0.25 + k * 0.4 } });
}

/** KO / ring-out / Focus Sash: a heavy double hit. */
export function hapticCritical(): void {
  rumble({ phone: [70, 40, 110], pad: { ms: 260, strong: 1, weak: 0.7 } });
}

/** Last 5 seconds of the clock: a soft heartbeat. */
export function hapticHeartbeat(): void {
  rumble({ phone: [16, 90, 26], pad: { ms: 120, strong: 0.18, weak: 0.3 } });
}

/** Your signature move fires. */
export function hapticSignature(): void {
  rumble({ phone: [20, 30, 20, 30, 45], pad: { ms: 200, strong: 0.4, weak: 0.8 } });
}
