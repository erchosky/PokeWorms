import type { BiomeDef } from '../../data/biomes';
import type { TimeOfDay } from '../../engine/types';

// Painted once into the distant parallax strip. All geometry is in a 400-unit-high band.
export function paintLandmarks(
  g: CanvasRenderingContext2D, biome: BiomeDef, width: number, height: number, time: TimeOfDay,
): void {
  const scale = height / 400;
  const span = width / scale;
  const count = Math.max(3, Math.round(span / 235));
  const spacing = span / count;
  const id = biome.id;
  const path = (color: string, d: string) => {
    g.fillStyle = color;
    g.fill(new Path2D(d));
  };
  const rect = (color: string, x: number, y: number, w: number, h: number) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  const light = time === 'night' ? '#b7cafa' : time === 'dawn' ? '#ffd6bd' : '#f6ffff';
  g.save();
  g.scale(scale, scale);
  g.globalAlpha = time === 'night' ? 0.53 : 0.76;
  // Duplicate the outer motifs at both ends so the skyline wraps without seams.
  for (let j = -1; j <= count; j++) {
    const i = (j + count) % count;
    const size = 0.63 + ((i * 17 + 3) % 7) * 0.07;
    g.save();
    g.translate((j + 0.5) * spacing, 267 + Math.sin(i * 8) * 19);
    g.scale(i % 2 ? -size : size, size);
    if (id === 'viridian_ruins') {
      // Broken aqueducts, sunlit cornices and trailing vines
      for (let k = -1; k <= 1; k++) {
        const x = k * 76;
        const top = k === 1 ? -116 : -178;
        rect('#12565c', x - 14, top, 28, 380);
        rect('#388278', x - 13, top, 8, 320);
        rect('#103f50', x - 21, top - 8, 42, 16);
        rect('#75ada0', x - 21, top - 8, 42, 4);
        for (let y = top + 36; y < 50; y += 34) rect('#144654', x - 16, y, 32, 4);
      }
      path('#184856', 'M-76 -184 H0 V-80 Q-38 -218 -76 -80Z');
      path('#4c9474', 'M-98 -181 Q-90 -206 -60 -194 Q-22 -212 21 -185 L13 -175 L7 -147 L1 -175 L-21 -178 L-30 -125 L-33 -176 L-66 -172 L-73 -144 L-76 -175Z');
      path('#1c625a', 'M-12 -169 Q58 -26 83 -114 Q63 -6 -12 -169Z');
    } else if (id === 'cerulean_caverns') {
      for (let k = -2; k <= 2; k++) {
        g.save();
        g.translate(k * 35, 38 + Math.abs(k) * 46);
        g.rotate(k * 0.17);
        path('#31499b', 'M-37 150 L-31 -164 L0 -233 L36 -165 L44 150Z');
        path('#598fe0', 'M-31 -164 L0 -233 L-9 -146 L-22 85Z');
        path('#6dddff', 'M0 -233 L36 -165 L-9 -146Z');
        path('#a6f6ff', 'M-31 -164 L0 -233 L-20 -165 L-9 -146Z');
        path('#20326b', 'M36 -165 L44 120 L12 120Z');
        g.restore();
      }
    } else if (id === 'lavender_tower') {
      for (let k = -1; k <= 1; k++) {
        g.save();
        g.translate(k * 52, Math.abs(k) * 65);
        rect('#251945', -22, -124, 44, 320);
        rect('#45366d', -22, -124, 12, 300);
        path('#191736', 'M-33 -119 L-12 -142 L0 -202 L13 -143 L33 -119Z');
        path('#59497f', 'M-33 -119 L-12 -142 L0 -202 L-5 -139 L-14 -119Z');
        for (let y = -102; y < 5; y += 34) {
          rect('#ffcba1', -6, y, 4, 12);
          rect('#ffa499', 5, y, 4, 12);
        }
        g.restore();
      }
    } else if (id === 'kanto_meadow') {
      path('#5798ba', 'M-200 130 L-140 -21 L-72 -50 L-34 -107 L-8 -111 L14 -146 L53 -100 L72 -45 L121 -14 L183 130Z');
      path('#8ac6cf', 'M-140 -21 L-72 -50 L-34 -107 L-8 -111 L14 -146 L-12 -61 L-44 -52 L-64 -3Z');
      path(light, 'M-34 -107 L-8 -111 L14 -146 L53 -100 L39 -104 L29 -86 L9 -109 L-9 -93Z');
      // Thin waterfalls disappear behind the nearer hill.
      path('#b6ebff', 'M-57 -44 H-42 L-39 100 H-63Z');
      rect('#ffffff', -53, -44, 3, 115);
    } else {
      const hot = id === 'cinnabar_volcano';
      path(hot ? '#602439' : '#356194', 'M-235 145 L-128 -29 L-79 -68 L-24 -158 L22 -164 L92 -59 L160 -16 L220 132Z');
      path(hot ? '#94364a' : '#689fd2', 'M-128 -29 L-79 -68 L-24 -158 L22 -164 L-19 -95 L-46 -83 L-57 -36 L-94 30Z');
      path(hot ? '#ff7542' : light, 'M-79 -68 L-24 -158 L22 -164 L73 -87 L34 -114 L28 -96 L4 -125 L-37 -85 L-34 -110Z');
      if (hot) {
        path('#ffcd64', 'M-24 -158 L22 -164 L17 -155 L-7 -149 L-37 -85 L-18 -137Z');
        path('#ff622b', 'M5 -145 L44 -65 L38 -59 L82 34 L29 -60 L35 -67Z');
        path('#56293d99', 'M-18 -160 Q-64 -199 -10 -201 Q-45 -247 24 -239 Q90 -263 99 -216 Q129 -181 46 -191 Q-3 -191 12 -163Z');
      } else {
        path('#a4dfff', 'M-15 -63 L4 -125 L28 -96 L56 -70 L28 -80 L-20 38Z');
      }
    }
    g.restore();
  }
  // Lose the distant bases in atmospheric haze, before compositing the near hills.
  const mist = g.createLinearGradient(0, 170, 0, 330);
  mist.addColorStop(0, '#fff');
  mist.addColorStop(1, 'transparent');
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = mist;
  g.fillRect(0, 0, span, 400);
  g.restore();
}
