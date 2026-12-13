// Bake key light, cool bounce and silhouette ink once, never during the animation loop.
export function finishSprite(ctx: CanvasRenderingContext2D, character: boolean): void {
  const { width: w, height: h } = ctx.canvas;
  let image: ImageData;
  try {
    image = ctx.getImageData(0, 0, w, h);
  } catch {
    return; // Cross-origin image, keep the original drawing.
  }
  const pixels = image.data;
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[4 * i + 3];
  const rim = Math.max(2, Math.round(Math.min(w, h) * 0.045));
  // Most character art already contains dark linework. Add a narrow ink seal
  // and a softer outer light instead of stamping a second heavy black contour.
  const line = 2;
  const seal = Math.max(1, Math.round(w / 144));
  const fringe = Math.max(2, Math.round(w / 52));
  const coverage = (x: number, y: number, r: number) => {
    const l = Math.max(0, x - r), right = Math.min(w - 1, x + r);
    const t = Math.max(0, y - r) * w, b = Math.min(h - 1, y + r) * w;
    const d = Math.round(r * 0.707);
    const dl = Math.max(0, x - d), dr = Math.min(w - 1, x + d);
    const dt = Math.max(0, y - d) * w, db = Math.min(h - 1, y + d) * w;
    return Math.max(alpha[t + x], alpha[b + x], alpha[y * w + l], alpha[y * w + right],
      alpha[dt + dl], alpha[dt + dr], alpha[db + dl], alpha[db + dr]);
  };
  for (let y = 0; y < h; y++) {
    const above = Math.max(0, y - rim) * w;
    const below = Math.min(h - 1, y + rim) * w;
    const top = Math.max(0, 0.55 - y / h);
    const base = Math.max(0, y / h - 0.58);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const j = i * 4;
      if (character && alpha[i] < 255) {
        const ink = coverage(x, y, seal) / 255;
        const edge = coverage(x, y, fringe) / 255;
        const a = alpha[i] / 255;
        const dark = (1 - a) * ink;
        const glint = (1 - a - dark) * edge * (0.18 + 0.68 * top);
        const opacity = a + dark + glint;
        if (!opacity) continue;
        pixels[j] = (pixels[j] * a + 15 * dark + 170 * glint) / opacity;
        pixels[j + 1] = (pixels[j + 1] * a + 18 * dark + 226 * glint) / opacity;
        pixels[j + 2] = (pixels[j + 2] * a + 40 * dark + 255 * glint) / opacity;
        pixels[j + 3] = opacity * 255;
        if (alpha[i] < 128) continue;
      } else if (alpha[i] < 32) {
        const edge = Math.max(x >= line ? alpha[i - line] : 0, x < w - line ? alpha[i + line] : 0,
          y >= line ? alpha[i - line * w] : 0, y < h - line ? alpha[i + line * w] : 0);
        if (edge > 80) {
          pixels[j] = 15;
          pixels[j + 1] = 18;
          pixels[j + 2] = 40;
          pixels[j + 3] = edge * 0.92;
        }
        continue;
      }
      const light = 1 - alpha[above + Math.max(0, x - rim)] / 255;
      const shadow = 1 - alpha[below + Math.min(w - 1, x + rim)] / 255;
      const tone = character ? 1.035 + top * .12 - base * .45 - shadow * .11 : 1.08 + top * 0.17 - base * 0.52 - shadow * 0.14;
      // Preserve the ink on character outlines, especially around the face.
      const brightness = pixels[j] + pixels[j + 1] + pixels[j + 2];
      const pigment = Math.min(1, Math.max(0, (brightness - 95) / 180));
      const shine = light * (character ? pigment : Math.min(1, brightness / 220));
      const bounce = character ? shadow * pigment : 0;
      if (character) {
        // Preserve the artist's highlights and deepen midtones without tinting black ink.
        const contrast = (brightness / 3 - 120) * 0.09 * pigment;
        const warm = shine * (1 - brightness / 765);
        pixels[j] = pixels[j] * tone + contrast + warm * 92;
        pixels[j + 1] = pixels[j + 1] * tone + contrast + warm * 76 + bounce * 26;
        pixels[j + 2] = pixels[j + 2] * tone + contrast + warm * 46 + base * 40 + bounce * 64;
        continue;
      }
      pixels[j] = pixels[j] * tone + shine * 65;
      pixels[j + 1] = pixels[j + 1] * tone + shine * 55;
      pixels[j + 2] = pixels[j + 2] * tone + shine * 38 + base * 42 + shadow * 10;
    }
  }
  ctx.putImageData(image, 0, 0);
}

const objects = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
export function finishedObject(img: HTMLImageElement): HTMLCanvasElement | HTMLImageElement {
  const cached = objects.get(img);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, 128 / Math.max(img.naturalWidth, img.naturalHeight));
  canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
  // Prepared the first time a weapon or item appears, mid-match: a CPU-backed
  // canvas reads its pixels at once, where a GPU one waited 100 ms behind a 4K frame.
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return img;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  finishSprite(ctx, false);
  objects.set(img, canvas);
  return canvas;
}
