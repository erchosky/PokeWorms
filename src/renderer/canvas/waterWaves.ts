// Visual displacement only. Water damage and collisions always use engine.waterLevel.
export class WaterWaves {
  private waves: { x: number; age: number; strength: number }[] = [];

  /** 7.5 px of base swell plus the displacement below and a 2 px half-stroke. */
  get crestMargin(): number {
    return this.waves.length ? 28 : 11;
  }

  add(x: number, strength: number) {
    if (this.waves.length === 6) this.waves.shift();
    this.waves.push({ x, age: 0, strength: Math.min(1.6, Math.max(.25, strength)) });
  }

  advance(dt: number) {
    for (const w of this.waves) w.age += dt;
    while (this.waves.length && this.waves[0].age >= 2) this.waves.shift();
  }

  height(x: number, time: number) {
    let displacement = Math.sin(x * .092 - time * 3) * .85;
    for (const w of this.waves) {
      const distance = Math.abs(x - w.x) - w.age * 154;
      if (Math.abs(distance) >= 70) continue;
      const envelope = (1 - Math.abs(distance) / 70) * (1 - w.age * .5);
      displacement -= Math.cos(distance * .128) * envelope * envelope * w.strength * 11;
    }
    return Math.max(-18, Math.min(18, displacement));
  }
}
