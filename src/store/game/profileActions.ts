import { HeldItemId } from '../../data/heldItems';
import { claimMissionReward } from '../../data/missions';
import {
  DEFAULT_COSMETICS,
  evaluateProfileAchievements,
  loadTrainerProfile,
  SavedTeamPreset,
  saveTrainerProfile,
  TrainerProfile,
  unlockLiveAchievement,
} from '../../data/progression';
import { soundEngine } from '../../audio/SoundEngine';
import { getSkinById, PokemonSkinId } from '../../data/pokemonSkins';
import { GameStoreState, StoreSet, StoreGet } from './gameStoreTypes';

/** Trainer profile: missions, cosmetics, team presets, live toasts and achievements. */
export function createProfileActions(
  set: StoreSet,
  get: StoreGet,
): Pick<GameStoreState, 'refreshTrainerProfile' | 'claimMission' | 'setUnlockAllOfflineOverride' | 'setCosmetics' | 'setShinyEnabled' | 'saveTeamPreset' | 'loadTeamPreset' | 'deleteTeamPreset' | 'pushLiveToast' | 'dismissLiveToast' | 'triggerLiveAchievement'> {
  return {
    refreshTrainerProfile: () => set({ trainerProfile: loadTrainerProfile() }),

    claimMission: (missionId) => {
      const res = claimMissionReward(missionId);
      if (res.claimed && res.profile) {
        const counted = { ...res.profile, missionsClaimed: (res.profile.missionsClaimed ?? 0) + 1 };
        saveTrainerProfile(counted);
        const evald = evaluateProfileAchievements(counted);
        set({ trainerProfile: evald.profile });
        for (const def of evald.newlyUnlocked) {
          get().pushLiveToast(`🏆 ${def.title}`, `${def.description} (+${def.xpReward} XP)`, '#FACC15');
        }
        announceSkins(get, evald.newlyUnlockedSkins);
      }
      return { claimed: res.claimed, xpAwarded: res.xpAwarded, leveledUp: res.leveledUp };
    },

    setUnlockAllOfflineOverride: (enabled) => {
      const next = { ...get().trainerProfile, unlockAllOfflineOverride: enabled };
      saveTrainerProfile(next);
      set({ trainerProfile: next });
    },

    setCosmetics: (patch) => {
      const cur = get().trainerProfile;
      const next: TrainerProfile = {
        ...cur,
        cosmetics: { ...DEFAULT_COSMETICS, ...(cur.cosmetics ?? {}), ...patch },
      };
      saveTrainerProfile(next);
      set({ trainerProfile: next });
    },

    setShinyEnabled: (skinId, enabled) => {
      const cur = get().trainerProfile;
      const off = new Set(cur.shinyDisabled ?? []);
      if (enabled) off.delete(skinId);
      else off.add(skinId);
      const next: TrainerProfile = { ...cur, shinyDisabled: [...off] };
      saveTrainerProfile(next);
      set({ trainerProfile: next });
    },

    saveTeamPreset: (name, teamIdx) => {
      const team = get().setupConfig.teams[teamIdx];
      if (!team) return;
      const trimmed = name.trim() || team.name;
      const cur = get().trainerProfile;
      const presets: SavedTeamPreset[] = [
        ...(cur.savedTeamPresets ?? []).filter((p) => p.name !== trimmed),
        {
          id: `preset_${Date.now()}`,
          name: trimmed,
          members: team.members.map((m) => ({
            name: m.name,
            skinId: m.skinId,
            heldItem: m.heldItem,
          })),
        },
      ].slice(-8);
      const next: TrainerProfile = { ...cur, savedTeamPresets: presets };
      saveTrainerProfile(next);
      set({ trainerProfile: next });
    },

    loadTeamPreset: (presetId, teamIdx) => {
      const preset = (get().trainerProfile.savedTeamPresets ?? []).find((p) => p.id === presetId);
      if (!preset) return;
      set((s) => {
        const teams = s.setupConfig.teams.map((t, idx) => {
          if (idx !== teamIdx) return t;
          const count = t.members.length;
          const members = Array.from({ length: count }, (_, i) => {
            const pm = preset.members[i % preset.members.length];
            return {
              name: pm.name,
              skinId: pm.skinId,
              heldItem: (pm.heldItem as HeldItemId) ?? 'none',
            };
          });
          return { ...t, name: preset.name, members };
        });
        return { setupConfig: { ...s.setupConfig, teams } };
      });
    },

    deleteTeamPreset: (presetId) => {
      const cur = get().trainerProfile;
      const presets = (cur.savedTeamPresets ?? []).filter((p) => p.id !== presetId);
      const next: TrainerProfile = { ...cur, savedTeamPresets: presets };
      saveTrainerProfile(next);
      set({ trainerProfile: next });
    },

    pushLiveToast: (title, subtitle, color = '#FACC15') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      set({ liveToast: { id, title, subtitle, color } });
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          if (get().liveToast?.id === id) {
            set({ liveToast: null });
          }
        }, 3600);
      }
    },

    dismissLiveToast: () => set({ liveToast: null }),

    triggerLiveAchievement: (achievementId) => {
      const res = unlockLiveAchievement(achievementId);
      if (!res) return;
      set({ trainerProfile: res.profile });
      soundEngine.playAchievement();
      get().pushLiveToast(
        `🏆 ${res.unlocked.title}`,
        `${res.unlocked.description} (+${res.unlocked.xpReward} XP)`,
        '#FACC15',
      );
      announceSkins(get, res.newlyUnlockedSkins);
    },
  };
}

/** Toast for Poké-Worms gifted outside the victory screen (live achievements, missions). */
function announceSkins(get: StoreGet, skins: readonly PokemonSkinId[]): void {
  if (skins.length === 0 || typeof window === 'undefined') return;
  const names = skins.map((id) => getSkinById(id).name).join(', ');
  // Shown after the achievement toast so both are readable
  window.setTimeout(() => get().pushLiveToast('🎁 ¡Nuevo Poké-Worm!', `${names} se une a tu equipo`, '#38BDF8'), 3700);
}
