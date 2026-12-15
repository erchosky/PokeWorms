import { memo, useEffect, useState } from 'react';
import { Calendar, Flame, Play } from 'lucide-react';
import type { DailyChallengeRecord, DailyMutator, DailyStreak } from '../../data/missions';
import { STREAK_TICKET_MILESTONES, streakXpBonus } from '../../data/missions';
import { useOnlineStore } from '../../store/useOnlineStore';
import {
  DailyLeaderboard,
  fetchDailyLeaderboard,
  getCachedDailyLeaderboard,
  onDailyLeaderboard,
} from '../../net/dailyLeaderboard';

/**
 * Daily Challenge strip on top of the mission pass: the crazy rule of the day, the streak (and
 * what the next day pays), your best, and the day's server leaderboard. Turns the Daily into a
 * shared appointment instead of a lonely high score.
 */
export const DailyBoard = memo(function DailyBoard({
  todayKey,
  mutator,
  streak,
  record,
  onPlay,
}: {
  todayKey: string;
  mutator: DailyMutator;
  streak: DailyStreak;
  record: DailyChallengeRecord | null;
  onPlay: () => void;
}) {
  const signedIn = useOnlineStore((s) => Boolean(s.account));
  const [board, setBoard] = useState<DailyLeaderboard | null>(() => getCachedDailyLeaderboard(todayKey));

  useEffect(() => {
    const off = onDailyLeaderboard((b) => {
      if (b.dateKey === todayKey) setBoard(b);
    });
    // Only once the menu is idle: the leaderboard never delays the first frame
    const idle = (cb: () => void) =>
      typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(cb, { timeout: 2500 }) : window.setTimeout(cb, 800);
    idle(() => void fetchDailyLeaderboard(todayKey));
    return off;
  }, [todayKey, signedIn]);

  const playedToday = streak.lastDateKey === todayKey;
  const nextDay = playedToday ? streak.current + 1 : streak.current + 1;
  const nextTicket = STREAK_TICKET_MILESTONES.find((d) => d >= nextDay);
  const top = board?.entries.slice(0, 5) ?? [];
  const me = board?.me ?? null;

  return (
    <div className="mx-2 mb-2 p-2 rounded-lg bg-fuchsia-950/45 border border-fuchsia-400/40 text-[0.625rem] space-y-1.5">
      <div className="flex items-start gap-2">
        <span className="text-lg leading-none" aria-hidden="true">{mutator.emoji}</span>
        <div className="min-w-0 flex-1">
          <div className="font-black text-fuchsia-200 flex items-center gap-1">
            <Calendar className="w-3 h-3" aria-hidden="true" /> Reto Diario · {mutator.name}
          </div>
          <div className="text-slate-300 leading-snug">{mutator.description}</div>
        </div>
        <button
          type="button"
          onClick={onPlay}
          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-fuchsia-400 hover:bg-fuchsia-300 text-slate-950 font-black cursor-pointer border border-black"
        >
          <Play className="w-3 h-3 fill-slate-950" aria-hidden="true" /> {playedToday ? 'Mejorar' : 'Jugar'}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-black">
        <span className={`inline-flex items-center gap-1 ${streak.current > 0 ? 'text-orange-300' : 'text-slate-400'}`}>
          <Flame className="w-3 h-3" aria-hidden="true" /> Racha {streak.current} {streak.current === 1 ? 'día' : 'días'}
          {streak.best > streak.current && <span className="text-slate-500 font-bold"> (mejor {streak.best})</span>}
        </span>
        {!playedToday && (
          <span className="text-amber-200 font-bold">
            Hoy: +{streakXpBonus(nextDay)} XP de racha{nextTicket === nextDay ? ' + 🎟️' : ''}
          </span>
        )}
        {playedToday && nextTicket && (
          <span className="text-slate-400 font-bold">🎟️ al día {nextTicket}</span>
        )}
        {record && (
          <span className="text-emerald-300">
            Tu récord: {record.bestScore} pts{record.completed ? ' ✓' : ''}
          </span>
        )}
      </div>

      {board && board.total > 0 ? (
        <div className="space-y-0.5">
          <div className="text-slate-400 font-black uppercase tracking-wide text-[0.5625rem]">
            Ranking de hoy · {board.total} {board.total === 1 ? 'entrenador' : 'entrenadores'}
          </div>
          <ol className="space-y-px">
            {top.map((e) => (
              <li
                key={`${e.rank}-${e.displayName}`}
                className={`flex items-center justify-between gap-2 px-1.5 py-0.5 rounded ${e.isMe ? 'bg-amber-400/20 text-amber-100' : 'text-slate-200'}`}
              >
                <span className="truncate">
                  <span className="tabular-nums text-slate-400">#{e.rank}</span> {e.displayName}
                  {e.won ? ' 🏆' : ''}
                </span>
                <span className="tabular-nums font-black shrink-0">{e.score}</span>
              </li>
            ))}
          </ol>
          {me && !top.some((e) => e.isMe) && (
            <div className="px-1.5 text-amber-200 font-black">
              Tú: #{me.rank} · {me.score} pts
            </div>
          )}
        </div>
      ) : (
        <div className="text-slate-400">
          {signedIn
            ? 'Aún nadie ha jugado el reto de hoy: ¡estrena el ranking!'
            : 'Inicia sesión para entrar en el ranking del día (tu racha y récord ya se guardan).'}
        </div>
      )}
    </div>
  );
});
