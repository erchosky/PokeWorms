import { memo, useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, Circle, Leaf, Skull, TriangleAlert } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';

const SHORT_QUERY = '(max-height: 520px)';

/**
 * Story HUD over the match: the objective tracker (top right column of the battle HUD, collapsible
 * on landscape phones) with Gloomworm's live alerts (rising water, locked wind, shots left), and
 * the guardian's bar (centre column, under the turn order). Both live inside the HUD's own flex
 * layout, so they push the other clusters aside instead of covering them.
 */
export const StoryObjectivesTracker = memo(function StoryObjectivesTracker() {
  const story = useGameStore((s) => s.hud?.story);
  const hidden = useGameStore((s) => s.pauseOpen || s.photoMode || s.arsenalOpen);
  const [collapsed, setCollapsed] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(SHORT_QUERY).matches,
  );

  // Flash the tracker open briefly when something changes, even when collapsed
  const doneCount = story?.objectives.filter((o) => o.done).length ?? 0;
  const [pulse, setPulse] = useState(false);
  useEffect(() => {
    if (doneCount === 0) return undefined;
    setPulse(true);
    const t = window.setTimeout(() => setPulse(false), 1600);
    return () => window.clearTimeout(t);
  }, [doneCount]);

  if (!story || hidden) return null;
  const allDone = story.objectives.every((o) => o.done);

  return (
      <section
        aria-label="Objetivos de la historia"
        className={`pointer-events-auto w-[min(17rem,26vw)] short:w-[min(12.5rem,26vw)] rounded-2xl border-2 bg-[#0b0f0a]/92 text-lime-50 transition-shadow ${
          pulse ? 'shadow-[0_0_0_3px_#a3e635,0_0_24px_#a3e63599]' : 'shadow-[0_3px_0_#000]'
        }`}
        style={{ borderColor: '#4d7c0f' }}
      >
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          className="w-full flex items-center gap-1.5 px-2.5 py-1.5 short:px-2 short:py-1 cursor-pointer text-left"
        >
          <span className="text-[0.6rem] font-black uppercase tracking-[0.16em] text-lime-400 shrink-0">{story.levelCode}</span>
          <span className="text-xs short:text-[0.68rem] font-black truncate flex-1">{collapsed ? story.objectives.map((o) => o.progress ?? (o.done ? '✓' : '…')).join(' · ') : story.title}</span>
          <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${collapsed ? '' : 'rotate-180'}`} aria-hidden="true" />
        </button>
        {!collapsed && (
          <div className="px-2.5 pb-2 short:px-2 short:pb-1.5 space-y-1">
            <ul className="space-y-0.5">
              {story.objectives.map((o) => (
                <li key={o.label} className={`flex items-center gap-1.5 text-xs short:text-[0.65rem] font-bold ${o.done ? 'text-lime-300' : ''}`}>
                  {o.done ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-lime-400" aria-label="hecho" />
                  ) : (
                    <Circle className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-label="pendiente" />
                  )}
                  <span className={`flex-1 min-w-0 truncate ${o.done ? 'line-through decoration-lime-500/70' : ''}`}>{o.label}</span>
                  {o.progress && <span className="tabular-nums text-amber-300">{o.progress}</span>}
                </li>
              ))}
            </ul>
            {allDone && <p className="text-[0.65rem] font-black text-lime-300">¡Objetivos cumplidos!</p>}
            {story.alerts.length > 0 && (
              <ul className="space-y-0.5 pt-0.5 border-t border-lime-900/70">
                {story.alerts.map((a) => (
                  <li key={a} className="flex items-center gap-1 text-[0.65rem] short:text-[0.6rem] font-black text-amber-200">
                    <TriangleAlert className="w-3 h-3 shrink-0 text-amber-400" aria-hidden="true" />
                    <span className="truncate">{a}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
  );
});

/** The guardian's health, armour and phase, in the HUD's centre column. */
export const StoryBossBar = memo(function StoryBossBar() {
  const boss = useGameStore((s) => s.hud?.story?.boss);
  const hidden = useGameStore((s) => s.pauseOpen || s.photoMode || s.arsenalOpen);
  if (!boss || hidden) return null;
  const bossPct = Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100));
  return (
        <section
          aria-label={`${boss.name}: ${boss.hp} de ${boss.maxHp} PV, fase ${boss.phase}`}
          className="pointer-events-none w-[min(30rem,100%)] short:w-[min(18rem,100%)] px-2 py-1 short:py-0.5 rounded-xl bg-slate-950/80 border border-rose-900/70"
        >
          <div className="flex items-center gap-2 mb-0.5">
            <Skull className="w-4 h-4 short:w-3 short:h-3 text-rose-400 shrink-0" aria-hidden="true" />
            <span className="story-title text-sm short:text-[0.7rem] truncate" style={{ fontFamily: 'var(--display)' }}>{boss.name}</span>
            <span className="ml-auto flex gap-1" aria-hidden="true">
              {[1, 2, 3].map((p) => (
                <span
                  key={p}
                  className={`px-1.5 rounded text-[0.6rem] font-black border ${
                    p === boss.phase ? 'bg-rose-600 border-rose-300 text-white' : p < boss.phase ? 'bg-slate-700 border-slate-600 text-slate-400' : 'bg-slate-900/80 border-slate-700 text-slate-500'
                  }`}
                >
                  {['I', 'II', 'III'][p - 1]}
                </span>
              ))}
            </span>
          </div>
          <div className="h-3.5 short:h-2.5 rounded-full bg-black/80 border-2 border-black overflow-hidden shadow-[0_2px_0_#000]">
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{
                width: `${bossPct}%`,
                background: boss.shield && !boss.armor ? 'linear-gradient(90deg,#166534,#4ade80,#bbf7d0)' : 'linear-gradient(90deg,#9f1239,#e11d48,#fb7185)',
              }}
            />
          </div>
          {boss.armor && boss.armor.hp > 0 && (
            <div className="mt-0.5 h-2 short:h-1.5 rounded-full bg-black/80 border border-black overflow-hidden" role="img" aria-label={`Armadura ${boss.armor.hp} de ${boss.armor.max}`}>
              <div className="h-full rounded-full bg-gradient-to-r from-sky-700 via-sky-400 to-cyan-200 transition-[width] duration-500" style={{ width: `${(boss.armor.hp / Math.max(1, boss.armor.max)) * 100}%` }} />
            </div>
          )}
          {(boss.shield || boss.phase === 1) && (
            <p className={`mt-0.5 flex items-center justify-center gap-1 text-[0.68rem] short:text-[0.58rem] font-black drop-shadow-[0_1px_0_#000] ${boss.armor && boss.armor.hp > 0 ? 'text-sky-200' : 'text-emerald-200'}`}>
              <Leaf className="w-3 h-3" aria-hidden="true" /> {boss.shieldLabel}
            </p>
          )}
        </section>
  );
});
