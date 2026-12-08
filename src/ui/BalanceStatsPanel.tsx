import { memo, useMemo } from 'react';
import { HELD_ITEMS } from '../data/heldItems';
import { POKEMON_SKINS } from '../data/pokemonSkins';
import { WEAPONS } from '../data/weapons';
import type { PersistedBalanceTelemetry } from '../engine/MatchStats';
import { HeldItemSpriteIcon, WeaponSpriteIcon } from './AssetIcons';

/** Below this many samples a win rate is noise, so no strong/weak verdict is shown. */
export const MIN_BALANCE_SAMPLES = 5;

export type BalanceVerdict = 'strong' | 'weak' | 'ok' | 'few';

/** Win-rate based verdict: >60% looks overtuned, <40% undertuned (with enough samples). */
export function getBalanceVerdict(wins: number, samples: number): BalanceVerdict {
  if (samples < MIN_BALANCE_SAMPLES) return 'few';
  const rate = wins / samples;
  if (rate > 0.6) return 'strong';
  if (rate < 0.4) return 'weak';
  return 'ok';
}

const VERDICT_UI: Record<BalanceVerdict, { label: string; cls: string }> = {
  strong: { label: 'Muy fuerte', cls: 'bg-rose-500/25 text-rose-200 border-rose-400/70' },
  weak: { label: 'Flojo', cls: 'bg-sky-500/20 text-sky-200 border-sky-400/60' },
  ok: { label: 'Equilibrado', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60' },
  few: { label: 'Pocos datos', cls: 'bg-slate-700/60 text-slate-400 border-slate-600' },
};

function pct(wins: number, samples: number): string {
  return samples > 0 ? `${Math.round((wins / samples) * 100)}%` : '—';
}

function VerdictChip({ verdict }: { verdict: BalanceVerdict }) {
  const ui = VERDICT_UI[verdict];
  return (
    <span className={`inline-block px-1.5 py-0.5 rounded-md border text-[0.65rem] font-black whitespace-nowrap ${ui.cls}`}>
      {ui.label}
    </span>
  );
}

const TH = 'px-3 py-2.5 text-center';
const TABLE_WRAP = 'overflow-auto max-h-[46vh] rounded-2xl border border-slate-700 custom-scroll';
const THEAD = 'sticky top-0 bg-slate-800 text-slate-200 font-black uppercase';

/**
 * Local balance dashboard built from every finished offline match: weapon / creature / held-item win
 * rates with a strong-or-weak verdict, so tuning decisions are based on data instead of feel.
 */
export const BalanceStatsPanel = memo(function BalanceStatsPanel({
  telemetry,
}: {
  telemetry: PersistedBalanceTelemetry | null;
}) {
  const weaponRows = useMemo(
    () =>
      WEAPONS.map((w) => {
        const rec = telemetry?.weapons[w.id];
        const uses = rec?.uses ?? 0;
        const teamMatches = rec?.teamMatches ?? 0;
        const teamWins = rec?.teamWins ?? 0;
        return {
          def: w,
          uses,
          dmg: rec?.totalDamage ?? 0,
          kos: rec?.kos ?? 0,
          teamMatches,
          teamWins,
          verdict: getBalanceVerdict(teamWins, teamMatches),
        };
      }).sort((a, b) => b.uses - a.uses),
    [telemetry],
  );

  const skinRows = useMemo(
    () =>
      POKEMON_SKINS.map((s) => {
        const rec = telemetry?.skins[s.id];
        const matches = rec?.matches ?? 0;
        const wins = rec?.wins ?? 0;
        return { def: s, matches, wins, kos: rec?.kos ?? 0, verdict: getBalanceVerdict(wins, matches) };
      })
        .filter((r) => r.matches > 0)
        .sort((a, b) => b.matches - a.matches),
    [telemetry],
  );

  const itemRows = useMemo(
    () =>
      HELD_ITEMS.filter((h) => h.id !== 'none').map((h) => {
        const rec = telemetry?.heldItems?.[h.id];
        const picks = rec?.picks ?? 0;
        const wins = rec?.wins ?? 0;
        return { def: h, picks, wins, kos: rec?.kos ?? 0, verdict: getBalanceVerdict(wins, picks) };
      }).sort((a, b) => b.picks - a.picks),
    [telemetry],
  );

  const flagged = [
    ...weaponRows.filter((r) => r.verdict === 'strong' || r.verdict === 'weak').map((r) => ({ name: r.def.name, verdict: r.verdict })),
    ...skinRows.filter((r) => r.verdict === 'strong' || r.verdict === 'weak').map((r) => ({ name: r.def.name, verdict: r.verdict })),
    ...itemRows.filter((r) => r.verdict === 'strong' || r.verdict === 'weak').map((r) => ({ name: r.def.name, verdict: r.verdict })),
  ];

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-300">
        Datos de tus {telemetry?.totalMatches ?? 0} partidas offline. «% victoria» es la proporción de partidas que
        ganó el equipo que usó o llevó esa opción. Se marca <b>Muy fuerte</b> por encima del 60 % y <b>Flojo</b> por
        debajo del 40 %, a partir de {MIN_BALANCE_SAMPLES} partidas.
      </p>

      {flagged.length > 0 && (
        <div className="rounded-2xl border border-amber-500/50 bg-amber-950/30 p-3 text-xs" role="status">
          <p className="font-black text-amber-200 mb-1.5">A revisar</p>
          <div className="flex flex-wrap gap-1.5">
            {flagged.map((f) => (
              <span key={f.name} className="inline-flex items-center gap-1">
                <span className="font-bold text-white">{f.name}</span>
                <VerdictChip verdict={f.verdict} />
              </span>
            ))}
          </div>
        </div>
      )}

      <section aria-label="Equilibrio de armas">
        <h3 className="font-black text-white text-sm mb-1.5">Armas</h3>
        <div className={TABLE_WRAP}>
          <table className="w-full text-xs text-left">
            <thead className={THEAD}>
              <tr>
                <th scope="col" className="px-3 py-2.5">Arma</th>
                <th scope="col" className={TH}>Usos</th>
                <th scope="col" className={TH}>Daño / uso</th>
                <th scope="col" className={TH}>KOs</th>
                <th scope="col" className={TH}>% victoria</th>
                <th scope="col" className={TH}>Veredicto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-900/70">
              {weaponRows.map((r) => (
                <tr key={r.def.id} className="hover:bg-slate-800/50">
                  <td className="px-3 py-2 font-black text-white">
                    <span className="flex items-center gap-2">
                      <WeaponSpriteIcon weaponId={r.def.id} fallbackGlyph={r.def.iconGlyph} size={22} className="w-5 h-5" />
                      {r.def.name}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center tabular-nums text-slate-200">{r.uses}</td>
                  <td className="px-3 py-2 text-center tabular-nums text-sky-300 font-bold">
                    {r.uses > 0 ? Math.round(r.dmg / r.uses) : 0}
                  </td>
                  <td className="px-3 py-2 text-center tabular-nums text-rose-300 font-bold">{r.kos}</td>
                  <td className="px-3 py-2 text-center tabular-nums text-amber-200 font-bold">{pct(r.teamWins, r.teamMatches)}</td>
                  <td className="px-3 py-2 text-center"><VerdictChip verdict={r.verdict} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="Equilibrio de objetos equipables">
        <h3 className="font-black text-white text-sm mb-1.5">Objetos equipables</h3>
        <div className={TABLE_WRAP}>
          <table className="w-full text-xs text-left">
            <thead className={THEAD}>
              <tr>
                <th scope="col" className="px-3 py-2.5">Objeto</th>
                <th scope="col" className={TH}>Llevado</th>
                <th scope="col" className={TH}>KOs</th>
                <th scope="col" className={TH}>% victoria</th>
                <th scope="col" className={TH}>Veredicto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-900/70">
              {itemRows.map((r) => (
                <tr key={r.def.id} className="hover:bg-slate-800/50">
                  <td className="px-3 py-2 font-black text-white">
                    <span className="flex items-center gap-2">
                      <HeldItemSpriteIcon itemId={r.def.id} size={20} className="w-5 h-5" />
                      {r.def.name}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center tabular-nums text-slate-200">{r.picks}</td>
                  <td className="px-3 py-2 text-center tabular-nums text-rose-300 font-bold">{r.kos}</td>
                  <td className="px-3 py-2 text-center tabular-nums text-amber-200 font-bold">{pct(r.wins, r.picks)}</td>
                  <td className="px-3 py-2 text-center"><VerdictChip verdict={r.verdict} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="Equilibrio de Poké-Worms">
        <h3 className="font-black text-white text-sm mb-1.5">Poké-Worms usados</h3>
        {skinRows.length === 0 ? (
          <p className="text-xs text-slate-400">Juega alguna partida para ver datos.</p>
        ) : (
          <div className={TABLE_WRAP}>
            <table className="w-full text-xs text-left">
              <thead className={THEAD}>
                <tr>
                  <th scope="col" className="px-3 py-2.5">Poké-Worm</th>
                  <th scope="col" className={TH}>Partidas</th>
                  <th scope="col" className={TH}>KOs</th>
                  <th scope="col" className={TH}>% victoria</th>
                  <th scope="col" className={TH}>Veredicto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 bg-slate-900/70">
                {skinRows.map((r) => (
                  <tr key={r.def.id} className="hover:bg-slate-800/50">
                    <td className="px-3 py-2 font-black text-white">{r.def.name}</td>
                    <td className="px-3 py-2 text-center tabular-nums text-slate-200">{r.matches}</td>
                    <td className="px-3 py-2 text-center tabular-nums text-rose-300 font-bold">{r.kos}</td>
                    <td className="px-3 py-2 text-center tabular-nums text-amber-200 font-bold">{pct(r.wins, r.matches)}</td>
                    <td className="px-3 py-2 text-center"><VerdictChip verdict={r.verdict} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
});
