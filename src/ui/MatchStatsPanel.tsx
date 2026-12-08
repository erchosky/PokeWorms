import { useMemo, useState } from 'react';
import { BarChart3, Bot, ChevronDown, Skull, User } from 'lucide-react';
import { getWeaponById, WeaponId } from '../data/weapons';
import { MatchConfig, MatchSummary, WormMatchStat } from '../engine/types';
import { WeaponSpriteIcon } from './AssetIcons';
import { WormPreviewCanvas } from './WormPreviewCanvas';

type Side = 'all' | 'players' | 'cpu';

interface MatchStatsPanelProps {
  summary: MatchSummary;
  config: MatchConfig | null;
  /** Online: the local player's id, so "Tú" means your own team. */
  localPlayerId?: string;
}

/**
 * End-of-match breakdown: a button opens team-by-team stats, filterable by players or CPU,
 * with a head-to-head comparison, per-Poké-Worm numbers and each team's most used weapons.
 */
export function MatchStatsPanel({ summary, config, localPlayerId }: MatchStatsPanelProps) {
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<Side>('all');

  const teamKind = useMemo(() => {
    const map = new Map<string, 'player' | 'cpu'>();
    for (const t of config?.teams ?? []) {
      const isMine = localPlayerId ? t.members.some((m) => m.ownerPlayerId === localPlayerId) : false;
      const humanOwned = t.members.some((m) => m.ownerPlayerId) || t.controller === 'human';
      map.set(t.id, isMine || humanOwned ? 'player' : 'cpu');
    }
    return map;
  }, [config, localPlayerId]);

  const hasCpu = summary.teamStats.some((t) => teamKind.get(t.teamId) === 'cpu');
  const hasPlayers = summary.teamStats.some((t) => teamKind.get(t.teamId) !== 'cpu');

  const teams = summary.teamStats.filter((t) => {
    if (side === 'all') return true;
    const kind = teamKind.get(t.teamId) ?? 'player';
    return side === 'cpu' ? kind === 'cpu' : kind === 'player';
  });

  const maxDamage = Math.max(1, ...summary.teamStats.map((t) => t.totalDamageDealt));
  const maxKos = Math.max(1, ...summary.teamStats.map((t) => t.kos));
  const maxSuper = Math.max(1, ...summary.teamStats.map((t) => t.superEffectiveHits));

  return (
    <div className="bg-slate-900/90 rounded-2xl comic-border overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 cursor-pointer hover:bg-slate-800/60"
      >
        <span className="inline-flex items-center gap-2 text-sm font-black text-white">
          <BarChart3 className="w-5 h-5 text-sky-300" aria-hidden="true" /> Estadísticas de los equipos
        </span>
        <span className="inline-flex items-center gap-2 text-xs font-bold text-slate-400">
          {open ? 'Ocultar' : 'Ver detalles'}
          <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </span>
      </button>

      {open && (
        <div className="px-3 sm:px-4 pb-4 space-y-3">
          {/* Who to show */}
          {hasCpu && hasPlayers && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar equipos">
              {(
                [
                  { id: 'all', label: 'Todos', icon: null },
                  { id: 'players', label: localPlayerId ? 'Tu equipo / Jugadores' : 'Jugadores', icon: <User className="w-3.5 h-3.5" aria-hidden="true" /> },
                  { id: 'cpu', label: 'Solo CPU', icon: <Bot className="w-3.5 h-3.5" aria-hidden="true" /> },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSide(f.id)}
                  aria-pressed={side === f.id}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-black border cursor-pointer ${
                    side === f.id
                      ? 'bg-sky-500 border-sky-300 text-slate-950'
                      : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {f.icon} {f.label}
                </button>
              ))}
            </div>
          )}

          {/* Head-to-head comparison (always all teams, so you can compare) */}
          {side === 'all' && (
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 space-y-2.5">
              <CompareRow label="Daño total" teams={summary.teamStats} get={(t) => t.totalDamageDealt} max={maxDamage} />
              <CompareRow label="KOs" teams={summary.teamStats} get={(t) => t.kos} max={maxKos} />
              <CompareRow label="Súper eficaces" teams={summary.teamStats} get={(t) => t.superEffectiveHits} max={maxSuper} />
            </div>
          )}

          {teams.map((t) => {
            const worms = (summary.wormStats ?? []).filter((w) => w.teamId === t.teamId);
            const uses = Object.entries(summary.teamWeaponUses?.[t.teamId] ?? {})
              .filter(([, n]) => n > 0)
              .sort((a, b) => b[1] - a[1]);
            const shots = uses.reduce((acc, [, n]) => acc + n, 0);
            const kind = teamKind.get(t.teamId) ?? 'player';
            return (
              <section key={t.teamId} className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden">
                <header className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-800" style={{ boxShadow: `inset 4px 0 0 ${t.color}` }}>
                  <span className="inline-flex items-center gap-1.5 font-black text-sm" style={{ color: t.color }}>
                    {kind === 'cpu' ? <Bot className="w-4 h-4" aria-hidden="true" /> : <User className="w-4 h-4" aria-hidden="true" />}
                    {t.teamName}
                    {summary.winnerTeamId === t.teamId && <span className="text-amber-300">🏆</span>}
                  </span>
                  <span className="text-[0.6875rem] font-bold text-slate-400">
                    {t.aliveWorms} vivos · {shots} disparos
                  </span>
                </header>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-px bg-slate-800">
                  <Stat label="Daño" value={t.totalDamageDealt} tone="text-white" />
                  <Stat label="KOs" value={t.kos} tone="text-rose-300" />
                  <Stat label="Súper ef." value={t.superEffectiveHits} tone="text-amber-300" />
                  <Stat label="Al agua" value={t.drownings} tone="text-sky-300" hint="Poké-Worms de este equipo que cayeron al agua" />
                  <Stat label="Daño/tiro" value={shots > 0 ? Math.round(t.totalDamageDealt / shots) : '—'} tone="text-emerald-300" hint="Daño medio por disparo" />
                  <Stat label="Terreno" value={`${Math.round(t.terrainDestroyed / 1000)}k px`} tone="text-slate-200" />
                </div>

                {worms.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="text-[0.625rem] uppercase text-slate-400 font-black">
                        <tr>
                          <th className="px-3 py-1.5">Poké-Worm</th>
                          <th className="px-2 py-1.5 text-center">Vida</th>
                          <th className="px-2 py-1.5 text-center">Daño</th>
                          <th className="px-2 py-1.5 text-center">KOs</th>
                          <th className="px-2 py-1.5 text-center">Disparos</th>
                          <th className="px-3 py-1.5 text-right">Mejor tiro</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {[...worms].sort((a, b) => b.damageDealt - a.damageDealt).map((w) => (
                          <WormRow key={w.wormId} w={w} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {uses.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-t border-slate-800">
                    <span className="text-[0.625rem] font-black uppercase text-slate-500 mr-1">Armas</span>
                    {uses.slice(0, 6).map(([wid, n]) => {
                      const def = getWeaponById(wid as WeaponId);
                      return (
                        <span key={wid} className="inline-flex items-center gap-1 pl-1 pr-2 py-0.5 rounded-lg bg-slate-800 text-[0.6875rem] font-bold text-slate-200">
                          <WeaponSpriteIcon weaponId={def.id} fallbackGlyph={def.iconGlyph} size={18} className="w-[1.125rem] h-[1.125rem]" />
                          {def.name} <span className="text-amber-300 tabular-nums">×{n}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone, hint }: { label: string; value: number | string; tone: string; hint?: string }) {
  return (
    <div className="bg-slate-950/80 px-2 py-1.5 text-center" title={hint}>
      <div className={`text-sm font-black tabular-nums ${tone}`}>{value}</div>
      <div className="text-[0.5625rem] font-black uppercase text-slate-500">{label}</div>
    </div>
  );
}

function WormRow({ w }: { w: WormMatchStat }) {
  return (
    <tr className={w.alive ? '' : 'opacity-60'}>
      <td className="px-3 py-1">
        <span className="inline-flex items-center gap-1.5 font-black text-slate-100">
          <WormPreviewCanvas skinId={w.skinId} size={24} animate={false} />
          {w.name}
          {!w.alive && <Skull className="w-3 h-3 text-slate-500" aria-label="KO" />}
        </span>
      </td>
      <td className="px-2 py-1 text-center font-bold tabular-nums text-emerald-300">{w.alive ? w.hpLeft : '—'}</td>
      <td className="px-2 py-1 text-center font-black tabular-nums text-white">{w.damageDealt}</td>
      <td className="px-2 py-1 text-center font-bold tabular-nums text-rose-300">{w.kos}</td>
      <td className="px-2 py-1 text-center font-bold tabular-nums text-slate-300">{w.shots}</td>
      <td className="px-3 py-1 text-right font-bold tabular-nums text-amber-300">{w.bestShot}</td>
    </tr>
  );
}

function CompareRow({
  label,
  teams,
  get,
  max,
}: {
  label: string;
  teams: MatchSummary['teamStats'];
  get: (t: MatchSummary['teamStats'][number]) => number;
  max: number;
}) {
  return (
    <div className="space-y-1">
      <div className="text-[0.625rem] font-black uppercase text-slate-400">{label}</div>
      {teams.map((t) => (
        <div key={t.teamId} className="flex items-center gap-2">
          <span className="w-24 sm:w-32 truncate text-[0.6875rem] font-black" style={{ color: t.color }}>
            {t.teamName}
          </span>
          <div className="flex-1 h-2.5 rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${Math.round((get(t) / max) * 100)}%`, backgroundColor: t.color }} />
          </div>
          <span className="w-10 text-right text-[0.6875rem] font-black tabular-nums text-slate-200">{get(t)}</span>
        </div>
      ))}
    </div>
  );
}
