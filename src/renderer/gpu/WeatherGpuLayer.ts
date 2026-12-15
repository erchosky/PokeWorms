import {
  AdditiveBlending,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  NormalBlending,
  PlaneGeometry,
  Vector2,
} from 'three/webgpu';
import {
  attribute,
  clamp,
  float,
  Fn,
  fract,
  mix,
  positionLocal,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec4,
} from 'three/tsl';
import type { WeatherId } from '../../data/weather';

const MAX_WEATHER_INSTANCES = 420;

/**
 * Depth-layered GPU Weather Layer (Z = +32, 1 instanced draw call, zero per-frame allocations):
 * - Multi-depth rain streaks illuminated by storm lightning
 * - Tumbling wind-driven hail crystals
 * - Sweeping sandstorm grit & gale ribbons
 * - Drifting volumetric fog / golden sun motes
 */
export class WeatherGpuLayer {
  readonly mesh: InstancedMesh;

  private readonly uTime = uniform(0.0);
  private readonly uWind = uniform(0.0);
  private readonly uCamPos = uniform(new Vector2(0, 0));
  private readonly uViewSize = uniform(new Vector2(1280, 720));
  private readonly uWeatherMode = uniform(0.0); // 0=clear, 1=rain, 2=hail, 3=sandstorm, 4=fog, 5=sun, 6=gale
  private readonly uLightning = uniform(0.0);
  private readonly uTint = uniform(new Color(0x93c5fd));

  constructor() {
    const geo = new PlaneGeometry(1, 1);
    const seeds = new Float32Array(MAX_WEATHER_INSTANCES * 4);
    for (let i = 0; i < MAX_WEATHER_INSTANCES; i++) {
      // Deterministic golden-ratio spread across (u, v, depthLayer, speedSeed)
      seeds[i * 4] = ((i * 0.6180339887) % 1);
      seeds[i * 4 + 1] = (((i * 0.3819660113) + 0.17) % 1);
      seeds[i * 4 + 2] = 0.45 + (i % 3) * 0.32; // 3 distinct depth planes (far, mid, near)
      seeds[i * 4 + 3] = 0.75 + ((i * 19) % 100) / 200;
    }
    geo.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));

    const aSeed = attribute('aSeed', 'vec4');
    const mat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
    });

    mat.positionNode = Fn(() => {
      const depth = aSeed.z;
      const spd = aSeed.w;

      // Mode flags
      const isRain = smoothstep(0.5, 0.6, this.uWeatherMode).mul(float(1.0).sub(smoothstep(1.5, 1.6, this.uWeatherMode)));
      const isHail = smoothstep(1.5, 1.6, this.uWeatherMode).mul(float(1.0).sub(smoothstep(2.5, 2.6, this.uWeatherMode)));
      const isSand = smoothstep(2.5, 2.6, this.uWeatherMode).mul(float(1.0).sub(smoothstep(3.5, 3.6, this.uWeatherMode)));
      const isFog = smoothstep(3.5, 3.6, this.uWeatherMode).mul(float(1.0).sub(smoothstep(4.5, 4.6, this.uWeatherMode)));
      const isSun = smoothstep(4.5, 4.6, this.uWeatherMode).mul(float(1.0).sub(smoothstep(5.5, 5.6, this.uWeatherMode)));
      const isGale = smoothstep(5.5, 5.6, this.uWeatherMode);

      const vx = isRain.mul(this.uWind.mul(0.0045))
        .add(isHail.mul(this.uWind.mul(0.003)))
        .add(isSand.mul(float(0.65).add(this.uWind.mul(0.005))))
        .add(isFog.mul(float(0.04).add(this.uWind.mul(0.0008))))
        .add(isSun.mul(float(0.025).add(sin(this.uTime.mul(0.8).add(aSeed.x.mul(12.0))).mul(0.015))))
        .add(isGale.mul(float(0.85).add(this.uWind.mul(0.008))));

      const vy = isRain.mul(1.18)
        .add(isHail.mul(0.76))
        .add(isSand.mul(0.14))
        .add(isFog.mul(0.01))
        .add(isSun.mul(-0.045))
        .add(isGale.mul(0.06));

      // Wrap seamlessly inside current camera viewport with depth parallax!
      const nx = fract(aSeed.x.add(this.uTime.mul(vx).mul(depth).mul(spd)).sub(this.uCamPos.x.mul(0.0007).mul(depth)));
      const ny = fract(aSeed.y.sub(this.uTime.mul(vy).mul(depth).mul(spd)).add(this.uCamPos.y.mul(0.0007).mul(depth)));

      const localX = nx.sub(0.5).mul(this.uViewSize.x.mul(1.12));
      const localY = ny.sub(0.5).mul(this.uViewSize.y.mul(1.12));

      // Particle quad dimensions per weather kind
      const w = isRain.mul(2.0).add(isHail.mul(5.5)).add(isSand.mul(14.0))
        .add(isFog.mul(220.0)).add(isSun.mul(9.0)).add(isGale.mul(68.0)).mul(depth);
      const h = isRain.mul(24.0).add(isHail.mul(5.5)).add(isSand.mul(3.2))
        .add(isFog.mul(110.0)).add(isSun.mul(9.0)).add(isGale.mul(3.2)).mul(depth);

      // Slant rain streaks along wind vector
      const slant = isRain.mul(this.uWind.mul(0.14)).add(isGale.mul(sin(this.uTime.mul(4.0).add(aSeed.x.mul(15.0))).mul(3.0)));
      const px = positionLocal.x.mul(w).add(positionLocal.y.mul(slant)).add(localX);
      const py = positionLocal.y.mul(h).add(localY);

      return vec4(px, py, 0.0, 1.0).xyz;
    })();

    mat.colorNode = Fn(() => {
      const pUv = uv();
      const d = pUv.sub(vec2(0.5)).length().mul(2.0);
      const soft = clamp(float(1.0).sub(d), 0.0, 1.0);
      const isFog = smoothstep(3.5, 3.6, this.uWeatherMode).mul(float(1.0).sub(smoothstep(4.5, 4.6, this.uWeatherMode)));
      const isRain = smoothstep(0.5, 0.6, this.uWeatherMode).mul(float(1.0).sub(smoothstep(1.5, 1.6, this.uWeatherMode)));
      const streak = smoothstep(0.0, 0.35, pUv.y).mul(smoothstep(1.0, 0.65, pUv.y))
        .mul(smoothstep(0.0, 0.35, pUv.x)).mul(smoothstep(1.0, 0.65, pUv.x));
      const shape = mix(soft.mul(soft), streak, isRain);
      const baseAlpha = mix(float(0.56), float(0.12), isFog).mul(aSeed.z);
      const col = this.uTint.mul(float(1.0).add(this.uLightning.mul(1.35)));
      return vec4(col, shape.mul(baseAlpha));
    })();

    this.mesh = new InstancedMesh(geo, mat, MAX_WEATHER_INSTANCES);
    const idMat = new Matrix4();
    for (let i = 0; i < MAX_WEATHER_INSTANCES; i++) this.mesh.setMatrixAt(i, idMat);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.position.z = 32;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  update(
    weather: WeatherId,
    wind: number,
    time: number,
    camX: number,
    camY: number,
    viewW: number,
    viewH: number,
    lightning: number,
    densityScale: number,
  ): void {
    const modeMap: Record<WeatherId, number> = {
      clear: 0,
      rain: 1,
      hail: 2,
      sandstorm: 3,
      fog: 4,
      sun: 5,
      gale: 6,
    };
    const mode = modeMap[weather] ?? 0;
    if (mode === 0) {
      this.mesh.visible = false;
      return;
    }

    this.mesh.visible = true;
    const mat = this.mesh.material as MeshBasicNodeMaterial;
    mat.blending = weather === 'sun' ? AdditiveBlending : NormalBlending;

    const baseCounts: Record<WeatherId, number> = {
      clear: 0, rain: 420, hail: 260, sandstorm: 320, fog: 48, sun: 72, gale: 140,
    };
    this.mesh.count = Math.max(16, Math.min(MAX_WEATHER_INSTANCES, Math.round(baseCounts[weather] * densityScale)));

    const tintHex: Record<WeatherId, number> = {
      clear: 0xffffff,
      rain: 0x93c5fd,
      hail: 0xe0f2fe,
      sandstorm: 0xfbbf24,
      fog: 0xdbeafe,
      sun: 0xfef08a,
      gale: 0xe2e8f0,
    };
    this.uTint.value.setHex(tintHex[weather]);
    this.uWeatherMode.value = mode;
    this.uWind.value = wind;
    this.uTime.value = time;
    this.uCamPos.value.set(camX, camY);
    this.uViewSize.value.set(viewW, viewH);
    this.uLightning.value = lightning;

    this.mesh.position.set(camX, -camY, 32);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
  }
}
