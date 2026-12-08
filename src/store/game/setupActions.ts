import { POKEMON_SKINS, teamBudget, teamCost } from '../../data/pokemonSkins';
import { getUnlockedOfflineSkins } from '../../data/progression';
import { getSchemeById } from '../../data/schemes';
import { GameStoreState, StoreSet } from './gameStoreTypes';
import { TEAM_PALETTE, buildRandomMembers, skinsIn } from './matchConfigFactory';

/** Custom match setup: teams, members, map, rules and schemes. */
export function createSetupActions(
  set: StoreSet,
): Pick<GameStoreState, 'setTeamCount' | 'setTeamSize' | 'updateTeam' | 'setTeamMember' | 'randomizeTeam' | 'setBiome' | 'setTopography' | 'setSeed' | 'setTurnTime' | 'setSuddenDeathTurn' | 'setSuddenDeathVariant' | 'setCrateFrequency' | 'applyScheme' | 'setLegendaryEventEnabled' | 'setWeatherEnabled'> {
  return {
    setTeamCount: (count) =>
      set((s) => {
        const clamped = Math.max(2, Math.min(4, count));
        const teamSize = s.setupConfig.teams[0]?.members.length ?? 3;
        const teams = [...s.setupConfig.teams];
        const defaultNames = ['Equipo Kanto', 'Equipo Rocket', 'Equipo Johto', 'Equipo Liga'];
        while (teams.length < clamped) {
          const idx = teams.length;
          teams.push({
            id: `team_${idx + 1}`,
            name: defaultNames[idx] ?? `Equipo ${idx + 1}`,
            color: TEAM_PALETTE[idx % TEAM_PALETTE.length],
            controller: 'ai_trainer',
            members: buildRandomMembers(teamSize, getUnlockedOfflineSkins(s.trainerProfile)),
          });
        }
        return {
          setupConfig: {
            ...s.setupConfig,
            teams: teams.slice(0, clamped),
          },
        };
      }),

    setTeamSize: (size) =>
      set((s) => {
        const clamped = Math.max(2, Math.min(5, size));
        // New slots get an unlocked Poké-Worm the team can still afford (cheapest if none fits)
        const available = skinsIn(getUnlockedOfflineSkins(s.trainerProfile));
        const teams = s.setupConfig.teams.map((t) => {
          const members = [...t.members];
          while (members.length < clamped) {
            const used = new Set(members.map((m) => m.skinId));
            const room = teamBudget(clamped) - teamCost(members) - (clamped - members.length - 1) * 2;
            const fresh = available.filter((sk) => !used.has(sk.id));
            const candidates = fresh.length > 0 ? fresh : available;
            const affordable = candidates.filter((sk) => sk.cost <= room);
            const skin =
              affordable.length > 0
                ? affordable[Math.floor(Math.random() * affordable.length)]
                : [...candidates].sort((a, b) => a.cost - b.cost)[0];
            members.push({ name: skin.name, skinId: skin.id });
          }
          return { ...t, members: members.slice(0, clamped) };
        });
        return { setupConfig: { ...s.setupConfig, teams } };
      }),

    updateTeam: (teamIdx, patch) =>
      set((s) => {
        const current = s.setupConfig.teams[teamIdx];
        const teams = s.setupConfig.teams.map((t, i) => {
          if (i === teamIdx) return { ...t, ...patch };
          if (patch.color && t.color === patch.color && current) {
            return { ...t, color: current.color };
          }
          return t;
        });
        return { setupConfig: { ...s.setupConfig, teams } };
      }),

    setTeamMember: (teamIdx, memberIdx, patch) =>
      set((s) => {
        const teams = s.setupConfig.teams.map((t, i) => {
          if (i !== teamIdx) return t;
          const members = t.members.map((m, j) => {
            if (j !== memberIdx) return m;
            const nextSkinId = patch.skinId ?? m.skinId;
            const nextName =
              patch.name !== undefined
                ? patch.name
                : patch.skinId && m.name === POKEMON_SKINS.find((sk) => sk.id === m.skinId)?.name
                  ? POKEMON_SKINS.find((sk) => sk.id === patch.skinId)?.name ?? m.name
                  : m.name;
            return {
              name: nextName,
              skinId: nextSkinId,
              heldItem: patch.heldItem !== undefined ? patch.heldItem : m.heldItem,
            };
          });
          return { ...t, members };
        });
        return { setupConfig: { ...s.setupConfig, teams } };
      }),

    randomizeTeam: (teamIdx) =>
      set((s) => {
        const teams = s.setupConfig.teams.map((t, i) =>
          i === teamIdx
            ? { ...t, members: buildRandomMembers(t.members.length, getUnlockedOfflineSkins(s.trainerProfile)) }
            : t,
        );
        return { setupConfig: { ...s.setupConfig, teams } };
      }),

    setBiome: (biome) =>
      set((s) => ({ setupConfig: { ...s.setupConfig, biome } })),
    setTopography: (topography) =>
      set((s) => ({ setupConfig: { ...s.setupConfig, topography } })),
    setSeed: (seed) =>
      set((s) => ({ setupConfig: { ...s.setupConfig, seed } })),
    setTurnTime: (turnTime) =>
      set((s) => ({ setupConfig: { ...s.setupConfig, turnTime } })),
    setSuddenDeathTurn: (suddenDeathTurn) =>
      set((s) => ({ setupConfig: { ...s.setupConfig, suddenDeathTurn } })),
    setSuddenDeathVariant: (suddenDeathVariant) =>
      set((s) => ({ setupConfig: { ...s.setupConfig, suddenDeathVariant } })),
    setCrateFrequency: (crateFrequency) =>
      set((s) => ({ setupConfig: { ...s.setupConfig, crateFrequency } })),
    applyScheme: (schemeId) =>
      set((s) => {
        const def = getSchemeById(schemeId);
        return {
          setupConfig: {
            ...s.setupConfig,
            scheme: schemeId,
            turnTime: def.turnTime,
            suddenDeathTurn: def.suddenDeathTurn,
            crateFrequency: def.crateFrequency,
            disableRng: def.disableRng,
            normalizeStats: def.normalizeStats,
            weatherEnabled: def.disableRng ? false : s.setupConfig.weatherEnabled,
            legendaryEventEnabled: def.disableRng ? false : s.setupConfig.legendaryEventEnabled,
          },
        };
      }),

    setLegendaryEventEnabled: (legendaryEventEnabled) =>
      set((s) => ({ setupConfig: { ...s.setupConfig, legendaryEventEnabled } })),
    setWeatherEnabled: (weatherEnabled) =>
      set((s) => ({ setupConfig: { ...s.setupConfig, weatherEnabled } })),
  };
}
