import { getStoryChapter, findStoryLevel, STORY_PLAYER_TEAM_ID } from '../../data/story/storyCampaign';
import { CHAPTER_LINES, chapterIntroLine } from '../../data/story/storyLines';
import type { StoryLevelDef } from '../../data/story/storyTypes';
import type { Camera } from '../../engine/Camera';
import type { GameEngine } from '../../engine/GameEngine';
import { WORLD_WIDTH } from '../../engine/types';

/**
 * In-engine story scenes: a short, skippable camera script played over the real map before the
 * first turn. Chapter openers sweep the map while Gloomworm talks; boss levels push in on the
 * guardian under a big name card. Presentation only: the engine stays paused meanwhile, so the
 * simulation (and replays) never see it.
 */

export type CinematicCaption =
  | { kind: 'chapter'; chapterId: number; title: string; biome: string; line: string }
  | { kind: 'gloom'; line: string }
  | { kind: 'boss'; name: string; title: string; hint: string; line: string };

interface CinematicShot {
  x: number;
  y: number;
  /** Absolute camera zoom at the end of the travel. */
  zoom: number;
  /** Seconds to travel from the previous shot. */
  travel: number;
  /** Seconds held on it. */
  hold: number;
  caption: CinematicCaption | null;
  /** Optional cinematic framing: letterbox bars (0..1), radial DoF (0..1), boss/focus spotlight (0..1). */
  letterbox?: number;
  dof?: number;
  spotlight?: number;
}

export interface CinematicPlan {
  shots: CinematicShot[];
  restore: { x: number; y: number; zoom: number };
}

const SEEN_KEY = 'pokeworms_story_scenes_seen';

function seenScenes(): Set<string> {
  try {
    const raw = sessionStorage.getItem(SEEN_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function markSeen(levelId: string): void {
  try {
    const seen = seenScenes();
    seen.add(levelId);
    sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
  } catch {
    // private mode: the scene simply plays again
  }
}

/** Which scene a level opens with: the chapter opener, the guardian's entrance, or none. */
export function storySceneKind(level: StoryLevelDef): 'chapter' | 'boss' | null {
  if (level.boss) return 'boss';
  const chapter = getStoryChapter(level.chapter);
  const first = chapter?.steps[0];
  return first && 'level' in first && first.level === level.id ? 'chapter' : null;
}

/**
 * Builds the camera script for a fresh story match, or null when the level has no scene or the
 * player already watched it this session (a retry goes straight to the action).
 */
export function buildStoryCinematic(engine: GameEngine): CinematicPlan | null {
  const level = findStoryLevel(engine.config.story?.levelId);
  if (!level || !engine.story) return null;
  const kind = storySceneKind(level);
  if (!kind || seenScenes().has(level.id)) return null;
  markSeen(level.id);

  const cam = engine.camera;
  const normal = cam.targetZoom;
  const wide = Math.max(cam.minZoom, Math.min(normal * 0.8, (cam.viewportWidth / WORLD_WIDTH) * 1.04));
  const close = Math.min(cam.maxZoom, normal * 1.45);
  const mine = engine.worms.filter((w) => w.alive && w.teamId === STORY_PLAYER_TEAM_ID);
  const theirs = engine.worms.filter((w) => w.alive && w.teamId !== STORY_PLAYER_TEAM_ID);
  const active = engine.worms.find((w) => w.id === engine.activeWormId) ?? mine[0] ?? engine.worms[0];
  if (!active) return null;
  const home = { x: active.x, y: active.y - 30 };
  const avgX = engine.worms.reduce((s, w) => s + w.x, 0) / Math.max(1, engine.worms.length);
  const avgY = engine.worms.reduce((s, w) => s + w.y, 0) / Math.max(1, engine.worms.length);
  const chapter = getStoryChapter(level.chapter);
  const shots: CinematicShot[] = [];

  if (kind === 'chapter') {
    // The objective: the farthest standing prop or enemy from your team
    const props = engine.story.props.filter((p) => p.alive && !p.hidden);
    const goals = [...props.map((p) => ({ x: p.x, y: p.y })), ...theirs.map((w) => ({ x: w.x, y: w.y }))];
    const goal = goals.sort((a, b) => Math.abs(b.x - home.x) - Math.abs(a.x - home.x))[0] ?? { x: avgX, y: avgY };
    shots.push({
      x: avgX,
      y: avgY - 60,
      zoom: wide,
      travel: 0,
      hold: 2.6,
      caption: {
        kind: 'chapter',
        chapterId: level.chapter,
        title: chapter?.title ?? level.title,
        biome: chapter?.biomeLabel ?? '',
        line: chapterIntroLine(level.chapter),
      },
      letterbox: 0.72,
      dof: 0.25,
      spotlight: 0.2,
    });
    shots.push({
      x: goal.x,
      y: goal.y - 40,
      zoom: normal * 1.1,
      travel: 1.6,
      hold: 1.8,
      caption: { kind: 'gloom', line: level.intro[0] ?? level.tagline },
      letterbox: 0.78,
      dof: 0.42,
      spotlight: 0.55,
    });
    shots.push({ x: home.x, y: home.y, zoom: close, travel: 1.5, hold: 1.1, caption: null, letterbox: 0.25, dof: 0.15, spotlight: 0.15 });
  } else {
    const boss = theirs.find((w) => engine.story?.isBoss(w.id)) ?? theirs[0];
    if (!boss) return null;
    shots.push({
      x: avgX,
      y: avgY - 60,
      zoom: wide,
      travel: 0,
      hold: 1.4,
      caption: { kind: 'gloom', line: CHAPTER_LINES[level.chapter]?.boss ?? level.intro[0] ?? '' },
      letterbox: 0.75,
      dof: 0.28,
      spotlight: 0.25,
    });
    shots.push({
      x: boss.x,
      y: boss.y - 40,
      zoom: close,
      travel: 1.3,
      hold: 3.2,
      caption: {
        kind: 'boss',
        name: boss.name,
        title: level.boss?.name ?? 'El guardián',
        hint: level.boss?.shieldLabel ?? '',
        line: level.intro[0] ?? '',
      },
      letterbox: 0.92,
      dof: 0.65,
      spotlight: 0.85,
    });
    shots.push({ x: home.x, y: home.y, zoom: normal * 1.15, travel: 1.4, hold: 0.7, caption: null, letterbox: 0.2, dof: 0.1, spotlight: 0.1 });
  }
  return { shots, restore: { x: home.x, y: home.y, zoom: normal } };
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

type Listener = () => void;

/** Plays one plan at a time; MatchView steps it from the frame loop and the overlay renders its caption. */
class StoryCinematicPlayer {
  private plan: CinematicPlan | null = null;
  private t = 0;
  private from = { x: 0, y: 0, zoom: 1 };
  private shotIndex = -1;
  private listeners = new Set<Listener>();
  private snapshot: { active: boolean; caption: CinematicCaption | null; shot: number } = { active: false, caption: null, shot: -1 };

  get active(): boolean {
    return this.plan !== null;
  }

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = () => this.snapshot;

  private emit(): void {
    const shot = this.plan?.shots[this.shotIndex];
    this.snapshot = { active: this.plan !== null, caption: shot?.caption ?? null, shot: this.shotIndex };
    for (const fn of this.listeners) fn();
  }

  start(plan: CinematicPlan, camera: Camera): void {
    this.plan = plan;
    this.t = 0;
    this.shotIndex = 0;
    const first = plan.shots[0];
    this.from = { x: first.x, y: first.y, zoom: first.zoom };
    this.place(camera, first.x, first.y, first.zoom);
    this.emit();
  }

  /** Advances the script; returns false once it is over (the camera is handed back). */
  step(dt: number, camera: Camera): boolean {
    const plan = this.plan;
    if (!plan) return false;
    this.t += dt;
    let shot = plan.shots[this.shotIndex];
    while (shot && this.t >= shot.travel + shot.hold) {
      this.t -= shot.travel + shot.hold;
      this.from = { x: shot.x, y: shot.y, zoom: shot.zoom };
      this.shotIndex += 1;
      shot = plan.shots[this.shotIndex];
      this.emit();
    }
    if (!shot) {
      this.finish(camera);
      return false;
    }
    const k = shot.travel > 0 ? ease(Math.min(1, this.t / shot.travel)) : 1;
    // A slow drift while holding keeps the shot alive
    const drift = shot.travel + shot.hold > 0 ? Math.max(0, this.t - shot.travel) * 6 : 0;
    const fx = this.from.x + (shot.x - this.from.x) * k + drift;
    const fy = this.from.y + (shot.y - this.from.y) * k;
    this.place(
      camera,
      fx,
      fy,
      this.from.zoom + (shot.zoom - this.from.zoom) * k,
    );
    camera.setCinematicFraming(
      shot.letterbox ?? 0.65,
      shot.dof ?? 0.3,
      shot.spotlight ?? 0.35,
      shot.x,
      shot.y,
    );
    return true;
  }

  skip(camera: Camera | null): void {
    if (!this.plan) return;
    if (camera) this.finish(camera);
    else {
      this.plan = null;
      this.emit();
    }
  }

  private finish(camera: Camera): void {
    const restore = this.plan?.restore;
    this.plan = null;
    this.shotIndex = -1;
    if (restore) {
      camera.setCinematicFraming(0, 0, 0);
      camera.targetZoom = restore.zoom;
      camera.zoom = restore.zoom;
      camera.snapTo(restore.x, restore.y);
    }
    this.emit();
  }

  private place(camera: Camera, x: number, y: number, zoom: number): void {
    camera.autoZoom = 1;
    camera.autoZoomTarget = 1;
    camera.zoom = zoom;
    camera.targetZoom = zoom;
    camera.snapTo(x, y);
  }
}

export const storyCinematic = new StoryCinematicPlayer();

/** True when a fresh match of this level will open with a scene (it replaces the VS intro). */
export function hasPendingStoryScene(levelId: string | undefined): boolean {
  const level = findStoryLevel(levelId);
  return Boolean(level && storySceneKind(level) && !seenScenes().has(level.id));
}
