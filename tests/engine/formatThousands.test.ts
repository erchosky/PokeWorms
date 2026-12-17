import { describe, expect, it } from 'vitest';
import { formatThousandsEs } from '../../src/engine/MatchStats';

describe('formatThousandsEs', () => {
  it('writes whole numbers exactly like toLocaleString("es-ES")', () => {
    const values = [0, 7, 42, 999, 1000, 1234, 9999, 10000, 12345, 99999, 100000, 123456, 1234567, 98765432, -5, -1234, -12345];
    for (const n of values) expect(formatThousandsEs(n)).toBe(n.toLocaleString('es-ES'));
  });

  it('rounds fractional pixel counts', () => {
    expect(formatThousandsEs(12345.6)).toBe('12.346');
  });
});
