// Capture scenery at the waterline, before labels, aim guides and effects.
// A small fixed strip keeps the cost independent of the screen's backing resolution.
export class Reflection {
  private strip?: CanvasRenderingContext2D;
  private ultra = false;
  private left = 0;
  private span = 0;

  private level = 0;
  private sampledAt = -Infinity;
  private version = -1;
  private terrain?: HTMLCanvasElement;
  private scale = 0;
  private originY = 0;

  capture(ctx: CanvasRenderingContext2D, level: number, minX: number, maxX: number,
    terrain: HTMLCanvasElement, version: number, time: number, ultra = false) {
    if (ultra !== this.ultra) {
      this.dispose();
      this.ultra = ultra;
    }
    if (!this.strip) {
      const canvas = document.createElement('canvas');
      canvas.width = ultra ? 1536 : 768;
      canvas.height = ultra ? 320 : 80;
      this.strip = canvas.getContext('2d') ?? undefined;
    }
    const strip = this.strip;
    if (!strip) return;
    const { a, d, e, f } = ctx.getTransform();
    // Ripples still animate every frame. When the view is settled only the
    // ambient particles move in this strip, so High refreshes their reflection at 10 Hz.
    const age = time - this.sampledAt;
    const span = maxX - minX;
    if (!ultra && age >= 0 && age < .1 && terrain === this.terrain && version === this.version
      && level === this.level && Math.abs(minX - this.left) < 1 && Math.abs(span - this.span) < 1
      && Math.abs(a - this.scale) * span < 1 && Math.abs(f - this.originY) < 1) return;
    this.sampledAt = time;
    this.level = level;
    this.version = version;
    this.terrain = terrain;
    this.scale = a;
    this.originY = f;
    this.left = minX;
    this.span = span;
    // ULTRA captures the submerged scenery too, before any HUD or characters.
    const { width, height } = strip.canvas;
    strip.imageSmoothingQuality = 'medium';
    strip.clearRect(0, 0, width, height);
    strip.drawImage(ctx.canvas, minX * a + e, (level - 240) * d + f, this.span * a, (ultra ? 320 : 240) * d,
      0, 0, width, height);
  }

  draw(ctx: CanvasRenderingContext2D, level: number, time: number, visibleDepth = Infinity) {
    if (!this.strip || !this.span || visibleDepth <= 0) return;
    ctx.save();
    // Rippled water slices are soft and translucent: bilinear avoids 23-56 bicubic passes/frame.
    ctx.imageSmoothingQuality = 'medium';
    ctx.translate(0, level);
    const canvas = this.strip.canvas;
    if (this.ultra) {
      for (let y = 0; y < 72 && y < visibleDepth; y += 4) {
        const shift = Math.sin(time * 3 + y * .21) * (3 + y * .09);
        ctx.globalAlpha = .38 * (1 - y / 72);
        ctx.drawImage(canvas, 0, 240 + y, canvas.width, 4, this.left + shift, y, this.span, 4.5);
      }
    }
    ctx.scale(1, -1);
    // Wider, more distorted ripples farther from the shore.
    for (let y = 0; y < 80 && y < visibleDepth;) {
      const h = Math.min(80 - y, (this.ultra ? 1 : 2) + (y >> 4));
      const drift = Math.sin(y * .57 + time * 2.8) + .55 * Math.cos(y * 1.65 - time * 1.7);
      ctx.globalAlpha = (this.ultra ? .72 : .52) * (1 - y / 80);
      const scale = this.ultra ? 3 : 1;
      ctx.drawImage(canvas, 0, (80 - y - h) * scale, canvas.width, h * scale,
        this.left + drift * (2 + y * .21), -y - h, this.span, h + .5);
      y += h;
    }
    ctx.restore();
  }

  reset() {
    this.terrain = undefined;
    this.span = 0;
  }

  dispose() {
    if (this.strip) {
      this.strip.canvas.width = 0;
      this.strip.canvas.height = 0;
    }
    this.strip = undefined;
    this.reset();
  }
}
