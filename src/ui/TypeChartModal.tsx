import { getSignatureForSkin } from '../data/signatureMoves';
import { memo, startTransition, useEffect, useMemo, useState } from 'react';
import { Lock, Search, Sparkles, Volume2 } from 'lucide-react';
import { soundEngine } from '../audio/SoundEngine';
import { getSkinLore, POKEMON_SKINS, ROLE_META } from '../data/pokemonSkins';
import { POKEDEX_ENTRIES } from '../data/pokedexEntries';
import {
  getMasteryTier,
  getSkinUnlockHint,
  getSkinUnlockLabel,
  getUnlockedOfflineSkins,
  isShinyActive,
  isShinyUnlocked,
  masteryRewardText,
  shinyRequiredTier,
} from '../data/progression';
import { tr } from '../i18n';
import {
  ALL_TYPES,
  REDUCED_IMMUNITY,
  SUPER_EFFECTIVE,
  TYPE_CHART,
  TYPE_META,
} from '../data/typeChart';
import { loadBalanceTelemetry } from '../engine/MatchStats';
import type { MatchConfig } from '../engine/types';
import { useGameStore } from '../store/useGameStore';
import { RoleSpriteIcon, TypeSpriteIcon } from './AssetIcons';
import { BalanceStatsPanel } from './BalanceStatsPanel';
import { ModalDialog } from './ModalDialog';
import { WormPreviewCanvas } from './WormPreviewCanvas';

export interface TypeChartModalProps {
  open: boolean;
  onClose: () => void;
}

/** Cards drawn in the first frame: the panel shows up at once, the rest fill in right after. */
const FIRST_FRAME_CARDS = 6;

function searchTerm(value: string) {
  return value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

type DexSkin = (typeof POKEMON_SKINS)[number];
interface DexEntry {
  skin: DexSkin;
  terms: string;
  /** Teams fielding this Poké-Worm in the current match (empty outside a match). */
  teams: { name: string; color: string }[];
}

function indexSkin(skin: DexSkin, teams: DexEntry['teams'] = []): DexEntry {
  return {
    skin,
    teams,
    terms: searchTerm([skin.name, skin.inspiration, TYPE_META[skin.type].label, ROLE_META[skin.role].label].join(' ')),
  };
}

const indexedSkins = POKEMON_SKINS.map((skin) => indexSkin(skin));

/** The Poké-Worms fielded in a match (any mode), in team order, each listed once. */
export function matchRosterEntries(config: Pick<MatchConfig, 'teams'> | null | undefined): DexEntry[] | null {
  if (!config?.teams?.length) return null;
  const byId = new Map<string, DexEntry>();
  for (const team of config.teams) {
    for (const member of team.members) {
      const skin = POKEMON_SKINS.find((s) => s.id === member.skinId);
      if (!skin) continue;
      const entry = byId.get(skin.id) ?? indexSkin(skin);
      if (!entry.teams.some((t) => t.name === team.name)) entry.teams.push({ name: team.name, color: team.color });
      byId.set(skin.id, entry);
    }
  }
  return byId.size ? [...byId.values()] : null;
}

export const TypeChartModal = memo(function TypeChartModal({ open, onClose }: TypeChartModalProps) {
  const [showAllCards, setShowAllCards] = useState(false);
  useEffect(() => {
    if (!open) {
      setShowAllCards(false);
      return;
    }
    const id = requestAnimationFrame(() => startTransition(() => setShowAllCards(true)));
    return () => cancelAnimationFrame(id);
  }, [open]);
  const [tab, setTab] = useState<'pokedex' | 'matrix' | 'telemetry'>('pokedex');
  const [visitedTabs, setVisitedTabs] = useState<{ pokedex: boolean; matrix: boolean; telemetry: boolean }>({
    pokedex: true,
    matrix: false,
    telemetry: false,
  });
  const selectTab = (next: 'pokedex' | 'matrix' | 'telemetry') => {
    setTab(next);
    setVisitedTabs((prev) => (prev[next] ? prev : { ...prev, [next]: true }));
  };
  const [query, setQuery] = useState('');
  const term = useMemo(() => searchTerm(query), [query]);
  // In a match (local, story or online) the Pokédex only lists who is actually on the field
  const matchConfig = useGameStore((s) => (s.screen === 'playing' ? s.activeMatchConfig : null));
  const roster = useMemo(() => matchRosterEntries(matchConfig), [matchConfig]);
  const pool = roster ?? indexedSkins;
  const matches = useMemo(
    () => (term ? pool.filter((entry) => entry.terms.includes(term)) : pool),
    [pool, term],
  );
  const trainerProfile = useGameStore((s) => s.trainerProfile);
  const language = useGameStore((s) => s.language);
  const setShinyEnabled = useGameStore((s) => s.setShinyEnabled);
  const telemetry = useMemo(() => (open ? loadBalanceTelemetry() : null), [open]);
  const unlockedOffline = useMemo(
    () => getUnlockedOfflineSkins(trainerProfile),
    [trainerProfile],
  );

  if (!open) return null;

  return (
    <ModalDialog
      panorama="viridian_ruins"
      open={open}
      onClose={onClose}
      title={roster ? (language === 'en' ? 'Pokédex · This match' : 'Pokédex · Esta partida') : 'Pokédex, Bestiario y Tabla de Tipos'}
      subtitle={
        roster
          ? language === 'en'
            ? `The ${roster.length} Poké-Worms on the field, their type, role and passive`
            : `Los ${roster.length} Poké-Worms en el campo, con su tipo, rol y pasiva`
          : `Los ${POKEMON_SKINS.length} Poké-Worms con estadísticas personales, matriz elemental 10×10 y telemetría de armas`
      }
      maxWidthClass="max-w-5xl"
    >
      {/* Tabs */}
      <div className="arcade-tabs flex items-center flex-wrap gap-2 mb-4">
        <button
          type="button"
          aria-pressed={tab === 'pokedex'}
          onClick={() => selectTab('pokedex')}
          className={`px-4 py-2 rounded-xl font-extrabold text-sm transition-all cursor-pointer comic-border-sm ${
            tab === 'pokedex'
              ? 'bg-amber-400 text-slate-950'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          {roster ? (language === 'en' ? 'In match' : 'En partida') : 'Bestiario'} ({pool.length})
        </button>
        <button
          type="button"
          aria-pressed={tab === 'matrix'}
          onClick={() => selectTab('matrix')}
          className={`px-4 py-2 rounded-xl font-extrabold text-sm transition-all cursor-pointer comic-border-sm ${
            tab === 'matrix'
              ? 'bg-amber-400 text-slate-950'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Matriz de Tipos 10×10
        </button>
        <button
          type="button"
          aria-pressed={tab === 'telemetry'}
          onClick={() => selectTab('telemetry')}
          className={`px-4 py-2 rounded-xl font-extrabold text-sm transition-all cursor-pointer comic-border-sm ${
            tab === 'telemetry'
              ? 'bg-amber-400 text-slate-950'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Equilibrio ({telemetry?.totalMatches ?? 0} partidas)
        </button>
        {tab === 'pokedex' && (
          <label className="ml-auto flex flex-1 items-center gap-2 min-w-[10rem] rounded-xl px-2.5 bg-slate-950/70 border border-sky-300/40 focus-within:border-sky-200">
            <Search size={16} className="text-sky-300" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={language === 'en' ? 'Name, type, role' : 'Nombre, tipo, rol'}
              aria-label={language === 'en' ? 'Search Pokédex' : 'Buscar en la Pokédex'}
              className="min-w-0 flex-1 py-2 text-sm font-bold text-white placeholder:text-slate-400"
            />
            <span role="status" className="text-xs font-black text-sky-200 tabular-nums">{matches.length}</span>
          </label>
        )}
      </div>

      {visitedTabs.pokedex && (
        <div
          aria-hidden={tab !== 'pokedex'}
          className={tab === 'pokedex' ? 'dex-list grid grid-cols-1 gap-3.5' : 'tab-panel-hidden'}
        >
          {matches.length === 0 && (
            <p className="col-span-full py-4 text-center text-sm font-bold">
              {language === 'en' ? 'No matches. Try another name, type or role.' : 'Sin resultados. Prueba otro nombre, tipo o rol.'}
            </p>
          )}
          {(showAllCards ? matches : matches.slice(0, FIRST_FRAME_CARDS)).map(({ skin, teams }) => {
            const tMeta = TYPE_META[skin.type];
            const rMeta = ROLE_META[skin.role];
            const st = telemetry?.skins[skin.id];
            const winRate = st && st.matches > 0 ? Math.round((st.wins / st.matches) * 100) : null;
            const isUnlocked = unlockedOffline.has(skin.id);
            const lore = getSkinLore(skin.id);
            const dex = POKEDEX_ENTRIES[skin.id];
            const mine = trainerProfile.creatureMastery?.[skin.id];
            const mastery = getMasteryTier(mine);
            const shinyUnlocked = isShinyUnlocked(trainerProfile, skin.id);
            const shinyOn = isShinyActive(trainerProfile, skin.id);
            const nextTier = mastery.tier === 'none' ? 'bronze' : mastery.tier === 'bronze' ? 'silver' : mastery.tier === 'silver' ? 'gold' : null;
            const tierFloor = mastery.tier === 'gold' ? 450 : mastery.tier === 'silver' ? 180 : mastery.tier === 'bronze' ? 50 : 0;
            const masteryPct = nextTier
              ? Math.round(((mastery.score - tierFloor) / Math.max(1, mastery.nextScore - tierFloor)) * 100)
              : 100;
            const myWinRate = mine && mine.matches > 0 ? Math.round(((mine.wins ?? 0) / mine.matches) * 100) : null;
            const masteryCls =
              mastery.tier === 'gold'
                ? 'bg-amber-400/20 text-amber-300 border-amber-400/60'
                : mastery.tier === 'silver'
                  ? 'bg-slate-300/20 text-slate-200 border-slate-300/50'
                  : mastery.tier === 'bronze'
                    ? 'bg-orange-500/20 text-orange-300 border-orange-400/50'
                    : 'bg-slate-900 text-slate-400 border-slate-700';
            return (
              <div
                key={skin.id}
                className={`dex-entry flex gap-3.5 p-3.5 rounded-2xl bg-slate-800/80 border-2 transition-colors ${
                  isUnlocked
                    ? 'border-slate-700 hover:border-amber-400/60'
                    : 'border-slate-800/90 opacity-75'
                }`}
              >
                <button
                  type="button"
                  data-own-sound
                  onClick={() => soundEngine.playCry(skin.id, undefined, 0.65)}
                  title={language === 'en' ? `Play ${skin.name}'s cry` : `Escuchar grito de ${skin.name}`}
                  aria-label={`Escuchar grito de ${skin.name}`}
                  style={{ '--type-color': tMeta.color } as React.CSSProperties}
                  className="dex-portrait shrink-0 flex flex-col items-center justify-center rounded-xl bg-slate-900/80 hover:bg-slate-800 p-1.5 border border-slate-700 hover:border-amber-400 cursor-pointer transition-colors group"
                >
                  <WormPreviewCanvas skinId={skin.id} size={72} shiny={shinyOn} />
                  <span className="absolute bottom-1 right-1 p-1 rounded-md bg-slate-950/85 text-sky-300 group-hover:text-amber-300">
                    <Volume2 className="w-3 h-3" aria-hidden="true" />
                  </span>
                  {!isUnlocked && (
                    <span
                      className="absolute top-1 right-1 px-1 py-0.5 rounded-md bg-slate-950/90 text-amber-300 inline-flex items-center gap-0.5 text-[0.625rem] font-black"
                      title={`${getSkinUnlockHint(skin.id)} (en Online siempre disponible)`}
                    >
                      <Lock className="w-3 h-3" aria-hidden="true" /> {getSkinUnlockLabel(skin.id)}
                    </span>
                  )}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className="font-black text-lg text-white">
                        {skin.name}
                      </span>
                      <span className="text-xs text-slate-400">
                        ({skin.inspiration})
                      </span>
                      {teams.map((t) => (
                        <span
                          key={t.name}
                          className="px-1.5 py-px rounded-md text-[0.625rem] font-black bg-slate-950/80 border"
                          style={{ borderColor: t.color, color: t.color }}
                        >
                          {t.name}
                        </span>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-black uppercase border border-black/40"
                        style={{
                          backgroundColor: tMeta.color,
                          color: tMeta.textColor,
                        }}
                      >
                        <TypeSpriteIcon type={skin.type} size={13} className="w-3.5 h-3.5" />
                        {tMeta.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-xs font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        {skin.baseHp} HP
                      </span>
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[0.6875rem] font-black bg-slate-900 border border-slate-700"
                        style={{ color: rMeta.color }}
                        title={`Rol: ${rMeta.label} · Peso ${skin.weight} · Estamina ${skin.maxStamina}`}
                      >
                        <RoleSpriteIcon role={skin.role} size={13} className="w-3.5 h-3.5" />
                        {rMeta.label}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1.5 text-xs bg-slate-900/75 rounded-lg px-2.5 py-1.5 border border-slate-700/80">
                    <span className="font-extrabold text-sky-300">
                      Pasiva — {skin.passiveName}:{' '}
                    </span>
                    <span className="text-slate-200">{skin.passiveDescription}</span>
                  </div>
                  {(() => {
                    const sig = getSignatureForSkin(skin.id);
                    return (
                      <div className="mt-1 text-xs rounded-lg px-2.5 py-1.5 border" style={{ borderColor: `${sig.color}88`, background: `${sig.color}1f` }}>
                        <span className="font-extrabold" style={{ color: sig.color }}>
                          {sig.emoji} Firma — {sig.name}
                        </span>
                        <span className="text-slate-400"> ({sig.verb}, 1 uso): </span>
                        <span className="text-slate-200">{sig.description}</span>
                      </div>
                    );
                  })()}
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-slate-300">
                    <span className="italic text-amber-200/90">“{skin.tagline}”</span>
                    <span className={`px-1.5 py-0.5 rounded border text-[0.625rem] font-black shrink-0 ${masteryCls}`}>
                      ★ {language === 'en' ? mastery.labelEn : mastery.labelEs}
                    </span>
                  </div>
                  {isUnlocked ? (
                    <div className="mt-1.5 text-[0.6875rem] bg-slate-950/70 rounded-lg px-2.5 py-1.5 border border-slate-700/60 space-y-1 text-slate-300">
                      <p className="leading-snug">
                        <span className="font-black text-amber-300">📖 {language === 'en' ? 'Entry' : 'Entrada'}:</span>{' '}
                        {dex.entry[language]}
                      </p>
                      <p className="leading-snug">
                        <span className="font-black text-emerald-300">❤️</span> {dex.likes[language]}
                        <span className="text-slate-600"> · </span>
                        <span className="font-black text-rose-300">💢</span> {dex.hates[language]}
                      </p>
                      <p className="text-slate-400">
                        <span className="font-black text-sky-300">{tr('pokedex.loreHabitat', language)}:</span>{' '}
                        {lore.habitat[language]} · <span className="italic">{lore.motto[language]}</span>
                      </p>
                    </div>
                  ) : (
                    <div className="mt-1.5 text-[0.6875rem] bg-slate-950/70 rounded-lg px-2.5 py-1.5 border border-dashed border-slate-700 text-slate-500">
                      📖 {language === 'en' ? 'Entry locked.' : 'Entrada bloqueada.'} {getSkinUnlockHint(skin.id)}.
                    </div>
                  )}

                  {/* Your own record with this Poké-Worm + mastery progress */}
                  <div className="mt-1.5 rounded-lg px-2.5 py-1.5 bg-slate-900/80 border border-slate-700/70 space-y-1">
                    {mine && mine.matches > 0 ? (
                      <div className="grid grid-cols-[repeat(auto-fit,minmax(4rem,1fr))] gap-1 text-center">
                        {[
                          { k: language === 'en' ? 'Matches' : 'Partidas', v: mine.matches },
                          { k: language === 'en' ? 'Wins' : 'Victorias', v: myWinRate !== null ? `${mine.wins ?? 0} (${myWinRate}%)` : '—' },
                          { k: 'KOs', v: mine.kos },
                          { k: language === 'en' ? 'Damage' : 'Daño', v: mine.damage.toLocaleString('es-ES') },
                          { k: language === 'en' ? 'Best shot' : 'Mejor tiro', v: mine.bestShot ?? '—' },
                        ].map((cell) => (
                          <div key={cell.k} className="min-w-0">
                            <div className="text-[0.75rem] font-black text-white tabular-nums wrap-anywhere">{cell.v}</div>
                            <div className="text-[0.5625rem] font-bold uppercase text-slate-400">{cell.k}</div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[0.6875rem] text-slate-500">
                        {language === 'en'
                          ? 'You have not battled with it yet. Your stats will show here.'
                          : 'Aún no has combatido con él. Aquí verás tus estadísticas.'}
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-orange-400 via-slate-200 to-amber-300" style={{ width: `${Math.max(0, Math.min(100, masteryPct))}%` }} />
                      </div>
                      <span className="text-[0.625rem] font-black text-slate-400">
                        {nextTier
                          ? `${language === 'en' ? 'Next' : 'Siguiente'}: ${masteryRewardText(nextTier, trainerProfile, language)}`
                          : language === 'en' ? 'Mastery complete' : 'Maestría completa'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {shinyUnlocked ? (
                        <button
                          type="button"
                          onClick={() => setShinyEnabled(skin.id, !shinyOn)}
                          aria-pressed={shinyOn}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[0.625rem] font-black border cursor-pointer ${
                            shinyOn
                              ? 'bg-fuchsia-500/25 border-fuchsia-400/70 text-fuchsia-200'
                              : 'bg-slate-800 border-slate-600 text-slate-300 hover:border-fuchsia-400/60'
                          }`}
                        >
                          <Sparkles className="w-3 h-3" aria-hidden="true" />
                          {language === 'en' ? 'Shiny' : 'Variocolor'}: {shinyOn ? 'ON' : 'OFF'}
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[0.625rem] font-bold text-slate-500">
                          <Sparkles className="w-3 h-3" aria-hidden="true" />
                          {language === 'en' ? 'Shiny at' : 'Variocolor con maestría'}{' '}
                          {shinyRequiredTier(trainerProfile) === 'silver' ? (language === 'en' ? 'Silver' : 'Plata') : language === 'en' ? 'Gold' : 'Oro'}
                        </span>
                      )}
                      {st && st.matches > 0 && (
                        <span className="text-[0.5625rem] text-slate-500 tabular-nums truncate" title={language === 'en' ? 'All matches on this device, CPU included' : 'Todas las partidas de este dispositivo, CPU incluida'}>
                          Global: {st.matches}P · {winRate}% WR
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {visitedTabs.telemetry && (
        <div aria-hidden={tab !== 'telemetry'} className={tab === 'telemetry' ? '' : 'tab-panel-hidden'}>
          <BalanceStatsPanel telemetry={telemetry} />
        </div>
      )}
      {visitedTabs.matrix && (
        <div aria-hidden={tab !== 'matrix'} className={tab === 'matrix' ? '' : 'tab-panel-hidden'}>
          <div className="flex flex-wrap items-center gap-3 mb-3 text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/25 border border-emerald-400 text-emerald-200 font-bold">
              ×1.75 Súper eficaz (+35% knockback)
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400 text-amber-200 font-bold">
              ×0.6 Poco eficaz (-20% knockback)
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/25 border border-rose-400 text-rose-200 font-bold">
              ×0.35 Inmune reducido (destrucción intacta)
            </span>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Matriz de efectividad elemental 10 por 10"
            className="overflow-auto max-h-[60vh] rounded-xl border-2 border-slate-700 custom-scroll"
          >
            <table className="w-full border-separate border-spacing-0 text-xs text-center">
              <caption className="sr-only">
                Filas indican tipo de ataque y columnas tipo del defensor
              </caption>
              <thead className="sticky top-0 z-20 bg-slate-900">
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 z-30 bg-slate-900 p-2 border-b border-r border-slate-700 text-slate-300 font-extrabold whitespace-nowrap"
                  >
                    ATK \ DEF
                  </th>
                  {ALL_TYPES.map((def) => {
                    const meta = TYPE_META[def];
                    return (
                      <th
                        key={def}
                        scope="col"
                        className="p-2 border-b border-slate-700 font-black whitespace-nowrap"
                      >
                        <span
                          className="inline-block px-2 py-0.5 rounded-md border border-black/40"
                          style={{ backgroundColor: meta.color, color: meta.textColor }}
                        >
                          {meta.shortLabel}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {ALL_TYPES.map((atk) => {
                  const atkMeta = TYPE_META[atk];
                  return (
                    <tr
                      key={atk}
                      className="bg-slate-900/40 hover:bg-slate-800/80"
                    >
                      <th
                        scope="row"
                        className="sticky left-0 z-10 bg-slate-900 p-2 border-r border-b border-slate-700 font-black text-left whitespace-nowrap"
                      >
                        <span
                          className="inline-block px-2 py-0.5 rounded-md border border-black/40"
                          style={{
                            backgroundColor: atkMeta.color,
                            color: atkMeta.textColor,
                          }}
                        >
                          {atkMeta.label}
                        </span>
                      </th>
                      {ALL_TYPES.map((def) => {
                        const val = TYPE_CHART[atk][def];
                        let cls = 'text-slate-500';
                        let txt = '1×';
                        if (val >= SUPER_EFFECTIVE) {
                          cls = 'bg-emerald-500/30 text-emerald-200 font-black';
                          txt = '1.75×';
                        } else if (val <= REDUCED_IMMUNITY) {
                          cls = 'bg-rose-600/35 text-rose-200 font-black';
                          txt = '0.35×';
                        } else if (val < 1) {
                          cls = 'bg-amber-500/25 text-amber-200 font-bold';
                          txt = '0.6×';
                        }
                        return (
                          <td
                            key={def}
                            className={`p-2 border-b border-slate-800 whitespace-nowrap ${cls}`}
                          >
                            {txt}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </ModalDialog>
  );
});
