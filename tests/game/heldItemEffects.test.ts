import { describe, expect, it } from 'vitest';
import { getHeldItemById, HELD_ITEMS, heldItemEffects, heldItemEffectsText } from '../../src/data/heldItems';

describe('held item effect summary', () => {
  it('lists every modifier the simulation applies, with its sign', () => {
    const vest = heldItemEffects(getHeldItemById('assault_vest')).map((e) => e.text);
    expect(vest).toEqual(
      expect.arrayContaining(['−18% daño recibido', '+20 HP máx.', '−20% velocidad', '−12% empuje recibido', '−8% salto', '−15% arrastre del viento']),
    );
    const orb = heldItemEffects(getHeldItemById('life_orb'));
    expect(orb).toEqual([
      { text: '+25% daño causado', good: true },
      { text: '−8 HP por disparo', good: false },
    ]);
  });

  it('gives every equippable item at least one effect and none to "no item"', () => {
    for (const item of HELD_ITEMS) {
      if (item.id === 'none') expect(heldItemEffects(item)).toEqual([]);
      else expect(heldItemEffects(item).length).toBeGreaterThan(0);
    }
    expect(heldItemEffectsText(getHeldItemById('none'), 'en')).toBe('No effect');
  });
});
