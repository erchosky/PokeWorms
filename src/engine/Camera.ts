import { WORLD_HEIGHT, WORLD_WIDTH } from './types';

export class Camera {
  x: number = WORLD_WIDTH * 0.5;
  y: number = WORLD_HEIGHT * 0.5;
  zoom: number = 0.92;
  targetX: number = WORLD_WIDTH * 0.5;
  targetY: number = WORLD_HEIGHT * 0.5;
  targetZoom: number = 0.92;
  viewportWidth: number = 1280;
  viewportHeight: number = 720;
  manualOverride: boolean = false;

  shakeIntensity: number = 0;
  shakeTimer: number = 0;
  shakePhase: number = 0;
  shakeOffsetX: number = 0;
  shakeOffsetY: number = 0;
  shakeScale: number = 1.0;

  /**
   * Cinematic multiplier on top of the player's own zoom (targetZoom): close-up when a turn starts,
   * a bit closer while aiming, a bit wider while a shot flies. Eased slowly so it reads as a camera
   * move, never a cut. Any manual zoom (wheel / pinch / keys) suspends it until the next turn.
   */
  autoZoomEnabled: boolean = true;
  ultraCinematics = false;
  autoZoom: number = 1;
  autoZoomTarget: number = 1;
  private userZoomedThisTurn: boolean = false;

  static readonly DEFAULT_ZOOM = 0.92;
  static readonly MIN_ZOOM = 0.55;
  static readonly MAX_ZOOM = 1.4;
  /** Reference viewport the base zoom levels were tuned for (laptop/desktop). */
  static readonly REFERENCE_WIDTH = 1280;
  static readonly REFERENCE_HEIGHT = 720;

  /**
   * Device-adaptive zoom multiplier relative to the 1280x720 reference:
   * - small screens (landscape phones, split view) zoom out a bit so the player still sees a
   *   fair slice of the battlefield;
   * - big screens (1440p / 27" / 4K / ultrawide) zoom in so worms don't become ants, while still
   *   showing more of the map than a laptop does.
   * sqrt() keeps it gentle: 1080p ≈ 1.22, 1440p ≈ 1.41, 4K ≈ 1.73.
   */
  viewScale: number = 1;

  static computeViewScale(width: number, height: number): number {
    const ratio = Math.min(width / Camera.REFERENCE_WIDTH, height / Camera.REFERENCE_HEIGHT);
    if (!Number.isFinite(ratio) || ratio <= 0) return 1;
    let scale = Math.sqrt(ratio);
    // Ultrawide (21:9, 32:9): at the default zoom never show wider than the battlefield itself
    const fillWidthScale = width / (WORLD_WIDTH * Camera.DEFAULT_ZOOM);
    if (ratio > 1) scale = Math.max(scale, fillWidthScale);
    return Math.max(0.68, Math.min(1.8, scale));
  }

  get minZoom(): number {
    return Camera.MIN_ZOOM * this.viewScale;
  }

  get maxZoom(): number {
    return Camera.MAX_ZOOM * this.viewScale;
  }

  setViewport(width: number, height: number): void {
    // Never clamp to a fake minimum: screen<->world mapping must match the real canvas size
    // (foldable cover screens, smartwatches-sized windows, split view...).
    this.viewportWidth = Math.max(1, width);
    this.viewportHeight = Math.max(1, height);

    const nextScale = Camera.computeViewScale(this.viewportWidth, this.viewportHeight);
    if (nextScale !== this.viewScale) {
      const ratio = nextScale / this.viewScale;
      this.viewScale = nextScale;
      this.zoom *= ratio;
      this.targetZoom *= ratio;
      if (this.preOverview) this.preOverview.zoom *= ratio;
    }
    this.clampPosition();
  }

  follow(x: number, y: number, force: boolean = false): void {
    if (force) {
      this.manualOverride = false;
    }
    if (!this.manualOverride) {
      this.targetX = x;
      this.targetY = y;
    }
  }

  snapTo(x: number, y: number): void {
    this.targetX = x;
    this.targetY = y;
    this.x = x;
    this.y = y;
    this.clampPosition();
  }

  panByScreenDelta(dx: number, dy: number): void {
    this.manualOverride = true;
    this.targetX -= dx / this.zoom;
    this.targetY -= dy / this.zoom;
    this.x = this.targetX;
    this.y = this.targetY;
    this.clampPosition();
  }

  jumpToWorldPoint(wx: number, wy: number): void {
    this.setOverview(false);
    this.manualOverride = true;
    this.targetX = wx;
    this.targetY = wy;
  }

  /** Desired cinematic factor for the current moment (ignored when disabled or the player zoomed by hand). */
  setAutoZoom(factor: number): void {
    this.autoZoomTarget = this.autoZoomEnabled && !this.userZoomedThisTurn ? factor : 1;
  }

  /** Called when a new turn starts: the cinematic camera may take over again. */
  resetTurnZoomOverride(): void {
    this.userZoomedThisTurn = false;
  }

  /**
   * Close-up strength tuned per screen: small screens (landscape phones, split view) show worms
   * tiniest, so the turn close-up is stronger but the aiming zoom gentler to keep the battlefield
   * readable; big monitors already zoom in through viewScale.
   */
  cinematicFactors(): { intro: number; aim: number; flight: number; ko: number } {
    const small = this.viewScale < 0.85 || this.viewportHeight < 480;
    if (!small && this.ultraCinematics) return { intro: 1.54, aim: 1.12, flight: .92, ko: 1.31 };
    return small
      ? { intro: 1.45, aim: 1.06, flight: 0.94, ko: 1.12 }
      : { intro: 1.35, aim: 1.12, flight: 0.95, ko: 1.15 };
  }

  /** Tactical view: the whole battlefield on screen with big icons (presentation only). */
  overview: boolean = false;
  private overviewPull: number = 0;
  private preOverview: { zoom: number; x: number; y: number } | null = null;

  /** Zoom that fits the whole world in the viewport (with a small margin for the HUD). */
  get overviewZoom(): number {
    return Math.min(this.viewportWidth / WORLD_WIDTH, (this.viewportHeight * 0.92) / WORLD_HEIGHT) * 0.97;
  }

  setOverview(on: boolean): void {
    if (on === this.overview) return;
    this.overview = on;
    this.overviewPull = 0;
    if (on) {
      this.preOverview = { zoom: this.targetZoom, x: this.targetX, y: this.targetY };
    } else if (this.preOverview) {
      this.targetZoom = this.preOverview.zoom;
      this.targetX = this.preOverview.x;
      this.targetY = this.preOverview.y;
      this.manualOverride = false;
      this.preOverview = null;
    }
  }

  toggleOverview(): boolean {
    this.setOverview(!this.overview);
    return this.overview;
  }

  adjustZoom(delta: number): void {
    // Tactical view: zooming in leaves it; pulling out past the minimum (wheel / pinch) enters it
    if (this.overview) {
      if (delta > 0) this.setOverview(false);
      return;
    }
    if (delta < 0 && this.targetZoom <= this.minZoom + 0.001) {
      this.overviewPull += -delta;
      if (this.overviewPull >= 0.14) this.setOverview(true);
      return;
    }
    this.overviewPull = 0;
    // Respect the player: freeze the cinematic factor where it is, folded into their own zoom
    if (!this.userZoomedThisTurn && this.autoZoom !== 1) {
      this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.targetZoom * this.autoZoom));
    }
    this.userZoomedThisTurn = true;
    this.autoZoom = 1;
    this.autoZoomTarget = 1;
    this.targetZoom = Math.max(
      this.minZoom,
      Math.min(this.maxZoom, this.targetZoom + delta * this.viewScale),
    );
  }

  triggerShake(intensity: number, duration: number = 0.35): void {
    const scaled = intensity * Math.max(0, Math.min(1, this.shakeScale));
    if (scaled <= 0.1) return;
    if (scaled >= this.shakeIntensity) {
      this.shakeIntensity = scaled;
      this.shakeTimer = Math.max(this.shakeTimer, duration);
    }
  }

  /** World px/s cap for the follow pan: long jumps read as a pan, never as a cut. */
  static readonly MAX_PAN_SPEED = 1900;

  /** Short punch-in (critical impacts): extra zoom factor that springs back in ~0.35 s. */
  punch: number = 0;
  private punchX: number = 0;
  private punchY: number = 0;

  /**
   * Micro-zoom towards a world point (KO, Focus Sash, ring-out). Presentation only, and scaled by
   * the player's screen-shake setting, so "no shake" also means no punch.
   */
  punchZoom(amount: number, x: number, y: number): void {
    const a = amount * Math.max(0, Math.min(1, this.shakeScale));
    if (a <= this.punch) return;
    this.punch = a;
    this.punchX = x;
    this.punchY = y;
  }

  update(dt: number): void {
    if (this.punch > 0) {
      // Lean the view towards the impact while punched in, then decay back
      const pull = this.punch * 2.4 * dt * 60 * 0.02;
      this.x += (this.punchX - this.x) * Math.min(0.2, pull);
      this.y += (this.punchY - this.y) * Math.min(0.2, pull);
      this.punch = Math.max(0, this.punch - dt * 0.26);
    }
    // follow() can run every tick, including while a projectile is in flight.
    // Override its target before computing the step so the map never drifts.
    if (this.overview) {
      this.targetX = WORLD_WIDTH * 0.5;
      this.targetY = WORLD_HEIGHT * 0.5;
    }
    const smooth = 1 - Math.exp(-4.2 * dt);
    let stepX = (this.targetX - this.x) * smooth;
    let stepY = (this.targetY - this.y) * smooth;
    const maxStep = Camera.MAX_PAN_SPEED * dt;
    const stepLen = Math.hypot(stepX, stepY);
    if (stepLen > maxStep && stepLen > 0) {
      stepX *= maxStep / stepLen;
      stepY *= maxStep / stepLen;
    }
    this.x += stepX;
    this.y += stepY;
    if (!this.autoZoomEnabled) this.autoZoomTarget = 1;
    this.autoZoom += (this.autoZoomTarget - this.autoZoom) * (1 - Math.exp(-3.2 * dt));
    if (Math.abs(this.autoZoomTarget - this.autoZoom) < 0.0005) this.autoZoom = this.autoZoomTarget;
    const goalZoom = this.overview
      ? this.overviewZoom
      : Math.max(this.minZoom, Math.min(this.maxZoom * (1 + this.punch), this.targetZoom * this.autoZoom * (1 + this.punch)));
    // Punch-in snaps fast (reads as an impact), the release is the normal ease
    this.zoom += (goalZoom - this.zoom) * (1 - Math.exp((this.punch > 0 ? -22 : -8) * dt));
    // A minimap click chooses a destination for the final zoom. Clamping
    // that target to the first, much wider frame loses the selection.
    this.clampPosition(!this.manualOverride || this.zoom >= goalZoom - .0001);

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      this.shakePhase += dt * 78;
      const decay = this.shakeTimer > 0 ? this.shakeIntensity * (this.shakeTimer / 0.35) : 0;
      const clamped = Math.min(this.shakeIntensity, decay);
      this.shakeOffsetX = Math.sin(this.shakePhase * 1.37) * clamped;
      this.shakeOffsetY = Math.cos(this.shakePhase * 1.91) * clamped;
      if (this.shakeTimer <= 0) {
        this.shakeIntensity = 0;
        this.shakeOffsetX = 0;
        this.shakeOffsetY = 0;
      }
    } else {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }
  }

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    const wx = (sx - this.viewportWidth * 0.5) / this.zoom + this.x;
    const wy = (sy - this.viewportHeight * 0.5) / this.zoom + this.y;
    return { x: wx, y: wy };
  }

  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    const sx = (wx - this.x) * this.zoom + this.viewportWidth * 0.5;
    const sy = (wy - this.y) * this.zoom + this.viewportHeight * 0.5;
    return { x: sx, y: sy };
  }

  private clampPosition(clampTarget = true): void {
    const halfViewW = (this.viewportWidth * 0.5) / this.zoom;
    const halfViewH = (this.viewportHeight * 0.5) / this.zoom;

    if (halfViewW * 2 >= WORLD_WIDTH) {
      this.x = WORLD_WIDTH * 0.5;
      if (clampTarget) this.targetX = WORLD_WIDTH * 0.5;
    } else {
      this.x = Math.max(halfViewW, Math.min(WORLD_WIDTH - halfViewW, this.x));
      if (clampTarget) this.targetX = Math.max(halfViewW, Math.min(WORLD_WIDTH - halfViewW, this.targetX));
    }

    const minY = Math.min(halfViewH - 80, WORLD_HEIGHT * 0.5);
    const maxY = Math.max(WORLD_HEIGHT - halfViewH + 40, WORLD_HEIGHT * 0.5);
    if (halfViewH * 2 >= WORLD_HEIGHT + 120) {
      this.y = WORLD_HEIGHT * 0.5;
      if (clampTarget) this.targetY = WORLD_HEIGHT * 0.5;
    } else {
      this.y = Math.max(minY, Math.min(maxY, this.y));
      if (clampTarget) this.targetY = Math.max(minY, Math.min(maxY, this.targetY));
    }
  }
}
