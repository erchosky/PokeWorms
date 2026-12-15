import { getSignatureForSkin } from '../../data/signatureMoves';
import { memo } from 'react';
import { Lock } from 'lucide-react';
import { POKEMON_SKINS, PokemonRole, PokemonSkinId } from '../../data/pokemonSkins';
import { getSkinUnlockHint, getSkinUnlockLabel } from '../../data/progression';
import { TYPE_META } from '../../data/typeChart';
import { RoleSpriteIcon, TypeSpriteIcon } from '../AssetIcons';
import { WormPreviewCanvas } from '../WormPreviewCanvas';

interface DraftRosterProps {
  roleFilter: PokemonRole | 'all';
  activeSkinId: PokemonSkinId | undefined;
  unlockedOffline: ReadonlySet<string>;
  onAssign: (skinId: PokemonSkinId) => void;
}

/** The pickable Poké-Worm grid of the draft: memoized, so map or rule changes never redraw it. */
export const DraftRoster = memo(function DraftRoster({
  roleFilter,
  activeSkinId,
  unlockedOffline,
  onAssign,
}: DraftRosterProps) {
  return (
      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2 max-h-[21.25rem] overflow-y-auto custom-scroll pr-1">
        {POKEMON_SKINS.filter(
          (s) => roleFilter === 'all' || s.role === roleFilter,
        ).map((skin) => {
          const tMeta = TYPE_META[skin.type];
          const isCurrent = activeSkinId === skin.id;
          const isUnlocked = unlockedOffline.has(skin.id);
          return (
            <button
              key={skin.id}
              type="button"
              data-own-sound
              disabled={!isUnlocked}
              onClick={() => onAssign(skin.id)}
              title={
                isUnlocked
                  ? `${skin.passiveName}: ${skin.passiveDescription} · Firma: ${getSignatureForSkin(skin.id).name} (${getSignatureForSkin(skin.id).verb}) · Peso ${skin.weight} · Estamina ${skin.maxStamina}`
                  : `Bloqueado. ${getSkinUnlockHint(skin.id)}`
              }
              style={{ backgroundImage: `radial-gradient(ellipse at 50% 34%, ${tMeta.color}52, transparent 68%)` }}
              className={`draft-skin relative p-2 rounded-xl border-2 flex flex-col items-center text-center transition-all ${
                !isUnlocked
                  ? 'bg-slate-900/70 border-slate-800 opacity-50 cursor-not-allowed'
                  : isCurrent
                    ? 'bg-amber-400/20 border-amber-400 scale-[1.02] cursor-pointer'
                    : 'bg-slate-800/80 border-slate-700 hover:border-sky-400 cursor-pointer'
              }`}
            >
              <div className="w-full flex items-center justify-between text-[0.5625rem] font-black">
                <RoleSpriteIcon role={skin.role} size={14} className="w-3.5 h-3.5" />
                <span className="text-amber-300 inline-flex items-center gap-0.5">
                  {!isUnlocked && <Lock className="w-2.5 h-2.5 text-slate-400" aria-hidden="true" />}
                  {isUnlocked ? `${skin.cost}pt` : getSkinUnlockLabel(skin.id)}
                </span>
              </div>
              <WormPreviewCanvas skinId={skin.id} size={57} animate={isCurrent} />
              <span className="font-black text-xs text-white mt-0.5 truncate w-full">
                {skin.name}
              </span>
              <div className="flex items-center gap-1 mt-0.5">
                <span
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[0.5625rem] font-black uppercase"
                  style={{
                    backgroundColor: tMeta.color,
                    color: tMeta.textColor,
                  }}
                >
                  <TypeSpriteIcon type={skin.type} size={10} className="w-2.5 h-2.5" />
                  {tMeta.shortLabel}
                </span>
                <span className="text-[0.625rem] font-bold text-emerald-300">
                  {skin.baseHp}
                </span>
              </div>
              <span
                className="text-[0.625rem] text-sky-300 font-semibold mt-0.5 line-clamp-1"
                title={skin.passiveDescription}
              >
                {skin.passiveName}
              </span>
            </button>
          );
        })}
      </div>
  );
});
