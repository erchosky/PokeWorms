import { describe, expect, it } from 'vitest';
import { appleMobileVersion, detectDefaultQuality } from '../../src/renderer/graphicsQuality';

const IPHONE_17 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_16 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const MAC_SAFARI = IPAD_DESKTOP;
const XIAOMI = 'Mozilla/5.0 (Linux; Android 14; 2201123G) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

describe('detectDefaultQuality', () => {
  it('reads iOS and iPadOS versions, not Safari core counts', () => {
    expect(appleMobileVersion({ userAgent: IPHONE_17, hardwareConcurrency: 2, maxTouchPoints: 5 })).toBe(17);
    expect(appleMobileVersion({ userAgent: IPAD_DESKTOP, hardwareConcurrency: 4, maxTouchPoints: 5 })).toBe(18);
    expect(appleMobileVersion({ userAgent: MAC_SAFARI, hardwareConcurrency: 8, maxTouchPoints: 0 })).toBeNull();
    expect(appleMobileVersion({ userAgent: XIAOMI, hardwareConcurrency: 8, maxTouchPoints: 5 })).toBeNull();
  });

  it('puts modern iPhones and iPads on High even when Safari reports two cores', () => {
    expect(detectDefaultQuality({ userAgent: IPHONE_17, hardwareConcurrency: 2, maxTouchPoints: 5 })).toBe('high');
    expect(detectDefaultQuality({ userAgent: IPAD_DESKTOP, hardwareConcurrency: 4, maxTouchPoints: 5 })).toBe('high');
    expect(detectDefaultQuality({ userAgent: IPHONE_16, hardwareConcurrency: 2, maxTouchPoints: 5 })).toBe('medium');
  });

  it('keeps the core and memory hints elsewhere', () => {
    expect(detectDefaultQuality({ userAgent: MAC_SAFARI, hardwareConcurrency: 10, maxTouchPoints: 0 })).toBe('high');
    expect(detectDefaultQuality({ userAgent: XIAOMI, hardwareConcurrency: 8, maxTouchPoints: 5, deviceMemory: 4 })).toBe('medium');
    expect(detectDefaultQuality({ userAgent: XIAOMI, hardwareConcurrency: 2, maxTouchPoints: 5, deviceMemory: 2 })).toBe('low');
  });
});
