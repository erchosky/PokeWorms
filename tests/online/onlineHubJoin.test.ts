import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeJoinCode } from '../../src/store/online/matchmakingActions';
import { loadSavedOnlineProfile } from '../../src/net/onlineStorage';

describe('normalizeJoinCode (one code box for rooms and groups)', () => {
  it('accepts the bare 6-char code in any case and spacing', () => {
    expect(normalizeJoinCode('abc234')).toBe('ABC234');
    expect(normalizeJoinCode('  ab c2 34 ')).toBe('ABC234');
  });

  it('strips the visible "PKW·" prefix however it was typed', () => {
    expect(normalizeJoinCode('PKW·9BN3LG')).toBe('9BN3LG');
    expect(normalizeJoinCode('pkw-5erzcn')).toBe('5ERZCN');
    expect(normalizeJoinCode('PKW 5ERZCN')).toBe('5ERZCN');
  });

  it('keeps a real code that happens to start with PKW', () => {
    expect(normalizeJoinCode('PKWAB2')).toBe('PKWAB2');
  });

  it('extracts the code from a pasted invite link', () => {
    expect(normalizeJoinCode('https://pokeworms.example/?sala=ABC234')).toBe('ABC234');
    expect(normalizeJoinCode('http://localhost:5173/?x=1&grupo=zz9yy8#top')).toBe('ZZ9YY8');
  });

  it('rejects broken invites without throwing or passing partial codes to the server', () => {
    for (const raw of ['?sala=%', '?grupo=%E0%A4%A', '?sala=&x=ABC234', 'abc', 'PKW·ABC1234']) {
      expect(normalizeJoinCode(raw)).toBe('');
    }
    expect(normalizeJoinCode('?sala=PKW%C2%B7abc234')).toBe('ABC234');
  });

  it('returns an empty string when there is nothing usable', () => {
    expect(normalizeJoinCode('  ·-  ')).toBe('');
  });
});

describe('loadSavedOnlineProfile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the same random guest name on every call (store and client agree)', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
        removeItem: (k: string) => void data.delete(k),
      },
    });
    const first = loadSavedOnlineProfile();
    const second = loadSavedOnlineProfile();
    expect(second.name).toBe(first.name);
    expect(second.skinId).toBe(first.skinId);
  });
});
