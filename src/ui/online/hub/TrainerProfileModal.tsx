import { memo, useState } from 'react';
import { Pencil } from 'lucide-react';
import { POKEMON_SKINS, PokemonSkinId } from '../../../data/pokemonSkins';
import { TYPE_META } from '../../../data/typeChart';
import { soundEngine } from '../../../audio/SoundEngine';
import { useOnlineStore } from '../../../store/useOnlineStore';
import { ModalDialog } from '../../ModalDialog';
import { WormPreviewCanvas } from '../../WormPreviewCanvas';

// ==================== SHARED TRAINER PROFILE (name + Poké-Worm) ====================

/**
 * Compact "who am I" button used by every online screen: avatar + nickname. Tapping it opens the
 * profile modal, so the 50-skin grid no longer takes half of the phone screen.
 */
export const TrainerChip = memo(function TrainerChip({
  onClick,
  disabled = false,
  showName = true,
  className = '',
}: {
  onClick: () => void;
  disabled?: boolean;
  showName?: boolean;
  className?: string;
}) {
  const playerName = useOnlineStore((s) => s.playerName);
  const playerSkinId = useOnlineStore((s) => s.playerSkinId);
  const skinName = POKEMON_SKINS.find((s) => s.id === playerSkinId)?.name ?? '';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={`Editar tu entrenador: ${playerName}, ${skinName}`}
      title="Cambiar apodo y Poké-Worm"
      className={`inline-flex items-center gap-2 min-h-11 pl-1 pr-3 py-1 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-amber-400/70 text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
    >
      <span className="w-9 h-9 rounded-lg bg-slate-800 flex items-center justify-center shrink-0">
        <WormPreviewCanvas skinId={playerSkinId} size={34} animate={false} />
      </span>
      {showName && (
        <span className="min-w-0 leading-tight">
          <span className="block text-sm font-black text-white truncate max-w-[9rem]">
            {playerName}
          </span>
          <span className="block text-[0.625rem] font-bold text-slate-300 truncate max-w-[9rem]">
            {skinName}
          </span>
        </span>
      )}
      <Pencil className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
    </button>
  );
});

export const TrainerProfileModal = memo(function TrainerProfileModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const playerName = useOnlineStore((s) => s.playerName);
  const playerSkinId = useOnlineStore((s) => s.playerSkinId);
  const updateProfile = useOnlineStore((s) => s.updateProfile);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  if (!open) return null;
  const nameInput = nameDraft ?? playerName;

  const commitName = () => {
    const trimmed = nameInput.trim();
    if (trimmed && trimmed !== playerName) {
      void updateProfile(trimmed, playerSkinId);
    }
    setNameDraft(null);
  };

  const pickSkin = (skinId: PokemonSkinId) => {
    soundEngine.playUi('pick_worm');
    soundEngine.playCry(skinId);
    void updateProfile(nameInput.trim() || playerName, skinId);
  };

  const handleClose = () => {
    commitName();
    onClose();
  };

  return (
    <ModalDialog open={open} onClose={handleClose} title="Tu entrenador" maxWidthClass="max-w-3xl">
      <div className="space-y-3">
        <label className="flex items-center gap-3">
          <span className="w-14 h-14 rounded-xl bg-slate-800 border-2 border-amber-400/70 flex items-center justify-center shrink-0">
            <WormPreviewCanvas skinId={playerSkinId} size={50} celebrating />
          </span>
          <span className="flex-1 min-w-0">
            <span className="text-[0.6875rem] font-black uppercase text-amber-300 block mb-1">
              Apodo
            </span>
            <input
              type="text"
              maxLength={18}
              value={nameInput}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') commitName();
              }}
              className="w-full min-h-11 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-sm font-black text-white"
            />
          </span>
        </label>

        <div>
          <span className="text-[0.6875rem] font-black uppercase text-slate-300 block mb-1.5">
            Poké-Worm titular
          </span>
          <div className="grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-10 gap-1.5">
            {POKEMON_SKINS.map((sk) => {
              const selected = playerSkinId === sk.id;
              return (
                <button
                  key={sk.id}
                  type="button"
                  data-own-sound
                  onClick={() => pickSkin(sk.id)}
                  title={`${sk.name} (${TYPE_META[sk.type].label}) · ${sk.passiveName}`}
                  aria-label={`Elegir ${sk.name}`}
                  aria-pressed={selected}
                  className={`skin-pick-tile p-1 rounded-xl border flex flex-col items-center cursor-pointer transition-transform ${
                    selected
                      ? 'bg-amber-400/20 border-amber-400 scale-105'
                      : 'bg-slate-800/70 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  <WormPreviewCanvas skinId={sk.id} size={38} animate={selected} />
                  <span className="text-[0.5625rem] font-black text-slate-200 truncate w-full text-center">
                    {sk.name.replace('worm', '')}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-11 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm comic-border-sm cursor-pointer"
        >
          Listo
        </button>
      </div>
    </ModalDialog>
  );
});
