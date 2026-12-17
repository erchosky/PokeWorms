import { useEffect, useRef, useState } from 'react';
import { Camera, Eye, Gauge, Palette, ZoomIn, ZoomOut, Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import { soundEngine } from '../audio/SoundEngine';
import { ShotReplayRecord } from '../engine/ShotReplay';
import { FIXED_DT } from '../engine/types';
import { startShotReplay } from '../engine/ShotReplayRunner';
import { assetLoader } from '../renderer/AssetLoader';
import { qualityProfile, targetDprFor } from '../renderer/graphicsQuality';
import { CanvasRenderer } from '../renderer/CanvasRenderer';
import { spriteLoader } from '../renderer/SpriteLoader';
import { useGameStore } from '../store/useGameStore';
import { PHOTO_FILTERS } from './photoFilters';
import { ModalDialog } from './ModalDialog';

interface ShotReplayModalProps {
  replay: ShotReplayRecord;
  title: string;
  onClose: () => void;
}

/**
 * Plays a captured shot again: the world is restored to the instant before the trigger
 * was pulled and the real engine re-simulates the flight, the blast and the damage.
 */
export function ShotReplayModal({ replay, title, onClose }: ShotReplayModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [run, setRun] = useState(0);
  const [slowMo, setSlowMo] = useState(false);
  const [status, setStatus] = useState<'playing' | 'paused' | 'finished'>('playing');
  const [failed, setFailed] = useState(false);
  const [clean, setClean] = useState(true);
  const [filter, setFilter] = useState(0);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const controls = useRef<{
    toggle(): void;
    next(): void;
    reframe(dx: number, dy: number, scale: number): void;
    style(clean: boolean, filter: number): void;
  } | null>(null);
  const clock = useRef<HTMLOutputElement>(null);
  const damage = useRef<HTMLSpanElement>(null);
  const slowRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: false });
    if (!canvas || !ctx) return;
    setStatus('playing');
    setFailed(false);
    let totalDamage = 0;

    const skins = Array.from(new Set(replay.save.config.teams.flatMap((t) => t.members.map((m) => m.skinId))));
    spriteLoader.preloadAll(skins);

    const store = useGameStore.getState();
    const renderer = new CanvasRenderer();
    renderer.particles.setQuality(store.particleQuality);
    renderer.colorblindMode = store.colorblindMode;
    // Instant actions can excavate terrain before startShotReplay returns.
    // The initial sync below includes those edits.
    let ready = false;
    const session = startShotReplay(replay, {
      onEvent: (ev) => {
        if (ev.type === 'damage') totalDamage += ev.value ?? 0;
        renderer.handleEngineEvent(ev);
        soundEngine.handleEngineEvent(ev);
      },
      onTerrainRegionDirty: (rect, scorch) => ready && renderer.handleTerrainRegionDirty(session.engine.terrain, rect, Boolean(scorch)),
      onTerrainSlabsCut: (slabs) => ready && renderer.handleTerrainSlabsCut(slabs),
      onTerrainChunkDetached: (chunk) => renderer.handleTerrainChunkDetached(chunk),
      onTerrainChunkLanded: (chunk, rewelded) => renderer.handleTerrainChunkLanded(chunk, rewelded),
    });
    const engine = session.engine;
    renderer.syncTerrain(engine);
    ready = true;
    engine.camera.shakeScale = store.screenShake;
    engine.camera.autoZoomEnabled = store.cinematicCamera;
    engine.camera.ultraCinematics = store.particleQuality === 'ultra';

    let logicalW = 1;
    let logicalH = 1;
    let dpr = 1;
    let raf = 0;
    let last = performance.now();
    let playing = true;
    let finished = false;
    const paint = (dt: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderer.render(ctx, engine, dt, logicalW, logicalH);
      const time = session.elapsed.toFixed(2);
      if (clock.current && clock.current.textContent !== time) clock.current.textContent = time;
      if (damage.current && damage.current.textContent !== String(totalDamage)) damage.current.textContent = String(totalDamage);
    };
    // A settled replay needs a repaint only after a resize or late asset decode.
    const refresh = () => {
      if (!playing && !raf) raf = requestAnimationFrame(() => {
        raf = 0;
        paint(0);
      });
    };
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      logicalW = Math.max(1, Math.round(r.width));
      logicalH = Math.max(1, Math.round(r.height));
      const budget = qualityProfile(store.particleQuality).maxPixels;
      dpr = Math.min(2, targetDprFor(store.particleQuality, window.devicePixelRatio || 1),
        Math.sqrt(budget / (logicalW * logicalH)));
      canvas.width = Math.round(logicalW * dpr);
      canvas.height = Math.round(logicalH * dpr);
      engine.camera.setViewport(logicalW, logicalH);
      refresh();
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    const unsubscribeAssets = assetLoader.subscribe(refresh);
    const unsubscribeSprites = spriteLoader.subscribe(refresh);
    const advance = (dt: number) => {
      finished = !session.step(dt);
      paint(dt);
      if (finished) {
        playing = false;
        setStatus('finished');
      }
    };
    const frame = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)) * (slowRef.current ? 0.4 : 1);
      last = now;
      advance(dt);
      if (playing) raf = requestAnimationFrame(frame);
    };
    controls.current = {
      toggle() {
        if (finished) return;
        cancelAnimationFrame(raf);
        playing = !playing;
        last = performance.now();
        raf = playing ? requestAnimationFrame(frame) : 0;
        setStatus(playing ? 'playing' : 'paused');
      },
      style(clean, filter) {
        renderer.cleanFrame = clean;
        renderer.photoFilter = PHOTO_FILTERS[filter].id;
        refresh();
      },
      reframe(dx, dy, scale) {
        if (playing) return;
        const cam = engine.camera;
        cam.zoom = Math.max(cam.minZoom, Math.min(cam.maxZoom, cam.zoom * scale));
        cam.snapTo(cam.x - dx / cam.zoom, cam.y - dy / cam.zoom);
        refresh();
      },
      next() {
        if (!playing && !finished) advance(FIXED_DT);
      },
    };
    raf = requestAnimationFrame(frame);

    return () => {
      controls.current = null;
      cancelAnimationFrame(raf);
      unsubscribeAssets();
      unsubscribeSprites();
      ro?.disconnect();
      renderer.dispose();
    };
  }, [replay, run]);

  useEffect(() => {
    controls.current?.style(clean, filter);
  }, [clean, filter, replay, run]);

  const capture = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const time = clock.current?.textContent;
    setFailed(false);
    try {
      canvas.toBlob((blob) => {
        if (!blob) return setFailed(true);
        const link = document.createElement('a');
        link.download = `PokeWorms-T${replay.turn}-${time}s.png`;
        link.href = URL.createObjectURL(blob);
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      });
    } catch {
      setFailed(true);
    }
  };

  const playing = status === 'playing';
  const finished = status === 'finished';
  const button = 'inline-flex items-center justify-center gap-1.5 px-3 min-h-10 rounded-xl text-xs font-black cursor-pointer disabled:opacity-40 disabled:cursor-default';
  const neutral = `${button} bg-slate-800 enabled:hover:bg-slate-700 text-slate-100 border border-slate-600`;
  const restart = () => setRun((n) => n + 1);

  return (
    <ModalDialog open onClose={onClose} title="Repetición" subtitle={title} maxWidthClass="max-w-4xl">
      <div className="space-y-2">
        <div className="relative w-full aspect-video max-h-[min(60dvh,calc(92dvh-150px))] rounded-xl overflow-hidden comic-border bg-slate-950">
          <canvas ref={canvasRef} aria-label="Repetición del disparo"
            className={`absolute inset-0 w-full h-full block ${playing ? '' : 'touch-none cursor-grab active:cursor-grabbing'}`}
            onPointerDown={(e) => {
              if (playing || !e.isPrimary || e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
            }}
            onPointerMove={(e) => {
              const last = drag.current;
              if (!last || last.id !== e.pointerId) return;
              controls.current?.reframe(e.clientX - last.x, e.clientY - last.y, 1);
              last.x = e.clientX;
              last.y = e.clientY;
            }}
            onLostPointerCapture={() => { drag.current = null; }}
          />
          {!playing && (
            <div className="absolute bottom-2 right-2 flex gap-1">
              <button type="button" className={neutral} aria-label="Alejar" onClick={() => controls.current?.reframe(0, 0, 0.8)}>
                <ZoomOut size={16} />
              </button>
              <button type="button" className={neutral} aria-label="Acercar" onClick={() => controls.current?.reframe(0, 0, 1.25)}>
                <ZoomIn size={16} />
              </button>
            </div>
          )}
          <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-2 rounded-md bg-slate-950/85 px-2 py-1 text-[11px] font-black tracking-wider text-white">
            <span className={playing ? 'text-rose-300' : 'text-amber-300'}>{finished ? 'FIN' : playing ? '● REPLAY' : 'PAUSA'}</span>
            <output ref={clock} aria-live="off" className="font-mono tabular-nums" />s
          </div>
          <div className="pointer-events-none absolute top-2 right-2 rounded-md bg-slate-950/85 px-2 py-1 text-[11px] font-black text-amber-300">
            <span ref={damage} /> DAÑO
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <button type="button" className={`${button} bg-teal-300 hover:bg-teal-200 text-slate-950`}
            onClick={finished ? restart : () => controls.current?.toggle()}>
            {playing ? <Pause size={16} /> : <Play size={16} />}
            {finished ? 'Reproducir' : playing ? 'Pausar' : 'Continuar'}
          </button>
          <button type="button" className={neutral} disabled={status !== 'paused'} onClick={() => controls.current?.next()}
            aria-label="Avanzar un fotograma" title="Avanzar un fotograma">
            <StepForward size={16} />
          </button>
          <button type="button" aria-pressed={slowMo} aria-label="Cámara lenta"
            className={slowMo ? `${button} bg-amber-300 text-slate-950` : neutral}
            onClick={() => { slowRef.current = !slowMo; setSlowMo(!slowMo); }}>
            <Gauge size={16} /> <span className="hidden lg:inline">Cámara lenta</span> 0,4×
          </button>
          <button type="button" className={neutral} onClick={restart} aria-label="Otra vez" title="Otra vez">
            <RotateCcw size={16} /> <span className="hidden lg:inline">Otra vez</span>
          </button>
          <button type="button" aria-pressed={!clean} aria-label="Indicadores de combate" title="Indicadores de combate"
            className={clean ? neutral : `${button} bg-amber-300 text-slate-950`} onClick={() => setClean(!clean)}>
            <Eye size={16} />
          </button>
          <button type="button" className={`${neutral} min-w-28`} title="Cambiar filtro"
            onClick={() => setFilter((i) => (i + 1) % PHOTO_FILTERS.length)}>
            <Palette size={16} /> {PHOTO_FILTERS[filter].label}
          </button>
          <button type="button" className={neutral} onClick={capture} aria-label="Guardar captura PNG" title="Guardar captura PNG">
            <Camera size={16} /> PNG
          </button>
        </div>
        {failed && <p role="alert">No se pudo guardar la captura.</p>}
      </div>
    </ModalDialog>
  );
}
