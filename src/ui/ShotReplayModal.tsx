import { useEffect, useRef, useState } from 'react';
import { Gauge, RotateCcw } from 'lucide-react';
import { soundEngine } from '../audio/SoundEngine';
import { ShotReplayRecord } from '../engine/ShotReplay';
import { startShotReplay } from '../engine/ShotReplayRunner';
import { CanvasRenderer } from '../renderer/CanvasRenderer';
import { spriteLoader } from '../renderer/SpriteLoader';
import { useGameStore } from '../store/useGameStore';
import { ModalDialog } from './ModalDialog';

interface ShotReplayModalProps {
  replay: ShotReplayRecord;
  title: string;
  onClose: () => void;
}

/**
 * Plays the match's best shot again: the world is restored to the instant before the trigger
 * was pulled and the real engine re-simulates the flight, the blast and the damage.
 */
export function ShotReplayModal({ replay, title, onClose }: ShotReplayModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [run, setRun] = useState(0);
  const [slowMo, setSlowMo] = useState(false);
  const [finished, setFinished] = useState(false);
  const slowRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: false });
    if (!canvas || !ctx) return;
    setFinished(false);

    const skins = Array.from(new Set(replay.save.config.teams.flatMap((t) => t.members.map((m) => m.skinId))));
    spriteLoader.preloadAll(skins);

    const store = useGameStore.getState();
    const renderer = new CanvasRenderer();
    renderer.particles.setQuality(store.particleQuality);
    renderer.colorblindMode = store.colorblindMode;
    const session = startShotReplay(replay, {
      onEvent: (ev) => {
        renderer.handleEngineEvent(ev);
        soundEngine.handleEngineEvent(ev);
      },
      onTerrainRegionDirty: (rect, scorch) => renderer.handleTerrainRegionDirty(session.engine.terrain, rect, Boolean(scorch)),
      onTerrainChunkDetached: (chunk) => renderer.handleTerrainChunkDetached(chunk),
      onTerrainChunkLanded: (chunk, rewelded) => renderer.handleTerrainChunkLanded(chunk, rewelded),
    });
    const engine = session.engine;
    renderer.syncTerrain(engine);
    engine.camera.shakeScale = store.screenShake;

    let logicalW = 1;
    let logicalH = 1;
    let dpr = 1;
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      logicalW = Math.max(1, Math.round(r.width));
      logicalH = Math.max(1, Math.round(r.height));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(logicalW * dpr);
      canvas.height = Math.round(logicalH * dpr);
      engine.camera.setViewport(logicalW, logicalH);
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    let raf = 0;
    let last = performance.now();
    let playing = true;
    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)) * (slowRef.current ? 0.4 : 1);
      last = now;
      if (playing) {
        playing = session.step(dt);
        if (!playing) setFinished(true);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderer.render(ctx, engine, playing ? dt : 0, logicalW, logicalH);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      renderer.dispose();
    };
  }, [replay, run]);

  return (
    <ModalDialog open onClose={onClose} title="Repetición" subtitle={title} maxWidthClass="max-w-3xl">
      <div className="space-y-2">
        <div className="relative w-full aspect-video max-h-[58dvh] rounded-xl overflow-hidden comic-border bg-slate-950">
          <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" aria-label="Repetición del mejor disparo" />
          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-red-600 text-white text-[0.625rem] font-black tracking-wider">
            ● REPLAY
          </span>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              slowRef.current = !slowMo;
              setSlowMo(!slowMo);
            }}
            aria-pressed={slowMo}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer border ${
              slowMo ? 'bg-amber-400 text-slate-950 border-black' : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
          >
            <Gauge className="w-3.5 h-3.5" aria-hidden="true" /> Cámara lenta
          </button>
          <button
            type="button"
            onClick={() => setRun((n) => n + 1)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer comic-border-sm ${
              finished ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> Otra vez
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
