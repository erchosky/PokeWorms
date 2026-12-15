import { memo } from 'react';
import { RANK_TIERS } from '../../../net/protocol';
import { RANKED_TRAILS } from '../../../data/progression';
import { Medal, Trophy } from 'lucide-react';
import { useOnlineStore } from '../../../store/useOnlineStore';
import { WormPreviewCanvas } from '../../WormPreviewCanvas';

export const RankingTabPanel = memo(function RankingTabPanel() {
  const leaderboardMode = useOnlineStore((s) => s.leaderboardMode);
  const leaderboard = useOnlineStore((s) => s.leaderboard);
  const setLeaderboardMode = useOnlineStore((s) => s.setLeaderboardMode);

  return (
    <div className="bg-slate-900/90 p-5 rounded-2xl comic-border space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-white inline-flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-400" /> Clasificación Oficial ELO
          </h2>
          <p className="text-xs font-semibold text-slate-300">
            Solo las partidas Ranked emparejadas entre humanos suman o restan puntos ELO.
          </p>
        </div>

        <div className="flex gap-2">
          {(['1v1', '4v4'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setLeaderboardMode(m)}
              className={`px-4 py-2 rounded-xl text-xs font-black comic-border-sm cursor-pointer ${
                leaderboardMode === m
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Ranking {m.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Ranked Season Rewards Tier Ladder */}
      <div className="bg-slate-950/75 p-3.5 rounded-2xl border border-amber-500/35 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-black uppercase text-amber-300">
            🏆 Recompensas de Temporada Ranked
          </span>
          <span className="text-[0.6875rem] text-slate-400">
            Exclusivas de Ranked (nunca por nivel): al alcanzar la liga son tuyas para siempre
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[0.7rem]">
          {RANKED_TRAILS.map((t, i) => ({
            tier: t.tierLabel,
            elo: `${RANK_TIERS.find((rt) => rt.id === t.minTier)?.minElo ?? 0}+`,
            reward: t.label,
            color: ['border-sky-400/40 text-sky-200', 'border-amber-400/50 text-amber-200', 'border-indigo-400/50 text-indigo-200', 'border-rose-400/60 text-rose-200'][i] ?? 'border-slate-600 text-slate-200',
          })).map((r) => (
            <div key={r.tier} className={`p-2 rounded-xl bg-slate-900/90 border ${r.color}`}>
              <div className="font-black">{r.tier}</div>
              <div className="text-[0.625rem] opacity-80">{r.elo} ELO</div>
              <div className="mt-1 font-bold text-white">{r.reward}</div>
            </div>
          ))}
        </div>
      </div>

      {leaderboard.length === 0 ? (
        <div className="p-8 text-center text-sm font-bold text-slate-400 border border-dashed border-slate-800 rounded-xl">
          Aún no hay entrenadores registrados en el ranking. ¡Crea tu cuenta y juega tu primer combate!
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-800/90 text-[0.6875rem] uppercase text-slate-300 font-black">
              <tr>
                <th className="px-3 py-2.5">#</th>
                <th className="px-3 py-2.5">Entrenador</th>
                <th className="px-3 py-2.5">Liga</th>
                <th className="px-3 py-2.5 text-center">ELO</th>
                <th className="px-3 py-2.5 text-center">V / D / E</th>
                <th className="px-3 py-2.5 text-center">% Vic.</th>
                <th className="px-3 py-2.5 text-right">KOs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {leaderboard.map((row) => {
                const isMe = Boolean(row.isMe);
                return (
                  <tr
                    key={`${row.rank}_${row.displayName}`}
                    className={
                      isMe
                        ? 'bg-amber-400/10'
                        : 'hover:bg-slate-800/40'
                    }
                  >
                    <td className="px-3 py-2.5 font-black text-amber-300">
                      {row.rank <= 3 ? (
                        <span className="inline-flex items-center gap-1">
                          <Medal
                            className={`w-4 h-4 ${
                              row.rank === 1
                                ? 'text-amber-400'
                                : row.rank === 2
                                  ? 'text-slate-300'
                                  : 'text-orange-400'
                            }`}
                          />
                          {row.rank}
                        </span>
                      ) : (
                        `#${row.rank}`
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <WormPreviewCanvas skinId={row.skinId} size={34} animate={false} />
                        <div>
                          <span className="font-black text-white block leading-tight">
                            {row.displayName}{' '}
                            {isMe && <span className="text-[0.625rem] text-amber-300">(TÚ)</span>}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className="px-2 py-0.5 rounded-lg text-xs font-black bg-slate-950 border border-slate-700"
                        style={{ color: row.tier.color }}
                      >
                        {row.tier.label}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-center font-black text-white tabular-nums">
                      {row.elo}
                    </td>
                    <td className="px-3 py-2.5 text-center text-xs font-bold tabular-nums">
                      <span className="text-emerald-400">{row.wins}</span> /{' '}
                      <span className="text-rose-400">{row.losses}</span> /{' '}
                      <span className="text-slate-400">{row.draws}</span>
                    </td>
                    <td className="px-3 py-2.5 text-center text-xs font-black text-sky-300 tabular-nums">
                      {row.winRate}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-black text-amber-300 tabular-nums">
                      {row.totalKos}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
});
