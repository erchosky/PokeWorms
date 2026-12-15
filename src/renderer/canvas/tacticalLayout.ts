/** Screen-space labels keep a separate anchor on the actual position of each worm. */
export interface MapLabel {
  x: number;
  y: number;
  left: number;
  top: number;
}

/**
 * Arrange nearby units left-to-right, keeping a group centred over its pins.
 * Try a higher row for a second group on the same cliff. Use the space below
 * the pins if there isn't room above them (short landscape screens).
 */
export function placeMapLabels(
  labels: MapLabel[], width: number, height: number, vw: number, top: number, bottom: number,
): void {
  const pitch = width + 5;
  const row = height + 5;
  const limit = Math.max(1, Math.floor((vw - 12) / pitch));
  labels.sort((a, b) => a.x - b.x || a.y - b.y);
  for (let first = 0; first < labels.length;) {
    let end = first + 1;
    let low = labels[first].y;
    let high = low;
    while (end < labels.length && end - first < limit) {
      const next = labels[end];
      if (next.x - labels[end - 1].x >= pitch ||
          Math.max(low, next.y) - Math.min(high, next.y) >= row) break;
      high = Math.min(high, next.y);
      low = Math.max(low, next.y);
      end++;
    }
    const span = (end - first) * pitch - 5;
    const center = (labels[first].x + labels[end - 1].x) / 2;
    const left = Math.max(6, Math.min(vw - span - 6, center - span / 2));
    const above = high - height - 23;
    const below = low + 19;
    let y = Math.max(top, Math.min(bottom - height, above));
    const fits = (candidate: number) => {
      if (candidate < top || candidate + height > bottom) return false;
      for (let i = 0; i < first; i++) {
        const prev = labels[i];
        if (prev.left + pitch > left && prev.left < left + span + 5 && Math.abs(prev.top - candidate) < row) return false;
      }
      return true;
    };
    for (let offset = 0; offset < bottom - top; offset += row) {
      if (fits(above - offset)) { y = above - offset; break; }
      if (fits(below + offset)) { y = below + offset; break; }
    }
    for (let i = first; i < end; i++) {
      labels[i].top = Math.round(y);
      labels[i].left = Math.round(left + (i - first) * pitch);
    }
    first = end;
  }
}
