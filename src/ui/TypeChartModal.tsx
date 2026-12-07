import { memo, useState } from 'react';
import { POKEMON_SKINS, ROLE_META } from '../data/pokemonSkins';
import {
  ALL_TYPES,
  ElementType,
  REDUCED_IMMUNITY,
  SUPER_EFFECTIVE,
  TYPE_CHART,
  TYPE_META,
} from '../data/typeChart';
import { ModalDialog } from './ModalDialog';
import { WormPreviewCanvas } from './WormPreviewCanvas';

interface TypeChartModalProps {
  open: boolean;
  onClose: () => void;
}

export const TypeChartModal = memo(function TypeChartModal({ open, onClose }: TypeChartModalProps) {
  const [tab, setTab] = useState<'pokedex' | 'matrix'>('pokedex');
  const [highlightAtk, setHighlightAtk] = useState<ElementType | null>(null);

  if (!open) return null;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Pokédex & Tabla de Tipos"
      subtitle="Los 10 Poké-Worms, sus pasivas de combate y la matriz elemental 10×10"
      maxWidthClass="max-w-5xl"
    >
      {/* Tabs */}
      <div className="flex gap-2 mb-5">
        <button
          type="button"
          onClick={() => setTab('pokedex')}
          className={`px-4 py-2 rounded-xl font-extrabold text-sm transition-all cursor-pointer comic-border-sm ${
            tab === 'pokedex'
              ? 'bg-amber-400 text-slate-950'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Los 10 Poké-Worms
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
      </div>

      {tab === 'pokedex' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {POKEMON_SKINS.map((skin) => {
            const tMeta = TYPE_META[skin.type];
            const rMeta = ROLE_META[skin.role];
            return (
              <div
                key={skin.id}
                className="flex gap-3.5 p-3.5 rounded-2xl bg-slate-800/80 border-2 border-slate-700 hover:border-amber-400/60 transition-colors"
              >
                <div className="shrink-0 flex flex-col items-center justify-center rounded-xl bg-slate-900/80 p-1.5 border border-slate-700">
                  <WormPreviewCanvas skinId={skin.id} size={72} />
                </div>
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
                        className="px-2 py-0.5 rounded-md text-xs font-black uppercase border border-black/40"
                        style={{
                          backgroundColor: tMeta.color,
                          color: tMeta.textColor,
                        }}
                      >
                        {tMeta.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-xs font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        {skin.baseHp} HP
                      </span>
                      <span
                        className="px-1.5 py-0.5 rounded-md text-[0.6875rem] font-black bg-slate-900 border border-slate-700"
                        style={{ color: rMeta.color }}
                        title={`Rol: ${rMeta.label} · Peso ${skin.weight} · Estamina ${skin.maxStamina}`}
                      >
                        {rMeta.emoji} {rMeta.label} · ⚖{skin.weight}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1.5 text-xs bg-slate-900/75 rounded-lg px-2.5 py-1.5 border border-slate-700/80">
                    <span className="font-extrabold text-sky-300">
                      Pasiva — {skin.passiveName}:{' '}
                    </span>
                    <span className="text-slate-200">{skin.passiveDescription}</span>
                  </div>
                  <p className="mt-1.5 text-xs italic text-amber-200/80">
                    “{skin.tagline}”
                  </p>
                </div>
              </div>
            );
          })}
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
