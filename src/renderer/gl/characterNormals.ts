import { MATERIAL_PARAMS, type CharacterMaterialClass } from '../pokemonProfiles';

// Separable box filter with transparent borders. Two passes approximate a soft bevel.
function blur(src: Float32Array, tmp: Float32Array, n: number, radius: number) {
  const divisor = 2 * radius + 1;
  for (let y = 0; y < n; y++) {
    const row = y * n;
    let sum = 0;
    for (let x = -radius; x < n; x++) {
      if (x + radius < n) sum += src[row + x + radius];
      if (x > radius) sum -= src[row + x - radius - 1];
      if (x >= 0) tmp[row + x] = sum / divisor;
    }
  }
  for (let x = 0; x < n; x++) {
    let sum = 0;
    for (let y = -radius; y < n; y++) {
      if (y + radius < n) sum += tmp[(y + radius) * n + x];
      if (y > radius) sum -= tmp[(y - radius - 1) * n + x];
      if (y >= 0) src[y * n + x] = sum / divisor;
    }
  }
}

/**
 * Bake a tangent-space normal map from the silhouette and painted detail.
 * When `material` is supplied, adapts bevel sharpness and micro-facet detail
 * (crisp metallic/crystal/shell facets vs soft organic/fur/spectral gradients).
 */
export function characterNormals(
  pixels: Uint8ClampedArray,
  size: number,
  material: CharacterMaterialClass = 'organic',
) {
  const count = size * size;
  const body = new Float32Array(count), detail = new Float32Array(count), tmp = new Float32Array(count);
  const result = new Uint8Array(count * 4);
  const mp = MATERIAL_PARAMS[material];
  for (let i = 0; i < count; i++) {
    const j = i * 4;
    // Ignore the translucent outline when measuring the volume of the body.
    const a = pixels[j + 3] / 255;
    body[i] = a * a;
    const lum = (.3 * pixels[j] + .59 * pixels[j + 1] + .11 * pixels[j + 2]) / 255;
    // Metal & crystal react strongly to luminance steps (panel seams / crystal facets).
    detail[i] = body[i] * (mp.facetPower > 1.1 ? Math.pow(lum, mp.facetPower * 0.72) : lum);
  }
  const broad = Math.max(1, Math.round(size * (mp.facetPower > 1.2 ? .044 : .058)));
  const fine = Math.max(1, Math.round(size * (mp.facetPower > 1.2 ? .010 : .014)));
  for (let i = 0; i < 2; i++) {
    blur(body, tmp, size, broad);
    blur(detail, tmp, size, fine);
  }
  const slope = (lo: number, hi: number) =>
    (body[lo] - body[hi]) * broad * mp.broadWeight + (detail[lo] - detail[hi]) * fine * mp.fineWeight;
  for (let i = 0; i < count; i++) {
    let dx = slope(i % size ? i - 1 : i, (i + 1) % size ? i + 1 : i);
    let dy = slope(i < size ? i : i - size, i >= count - size ? i : i + size);
    if (material === 'fur') {
      // Subtle directional micro-anisotropy breaks up uniform pillow highlights on fur skins.
      const x = i % size;
      const y = (i / size) | 0;
      const strand = Math.sin(x * 0.85 + y * 0.25) * 0.14;
      dx += strand;
      dy += strand * 0.45;
    } else if (material === 'crystal') {
      // Quantize subtle mid-slope steps slightly for crystalline facet glints.
      dx = Math.sign(dx) * Math.pow(Math.abs(dx), 0.92);
      dy = Math.sign(dy) * Math.pow(Math.abs(dy), 0.92);
    }
    const k = 127.5 / Math.sqrt(1 + dx * dx + dy * dy);
    result[i * 4] = Math.round(127.5 + dx * k);
    result[i * 4 + 1] = Math.round(127.5 + dy * k);
    result[i * 4 + 2] = Math.round(127.5 + k);
    result[i * 4 + 3] = pixels[i * 4 + 3];
  }
  return result;
}
