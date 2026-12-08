import { memo, useMemo, useState } from 'react';
import { Lock, Volume2 } from 'lucide-react';
import { soundEngine } from '../audio/SoundEngine';
import { getSkinLore, POKEMON_SKINS, ROLE_META } from '../data/pokemonSkins';
import { getMasteryTier, getSkinUnlockLevel, getUnlockedOfflineSkins } from '../data/progression';
import { tr } from '../i18n';
import {
  ALL_TYPES,
  ElementType,
  REDUCED_IMMUNITY,
  SUPER_EFFECTIVE,
  TYPE_CHART,
  TYPE_META,
} from '../data/typeChart';
import { WEAPONS } from '../data/weapons';
import { loadBalanceTelemetry } from '../engine/MatchStats';
import { useGameStore } from '../store/useGameStore';
import { RoleSpriteIcon, TypeSpriteIcon, WeaponSpriteIcon } from './AssetIcons';
import { ModalDialog } from './ModalDialog';
import { WormPreviewCanvas } from './WormPreviewCanvas';

interface TypeChartModalProps {
  open: boolean;
  onClose: () => void;
}

export const TypeChartModal = memo(function TypeChartModal({ open, onClose }: TypeChartModalProps) {
  const [tab, setTab] = useState<'pokedex' | 'matrix' | 'telemetry'>('pokedex');
  const [highlightAtk, setHighlightAtk] = useState<ElementType | null>(null);
  const trainerProfile = useGameStore((s) => s.trainerProfile);
  const language = useGameStore((s) => s.language);
  const telemetry = useMemo(() => (open ? loadBalanceTelemetry() : null), [open]);
  const unlockedOffline = useMemo(
    () => getUnlockedOfflineSkins(trainerProfile),
    [trainerProfile],
  );

  if (!open) return null;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Pokédex, Bestiario y Tabla de Tipos"
      subtitle={`Los ${POKEMON_SKINS.length} Poké-Worms con estadísticas personales, matriz elemental 10×10 y telemetría de armas`}
      maxWidthClass="max-w-5xl"
    >
      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-5">
        <button
          type="button"
          onClick={() => setTab('pokedex')}
          className={`px-4 py-2 rounded-xl font-extrabold text-sm transition-all cursor-pointer comic-border-sm ${
            tab === 'pokedex'
              ? 'bg-amber-400 text-slate-950'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Bestiario ({POKEMON_SKINS.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('matrix')}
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
          onClick={() => setTab('telemetry')}
          className={`px-4 py-2 rounded-xl font-extrabold text-sm transition-all cursor-pointer comic-border-sm ${
            tab === 'telemetry'
              ? 'bg-amber-400 text-slate-950'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Telemetría de Armas ({telemetry?.totalMatches ?? 0} partidas)
        </button>
      </div>

      {tab === 'pokedex' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {POKEMON_SKINS.map((skin) => {
            const tMeta = TYPE_META[skin.type];
            const rMeta = ROLE_META[skin.role];
            const st = telemetry?.skins[skin.id];
            const winRate = st && st.matches > 0 ? Math.round((st.wins / st.matches) * 100) : null;
            const isUnlocked = unlockedOffline.has(skin.id);
            const lore = getSkinLore(skin.id);
            const mastery = getMasteryTier(trainerProfile.creatureMastery?.[skin.id]);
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
                className={`flex gap-3.5 p-3.5 rounded-2xl bg-slate-800/80 border-2 transition-colors ${
                  isUnlocked
                    ? 'border-slate-700 hover:border-amber-400/60'
                    : 'border-slate-800/90 opacity-75'
                }`}
              >
                <button
                  type="button"
                  onClick={() => soundEngine.playCry(skin.id, undefined, 0.65)}
                  title={language === 'en' ? `Play ${skin.name}'s cry` : `Escuchar grito de ${skin.name}`}
                  aria-label={`Escuchar grito de ${skin.name}`}
                  className="relative shrink-0 flex flex-col items-center justify-center rounded-xl bg-slate-900/80 hover:bg-slate-800 p-1.5 border border-slate-700 hover:border-amber-400 cursor-pointer transition-colors group"
                >
                  <WormPreviewCanvas skinId={skin.id} size={72} />
                  <span className="absolute bottom-1 right-1 p-1 rounded-md bg-slate-950/85 text-sky-300 group-hover:text-amber-300">
                    <Volume2 className="w-3 h-3" aria-hidden="true" />
                  </span>
                  {!isUnlocked && (
                    <span
                      className="absolute top-1 right-1 px-1 py-0.5 rounded-md bg-slate-950/90 text-amber-300 inline-flex items-center gap-0.5 text-[0.625rem] font-black"
                      title={`Se desbloquea al llegar a Nivel ${getSkinUnlockLevel(skin.id)} de Entrenador (en Online siempre disponible)`}
                    >
                      <Lock className="w-3 h-3" aria-hidden="true" /> Nv {getSkinUnlockLevel(skin.id)}
                    </span>
                  )}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-lg text-white">
                        {skin.name}
                      </span>
                      <span className="text-xs text-slate-400">
                        ({skin.inspiration})
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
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
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-slate-300">
                    <span className="italic text-amber-200/80 truncate">“{skin.tagline}”</span>
                    <span className={`px-1.5 py-0.5 rounded border text-[0.625rem] font-black shrink-0 ${masteryCls}`}>
                      ★ {language === 'en' ? mastery.labelEn : mastery.labelEs}
                    </span>
                  </div>
                  {isUnlocked ? (
                    <div className="mt-1.5 text-[0.6875rem] bg-slate-950/70 rounded-lg px-2.5 py-1.5 border border-slate-700/60 space-y-0.5 text-slate-300">
                      <div>
                        <span className="font-black text-emerald-300">{tr('pokedex.loreHabitat', language)}:</span>{' '}
                        {lore.habitat[language]}
                        {' · '}
                        <span className="font-black text-amber-300">{tr('pokedex.loreTrait', language)}:</span>{' '}
                        {lore.character[language]}
                      </div>
                      <div className="italic text-slate-400">
                        {lore.motto[language]}
                      </div>
                    </div>
                  ) : null}
                  <div className="mt-1 flex items-center justify-end text-[0.65rem]">
                    {st && st.matches > 0 ? (
                      <span className="font-black text-sky-300 shrink-0 tabular-nums">
                        {st.matches}P · {winRate}% WR · {st.kos} KO · Mejor tiro {st.bestShot}
                      </span>
                    ) : (
                      <span className="text-slate-500 shrink-0">Sin combates aún</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : tab === 'telemetry' ? (
        <div className="space-y-3">
          <p className="text-xs text-slate-300">
            Datos locales de balance acumulados en tus partidas ({telemetry?.totalMatches ?? 0} partidas registradas).
          </p>
          <div className="overflow-auto max-h-[58vh] rounded-2xl border border-slate-700">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-800 text-slate-200 font-black uppercase">
                <tr>
                  <th scope="col" className="px-3 py-2.5">Arma</th>
                  <th scope="col" className="px-3 py-2.5 text-center">Munición</th>
                  <th scope="col" className="px-3 py-2.5 text-center">Usos</th>
                  <th scope="col" className="px-3 py-2.5 text-center">Daño Total</th>
                  <th scope="col" className="px-3 py-2.5 text-center">Daño / Uso</th>
                  <th scope="col" className="px-3 py-2.5 text-center">KOs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 bg-slate-900/70">
                {WEAPONS.map((w) => {
                  const rec = telemetry?.weapons[w.id];
                  const uses = rec?.uses ?? 0;
                  const dmg = rec?.totalDamage ?? 0;
                  const avg = uses > 0 ? Math.round(dmg / uses) : 0;
                  return (
                    <tr key={w.id} className="hover:bg-slate-800/50">
                      <td className="px-3 py-2 font-black text-white flex items-center gap-2">
                        <WeaponSpriteIcon weaponId={w.id} fallbackGlyph={w.iconGlyph} size={22} className="w-5 h-5" />
                        <span>{w.name}</span>
                      </td>
                      <td className="px-3 py-2 text-center font-bold text-amber-300">
                        {w.initialAmmo === Infinity ? '∞' : w.initialAmmo}
                      </td>
                      <td className="px-3 py-2 text-center tabular-nums text-slate-200">{uses}</td>
                      <td className="px-3 py-2 text-center tabular-nums text-emerald-300 font-bold">{dmg}</td>
                      <td className="px-3 py-2 text-center tabular-nums text-sky-300 font-bold">{avg}</td>
                      <td className="px-3 py-2 text-center tabular-nums text-rose-300 font-bold">{rec?.kos ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div>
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
                  const isRowHi = highlightAtk === atk;
                  return (
                    <tr
                      key={atk}
                      onMouseEnter={() => setHighlightAtk(atk)}
                      onMouseLeave={() => setHighlightAtk(null)}
                      className={isRowHi ? 'bg-slate-800/80' : 'bg-slate-900/40'}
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
