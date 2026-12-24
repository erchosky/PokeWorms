import {
  CanvasTexture,
  ClampToEdgeWrapping,
  Color,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  type UniformNode,
  Vector2,
  Vector3,
} from 'three/webgpu';
import {
  clamp,
  color,
  cos,
  float,
  Fn,
  max,
  mix,
  pow,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { BiomeId } from '../../data/biomes';
import type { GameEngine } from '../../engine/GameEngine';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../../engine/types';
import { assetLoader } from '../AssetLoader';
import { biomeHabitat } from '../biomeHabitat';
import { propSwayAngle, updateBiomeProps, type PlacedBiomeProp } from '../canvas/biomeProps';
import type { BiomeGpuConfig } from './BiomeAtmosphere';
import { blankTexture, type SceneArt, type SceneGrade } from './sceneArt';

const SKY_OVERSCAN = 1.08;

/**
 * Background of Ultra:
 * - Z = -80: one quad with the same painted sky (sun, moon, haze and shafts included) and hill strip
 *   as High, moving at the same parallax speeds, plus living aurora, drifting mist and lightning.
 * - Z = -12: living biome props (wind sway, blast wobble, emissive glow, tumbling collapse).
 *
 * The sky used to be graded a second time in the shader, with a flat white disc for the moon and
 * sine-wave ridges for hills, and blurred dark shapes at the screen edges read as dirt.
 */
export class BackgroundGpuLayer {
  readonly group = new Group();
  private readonly skyMesh: Mesh;
  private readonly propGroup = new Group();

  private readonly blankTex = blankTexture();
  private skyTex: CanvasTexture | null = null;
  private skyVersion = -1;
  private hillTex: CanvasTexture | null = null;
  private readonly propTextures = new Map<string, Texture>();
  private readonly propPool: Mesh[] = [];
  private readonly propGlowPool: Mesh[] = [];
  /** Contact shadows drawn over the terrain (props themselves stand behind it, base buried). */
  private readonly propShadowGroup = new Group();
  private readonly propShadowPool: Mesh[] = [];
  private readonly propShadowMat: MeshBasicNodeMaterial;
  // Biome grade shared by every prop: multiply tint, base occlusion and night dimming
  private readonly uPropGrade = uniform(new Color(0xffffff));
  private readonly uPropGradeAmount = uniform(0.0);
  private readonly uPropOcclusion = uniform(0.3);
  private readonly uPropShadowColor = uniform(new Color(0x000000));
  private readonly uPropShadowAlpha = uniform(0.4);
  private readonly uPropNight = uniform(1.0);
  private readonly propGeo = new PlaneGeometry(1, 1);

  private readonly uSkyTexNode = texture(this.blankTex);
  private readonly uHillTexNode = texture(this.blankTex);
  private readonly uFogColor = uniform(new Color(0x93c5fd));
  private readonly uTime = uniform(0.0);
  private readonly uWindOffset = uniform(0.0);
  private readonly uCamNorm = uniform(new Vector2(0.5, 0.5));
  private readonly uZoomPush = uniform(0.0);
  private readonly uAuroraStrength = uniform(0.0);
  private readonly uMistStrength = uniform(0.15);
  private readonly uLightning = uniform(0.0);
  /** (scroll, screen widths per strip, screen heights per strip) */
  private readonly uHill = uniform(new Vector3(0, 1, 1));

  private windScroll = 0;

  constructor(grade: SceneGrade) {
    const skyFrag = Fn(() => {
      // Screen position, y down, exactly as CanvasRenderer.render() lays the two pictures out
      const sx = uv().x.sub(0.5).mul(SKY_OVERSCAN).add(0.5);
      const sy = float(0.5).sub(uv().y.sub(0.5).mul(SKY_OVERSCAN));
      const skyUv = vec2(
        sx.add(this.uCamNorm.x.mul(0.064)).add(this.uZoomPush.mul(0.5)).div(this.uZoomPush.add(1.064)),
        sy.add(this.uCamNorm.y.mul(0.04)).add(this.uZoomPush.mul(0.5)).div(this.uZoomPush.add(1.04)),
      );
      let col: Node<'vec3'> = vec4(this.uSkyTexNode.sample(clamp(skyUv, vec2(0.001), vec2(0.999)))).rgb;

      const hillV = float(1.0).sub(float(1.0).sub(sy).mul(this.uHill.z));
      const hill = vec4(this.uHillTexNode.sample(vec2(sx.mul(this.uHill.y).add(this.uHill.x), clamp(hillV, float(0.002), float(0.998)))));
      col = mix(col, hill.rgb, hill.a.mul(smoothstep(0.0, 0.004, hillV)));
      col = grade.apply(col);

      // Aurora (Seafoam): a curtain that drifts over the painted one
      const auX = sx.mul(5.5).add(this.uCamNorm.x.mul(0.3));
      const ribbon = float(0.2).add(sin(auX.mul(1.1).add(this.uTime.mul(0.48))).mul(0.06))
        .add(sin(auX.mul(2.3).sub(this.uTime.mul(0.31))).mul(0.026));
      const above = ribbon.sub(sy);
      const curtain = smoothstep(-0.03, 0.02, above).mul(smoothstep(0.26, 0.02, above));
      const shimmer = sin(auX.mul(9.0).add(this.uTime.mul(1.8))).mul(0.3).add(0.7);
      const auroraCol = mix(vec3(0.16, 0.95, 0.72), vec3(0.5, 0.4, 1.05), sin(auX.mul(0.7).add(this.uTime.mul(0.25))).mul(0.5).add(0.5));
      col = col.add(auroraCol.mul(curtain.mul(shimmer).mul(this.uAuroraStrength).mul(0.16)));

      // Slow mist in the lower half of the gloomy maps
      const mist = sin(sx.mul(6.3).add(this.uWindOffset.mul(0.2)).add(this.uTime.mul(0.35)))
        .mul(cos(sy.mul(4.0).add(this.uTime.mul(0.22)))).mul(0.5).add(0.5);
      col = col.add(this.uFogColor.mul(mist.mul(smoothstep(0.42, 0.95, sy)).mul(this.uMistStrength).mul(0.11)));

      return vec4(col.add(vec3(0.62, 0.78, 1.15).mul(this.uLightning.mul(0.45))), 1.0);
    });

    const skyMat = new MeshBasicNodeMaterial({ depthWrite: false });
    skyMat.colorNode = skyFrag().rgb;
    this.skyMesh = new Mesh(new PlaneGeometry(1, 1), skyMat);
    this.skyMesh.position.z = -80;
    this.skyMesh.renderOrder = 0;
    this.skyMesh.frustumCulled = false;
    this.group.add(this.skyMesh);

    // Living biome props (Z = -12) + their contact shadows over the terrain (Z = +1)
    this.propGroup.position.z = -12;
    this.group.add(this.propGroup);
    this.propShadowMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    this.propShadowMat.colorNode = this.uPropShadowColor;
    this.propShadowMat.opacityNode = Fn(() => {
      const d = uv().sub(vec2(0.5)).length().mul(2.0);
      return pow(max(float(0.0001), float(1.0).sub(clamp(d, float(0.0), float(1.0)))), float(1.6))
        .mul(this.uPropShadowAlpha);
    })();
    this.propShadowGroup.position.z = 1;
    this.group.add(this.propShadowGroup);
  }

  /** Binds the sky and hills painted by the Canvas renderer (uploaded only when repainted). */
  private syncArt(art: SceneArt): void {
    const upload = (canvas: HTMLCanvasElement) => {
      const tex = new CanvasTexture(canvas);
      tex.colorSpace = SRGBColorSpace;
      tex.minFilter = tex.magFilter = LinearFilter;
      tex.generateMipmaps = false;
      tex.wrapS = RepeatWrapping;
      tex.flipY = false;
      return tex;
    };
    if (art.sky && art.sky.width > 0 && (this.skyVersion !== art.skyVersion || this.skyTex?.image !== art.sky)) {
      this.skyTex?.dispose();
      this.skyTex = upload(art.sky);
      this.uSkyTexNode.value = this.skyTex;
      this.skyVersion = art.skyVersion;
    }
    if (art.hills && art.hills.width > 0 && this.hillTex?.image !== art.hills) {
      this.hillTex?.dispose();
      this.hillTex = upload(art.hills);
      this.uHillTexNode.value = this.hillTex;
    }
  }

  private getOrCreatePropTexture(biomeId: BiomeId, propId: string): Texture | null {
    const key = `${biomeId}:${propId}`;
    const existing = this.propTextures.get(key);
    if (existing) return existing;
    const img = assetLoader.getBiomeProp(biomeId, propId);
    if (!img || img.naturalWidth <= 0) return null;
    const tex = new Texture(img);
    tex.colorSpace = SRGBColorSpace;
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    tex.wrapS = ClampToEdgeWrapping;
    tex.wrapT = ClampToEdgeWrapping;
    tex.needsUpdate = true;
    this.propTextures.set(key, tex);
    return tex;
  }

  private ensurePropShadow(index: number): Mesh {
    while (this.propShadowPool.length <= index) {
      const m = new Mesh(this.propGeo, this.propShadowMat);
      m.visible = false;
      // After the terrain (10), before zones and characters (12+)
      m.renderOrder = 11;
      m.frustumCulled = false;
      this.propShadowGroup.add(m);
      this.propShadowPool.push(m);
    }
    return this.propShadowPool[index];
  }

  /**
   * Prop material: the illustrated sprite graded into the biome light (multiply tint), darker
   * where it meets the ground, dimmed at night and fully opaque, so it reads as part of the scene.
   */
  private makePropMaterial(): MeshBasicNodeMaterial {
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const map = texture(this.blankTex);
    const uAlpha = uniform(1.0);
    const uCeiling = uniform(0.0);
    const sample = map.sample(uv());
    mat.colorNode = Fn(() => {
      const graded = mix(color(1, 1, 1), this.uPropGrade, this.uPropGradeAmount);
      const h = mix(uv().y, float(1.0).sub(uv().y), uCeiling);
      const ground = smoothstep(float(0.5), float(0.0), h).mul(this.uPropOcclusion);
      const occl = mix(color(1, 1, 1), this.uPropShadowColor, ground);
      return sample.rgb.mul(graded).mul(occl).mul(this.uPropNight);
    })();
    mat.opacityNode = sample.a.mul(uAlpha);
    mat.userData.map = map;
    mat.userData.uAlpha = uAlpha;
    mat.userData.uCeiling = uCeiling;
    return mat;
  }

  private ensurePropSlot(index: number): { mesh: Mesh; glow: Mesh } {
    while (this.propPool.length <= index) {
      const mat = this.makePropMaterial();
      const mesh = new Mesh(this.propGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      mesh.frustumCulled = false;
      this.propGroup.add(mesh);
      this.propPool.push(mesh);

      const glowColor = uniform(new Color(0xffffff));
      const glowAlpha = uniform(0.0);
      const glowMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      glowMat.colorNode = glowColor.mul(1.6);
      glowMat.opacityNode = Fn(() => {
        const d = uv().sub(vec2(0.5)).length().mul(2.0);
        const fall = pow(max(float(0.0001), float(1.0).sub(clamp(d, float(0.0), float(1.0)))), float(2.2));
        return fall.mul(glowAlpha);
      })();
      glowMat.userData.uColor = glowColor;
      glowMat.userData.uAlpha = glowAlpha;
      const glow = new Mesh(this.propGeo, glowMat);
      glow.visible = false;
      glow.renderOrder = 3;
      glow.frustumCulled = false;
      glow.position.z = 1;
      this.propGroup.add(glow);
      this.propGlowPool.push(glow);
    }
    return { mesh: this.propPool[index], glow: this.propGlowPool[index] };
  }

  update(
    engine: GameEngine,
    props: readonly PlacedBiomeProp[],
    config: BiomeGpuConfig,
    viewCenterX: number,
    viewCenterY: number,
    viewW: number,
    viewH: number,
    dt: number,
    lightning: number,
    art: SceneArt,
  ): void {
    const biomeId = engine.config.biome;
    const t = engine.elapsedTime;
    const cam = engine.camera;
    this.windScroll += dt * (engine.wind * 0.025 + 0.12);
    this.syncArt(art);

    this.uFogColor.value.copy(config.fogColor);
    this.uTime.value = t;
    this.uWindOffset.value = this.windScroll;
    this.uCamNorm.value.set(
      Math.max(0, Math.min(1, cam.x / WORLD_WIDTH)),
      Math.max(0, Math.min(1, cam.y / WORLD_HEIGHT)),
    );
    this.uZoomPush.value = Math.min(0.09, Math.max(0, (cam.zoom / Math.max(0.1, cam.viewScale) - 0.55) * 0.075));
    this.uAuroraStrength.value = config.auroraStrength;
    this.uMistStrength.value = config.mistStrength;
    this.uLightning.value = lightning;
    if (art.hillWidth > 0 && art.hillHeight > 0) {
      const screenW = viewW * cam.zoom;
      const screenH = viewH * cam.zoom;
      this.uHill.value.set((cam.x * 0.26) / art.hillWidth, screenW / art.hillWidth, screenH / art.hillHeight);
    }

    // Screen-aligned quad with a little overscan for shake and roll
    this.skyMesh.position.x = viewCenterX;
    this.skyMesh.position.y = -viewCenterY;
    this.skyMesh.scale.set(viewW * SKY_OVERSCAN, viewH * SKY_OVERSCAN, 1);

    // Advance & render living biome props in GPU world space
    if (dt > 0) updateBiomeProps(props, engine.terrain, engine.waterLevel, dt);
    const habitat = biomeHabitat(biomeId);
    this.uPropGrade.value.setRGB(habitat.grade.r / 255, habitat.grade.g / 255, habitat.grade.b / 255, SRGBColorSpace);
    this.uPropGradeAmount.value = habitat.grade.amount;
    this.uPropOcclusion.value = habitat.baseOcclusion;
    this.uPropShadowColor.value.setRGB(habitat.shadow.r / 255, habitat.shadow.g / 255, habitat.shadow.b / 255, SRGBColorSpace);
    this.uPropShadowAlpha.value = habitat.shadow.alpha;
    this.uPropNight.value = engine.timeOfDay === 'night' ? 0.74 : engine.timeOfDay === 'dawn' ? 0.92 : 1.0;
    let shadowsUsed = 0;
    const minX = viewCenterX - viewW * 0.65;
    const maxX = viewCenterX + viewW * 0.65;
    let used = 0;
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (p.destroyed) continue;
      const px = p.falling ? p.fallX : p.x;
      if (px + p.height < minX || px - p.height > maxX) continue;
      const tex = this.getOrCreatePropTexture(biomeId, p.id);
      if (!tex) continue;
      const img = tex.image as HTMLImageElement;
      const aspect = (img.naturalWidth || 1) / Math.max(1, img.naturalHeight || 1);
      const drawH = p.height;
      const drawW = drawH * aspect;
      const py = p.falling ? p.fallY : (p.ceiling ? p.y - 4 : p.y + 5);
      const tilt = propSwayAngle(p, engine.wind, t);

      const { mesh, glow } = this.ensurePropSlot(used++);
      const mat = mesh.material as MeshBasicNodeMaterial;
      const mapNode = mat.userData.map as { value: Texture };
      if (mapNode.value !== tex) mapNode.value = tex;
      (mat.userData.uAlpha as UniformNode<'float'>).value = p.falling ? Math.max(0, p.fallAlpha) : 1;
      (mat.userData.uCeiling as UniformNode<'float'>).value = p.ceiling ? 1 : 0;
      mesh.visible = true;
      if (!p.falling) {
        const shadow = this.ensurePropShadow(shadowsUsed++);
        const rx = p.ceiling ? p.halfFootprint * 1.5 : p.halfFootprint * 1.3 + 4;
        const ry = p.ceiling ? 4 : 3 + p.height * 0.045;
        shadow.visible = true;
        shadow.position.set(p.x, -(p.y + 2), 0);
        shadow.scale.set(rx * 2, ry * 2, 1);
      }
      // Anchor at base/ceiling with rotation pivot
      const cy = p.ceiling ? py + drawH * 0.5 : py - drawH * 0.5;
      const offX = Math.sin(tilt) * (p.ceiling ? -drawH * 0.5 : drawH * 0.5);
      mesh.position.set(px + offX, -cy, 0);
      mesh.rotation.z = -tilt;
      mesh.scale.set(p.flipX ? -drawW : drawW, drawH, 1);

      if (!p.falling && p.emissiveColor && p.emissiveRadius) {
        const flicker = 0.72 + Math.sin(t * 5.2 + p.phase * 3) * 0.18;
        const gMat = glow.material as MeshBasicNodeMaterial;
        (gMat.userData.uColor as UniformNode<'color'>).value.set(p.emissiveColor);
        (gMat.userData.uAlpha as UniformNode<'float'>).value = (engine.timeOfDay === 'night' ? 0.65 : 0.36) * flicker;
        const ly = p.ceiling ? py + drawH * (p.emissiveHeightRatio ?? 0.5) : py - drawH * (p.emissiveHeightRatio ?? 0.6);
        const rad = p.emissiveRadius * 0.7;
        glow.visible = true;
        glow.position.set(px + offX * 0.8, -ly, 1);
        glow.scale.set(rad, rad, 1);
      } else {
        glow.visible = false;
      }
    }
    for (let i = used; i < this.propPool.length; i++) {
      this.propPool[i].visible = false;
      this.propGlowPool[i].visible = false;
    }
    for (let i = shadowsUsed; i < this.propShadowPool.length; i++) {
      this.propShadowPool[i].visible = false;
    }
  }

  dispose(): void {
    this.skyMesh.geometry.dispose();
    (this.skyMesh.material as MeshBasicNodeMaterial).dispose();
    this.propGeo.dispose();
    for (const m of this.propPool) (m.material as MeshBasicNodeMaterial).dispose();
    for (const g of this.propGlowPool) (g.material as MeshBasicNodeMaterial).dispose();
    this.propShadowMat.dispose();
    for (const t of this.propTextures.values()) t.dispose();
    this.propTextures.clear();
    this.skyTex?.dispose();
    this.hillTex?.dispose();
    this.blankTex.dispose();
  }
}
