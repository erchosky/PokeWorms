export const TILE = 512;
// The longest tap of the relief shader is 30 pixels away.
export const HALO = 32;

export interface Patch {
  x: number;
  y: number;
  right: number;
  bottom: number;
}

/** Local edits can straddle fixed tile boundaries. Pack them before issuing GPU work. */
export class ReliefRegions {
  readonly patches: Patch[] = [];
  private full = false;

  /** `tile` is the largest patch side in world pixels: half as much when baking at twice the resolution. */
  constructor(private readonly width: number, private readonly height: number, private readonly tile = TILE) {}

  /** The whole map is pending: a complete bake, not a list of edits. */
  get complete() { return this.full; }

  clear() {
    this.patches.length = 0;
    this.full = false;
  }

  invalidate(x = 0, y = 0, width = this.width, height = this.height) {
    if (this.full || width <= 0 || height <= 0) return;
    const tile = this.tile;
    const left = Math.max(0, Math.floor(x) - HALO);
    const top = Math.max(0, Math.floor(y) - HALO);
    const endX = Math.min(this.width, Math.ceil(x + width) + HALO);
    const endY = Math.min(this.height, Math.ceil(y + height) + HALO);
    if (!left && !top && endX === this.width && endY === this.height) {
      this.full = true;
      this.patches.length = 0;
    }
    for (let j = top; j < endY; j += tile) {
      for (let i = left; i < endX; i += tile) {
        const patch = { x: i, y: j, right: Math.min(i + tile, endX), bottom: Math.min(j + tile, endY) };
        if (!this.full && this.merge(patch)) continue;
        this.patches.push(patch);
      }
    }
    // A chain reaction must not cost more draw calls than a complete refresh.
    if (!this.full && this.patches.length >= Math.ceil(this.width / tile) * Math.ceil(this.height / tile)) {
      this.invalidate();
    }
  }

  private merge(patch: Patch) {
    for (const other of this.patches) {
      if (patch.x > other.right || patch.right < other.x || patch.y > other.bottom || patch.bottom < other.y) continue;
      const x = Math.min(patch.x, other.x), right = Math.max(patch.right, other.right);
      const y = Math.min(patch.y, other.y), bottom = Math.max(patch.bottom, other.bottom);
      if (right - x > this.tile || bottom - y > this.tile) continue;
      other.x = x;
      other.right = right;
      other.y = y;
      other.bottom = bottom;
      return true;
    }
    return false;
  }
}
