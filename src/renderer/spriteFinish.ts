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
  const line = character ? 3 : 2;
  for (let y = 0; y < h; y++) {
    const above = Math.max(0, y - rim) * w;
    const below = Math.min(h - 1, y + rim) * w;
    const top = Math.max(0, 0.55 - y / h);
    const base = Math.max(0, y / h - 0.58);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const j = i * 4;
      if (alpha[i] < 32) {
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
      const tone = 1.08 + top * 0.17 - base * 0.52 - shadow * 0.14;
      // Preserve the ink on character outlines, especially around the face.
      const brightness = pixels[j] + pixels[j + 1] + pixels[j + 2];
      const pigment = Math.min(1, Math.max(0, (brightness - 95) / 180));
      const shine = light * (character ? pigment : Math.min(1, brightness / 220));
      const bounce = character ? shadow * pigment : 0;
      pixels[j] = pixels[j] * tone + shine * 65;
      pixels[j + 1] = pixels[j + 1] * tone + shine * 55 + bounce * 22;
      pixels[j + 2] = pixels[j + 2] * tone + shine * 38 + base * 42 + shadow * 10 + bounce * 48;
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
  const ctx = canvas.getContext('2d');
  if (!ctx) return img;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  finishSprite(ctx, false);
  objects.set(img, canvas);
  return canvas;
}
