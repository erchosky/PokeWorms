import { useState } from 'react';
import { getPublicAssetUrl, panoramaPath } from '../renderer/AssetLoader';
import { MapPreviewCanvas } from './MapPreviewCanvas';
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  ChevronDown,
  Dices,
  Lock,
  Map as MapIcon,
  TriangleAlert,
  Shuffle,
  Swords,
  Trash2,
  Users,
} from 'lucide-react';
import { soundEngine } from '../audio/SoundEngine';
import { BIOMES, TOPOGRAPHIES } from '../data/biomes';
import { HELD_ITEMS, HeldItemId } from '../data/heldItems';
import {
  ALL_ROLES,
  getSkinById,
  POKEMON_SKINS,
  PokemonRole,
  PokemonSkinId,
  ROLE_META,
  teamBudget,
  teamCost,
} from '../data/pokemonSkins';
import { getSkinUnlockHint, getSkinUnlockLabel, getUnlockedOfflineSkins } from '../data/progression';
import {
  CustomSchemeRecord,
  deleteCustomScheme,
  loadCustomSchemes,
  MATCH_SCHEMES,
  saveCustomScheme,
} from '../data/schemes';
import { ALL_TYPES, getTypeEffectiveness, TYPE_META } from '../data/typeChart';
import { ControllerType } from '../engine/types';
import { tr } from '../i18n';
import {
  randomSeed,
  TEAM_PALETTE,
  useGameStore,
} from '../store/useGameStore';
import { getSetupIssues } from '../store/game/matchConfigFactory';
import { HeldItemSpriteIcon, RoleSpriteIcon, TypeSpriteIcon } from './AssetIcons';
import { autoFullscreenOnTouch } from './fullscreen';
import { WormPreviewCanvas } from './WormPreviewCanvas';
import { useMenuGamepadNav } from './useMenuGamepadNav';

const CONTROLLER_OPTIONS: { value: ControllerType; label: string }[] = [
  { value: 'human', label: 'Humano' },
  { value: 'ai_lv1', label: 'CPU Nv.1 Novato' },
  { value: 'ai_lv2', label: 'CPU Nv.2 Aprendiz' },
  { value: 'ai_lv3', label: 'CPU Nv.3 Entrenador' },
  { value: 'ai_lv4', label: 'CPU Nv.4 Élite' },
  { value: 'ai_lv5', label: 'CPU Nv.5 Campeón' },
];

export function MatchSetup() {
  const setupConfig = useGameStore((s) => s.setupConfig);
  const setScreen = useGameStore((s) => s.setScreen);
  const startConfiguredMatch = useGameStore((s) => s.startConfiguredMatch);
  const setTeamCount = useGameStore((s) => s.setTeamCount);
  const setTeamSize = useGameStore((s) => s.setTeamSize);
  const updateTeam = useGameStore((s) => s.updateTeam);
  const setTeamMember = useGameStore((s) => s.setTeamMember);
  const randomizeTeam = useGameStore((s) => s.randomizeTeam);
  const setBiome = useGameStore((s) => s.setBiome);
  const setTopography = useGameStore((s) => s.setTopography);
  const setSeed = useGameStore((s) => s.setSeed);
  const setTurnTime = useGameStore((s) => s.setTurnTime);
  const setSuddenDeathTurn = useGameStore((s) => s.setSuddenDeathTurn);
  const setSuddenDeathVariant = useGameStore((s) => s.setSuddenDeathVariant);
  const setCrateFrequency = useGameStore((s) => s.setCrateFrequency);
  const applyScheme = useGameStore((s) => s.applyScheme);
  const setWeatherEnabled = useGameStore((s) => s.setWeatherEnabled);
  const setLegendaryEventEnabled = useGameStore((s) => s.setLegendaryEventEnabled);
  const trainerProfile = useGameStore((s) => s.trainerProfile);
  const language = useGameStore((s) => s.language);
  const saveTeamPreset = useGameStore((s) => s.saveTeamPreset);
  const loadTeamPreset = useGameStore((s) => s.loadTeamPreset);
  const deleteTeamPreset = useGameStore((s) => s.deleteTeamPreset);
  const unlockedOffline = getUnlockedOfflineSkins(trainerProfile);
  const savedPresets = trainerProfile.savedTeamPresets ?? [];

  const [requestedSlot, setSelectedSlot] = useState<{
    teamIdx: number;
    memberIdx: number;
  }>({ teamIdx: 0, memberIdx: 0 });
  const [compareSkinId, setCompareSkinId] = useState<PokemonSkinId | null>(null);
  const [presetName, setPresetName] = useState('');

  useMenuGamepadNav(true, () => setScreen('menu'));
  const [roleFilter, setRoleFilter] = useState<PokemonRole | 'all'>('all');
  const [seedText, setSeedText] = useState<string>(String(setupConfig.seed));
  const [customSchemes, setCustomSchemes] = useState<CustomSchemeRecord[]>(() =>
    loadCustomSchemes(),
  );
  const [customSchemeName, setCustomSchemeName] = useState('');
  // Cognitive load: only the essentials are visible by default; the rest lives behind a remembered toggle.
  const [showAdvanced, setShowAdvanced] = useState<boolean>(() => loadAdvancedSetupPref());
  const toggleAdvanced = () => {
    setShowAdvanced((prev) => {
      saveAdvancedSetupPref(!prev);
      return !prev;
    });
  };

  const allCpu = setupConfig.teams.every((t) => t.controller !== 'human');
  const setupIssues = getSetupIssues(setupConfig, unlockedOffline);
  const canStart = setupIssues.length === 0;

  // A preset or a smaller team can remove the slot being edited. The preview,
  // preset actions and the actual assignment must all use the same surviving slot.
  const teamIdx = Math.min(requestedSlot.teamIdx, setupConfig.teams.length - 1);
  const activeTeam = setupConfig.teams[teamIdx];
  const memberIdx = Math.min(requestedSlot.memberIdx, activeTeam.members.length - 1);
  const activeMember = activeTeam.members[memberIdx];

  const handleAssignSkin = (skinId: PokemonSkinId) => {
    soundEngine.playUi('pick_worm');
    soundEngine.playCry(skinId);
    setTeamMember(teamIdx, memberIdx, { skinId });
  };

  const advancedSummary = [
    setupConfig.suddenDeathTurn ? `Muerte súbita R${setupConfig.suddenDeathTurn}` : 'Sin muerte súbita',
    setupConfig.crateFrequency
      ? setupConfig.crateFrequency === 1
        ? 'Cajas cada ronda'
        : `Cajas cada ${setupConfig.crateFrequency}`
      : 'Sin cajas',
    `Semilla ${setupConfig.seed}`,
  ].join(' · ');

  return (
    <div style={{ '--arena': `url("${getPublicAssetUrl(panoramaPath(setupConfig.biome))}")` } as React.CSSProperties}
      className="arcade-screen draft-room w-full h-full overflow-y-auto overscroll-contain custom-scroll safe-screen safe-screen-tight-y">
      <div className="max-w-7xl mx-auto space-y-5 short:space-y-3">
        {/* Header */}
        <header className="draft-heading flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setScreen('menu')}
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white comic-border-sm cursor-pointer"
              aria-label="Volver al menú"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-amber-300 comic-outline-sm">
                Partida personalizada
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 font-bold short:hidden">
                {setupConfig.teams.length} equipos de {setupConfig.teams[0].members.length} · {BIOMES.find((b) => b.id === setupConfig.biome)?.name} · {TOPOGRAPHIES.find((t) => t.id === setupConfig.topography)?.name}
              </p>
            </div>
          </div>

          <nav aria-label="Configuración de partida" className="draft-nav arcade-tabs flex gap-1.5">
            {[
              ['teams', 'Equipos'], ['roster', 'Gusanos'], ['map', 'Mapa'], ['rules', 'Reglas'],
            ].map(([section, label]) => (
              <button
                key={section}
                type="button"
                aria-controls={`draft-${section}`}
                onClick={() => {
                  const panel = document.getElementById(`draft-${section}`);
                  panel?.scrollIntoView({ block: 'start' });
                  panel?.focus({ preventScroll: true });
                }}
                className="px-3 text-xs font-black cursor-pointer"
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="flex flex-col items-end gap-1.5">
            <button
              type="button"
              disabled={!canStart}
              onClick={() => {
                if (!canStart) return;
                autoFullscreenOnTouch();
                startConfiguredMatch();
              }}
              aria-describedby={canStart ? undefined : 'setup-issues'}
              className={`draft-start inline-flex items-center gap-2.5 px-6 py-3 rounded-2xl font-black text-lg comic-border transition-transform duration-150 ${
                canStart
                  ? 'bg-gradient-to-b from-emerald-400 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 text-slate-950 cursor-pointer hover:scale-[1.03] active:scale-[0.97]'
                  : 'bg-slate-700 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Swords className="w-5 h-5" /> ¡A COMBATIR!
            </button>
          </div>
          {!canStart && (
            <ul id="setup-issues" role="alert" className="flex flex-wrap gap-x-3 gap-y-1 text-[0.6875rem] font-bold text-rose-200">
              {setupIssues.map((issue) => (
                <li key={`${issue.teamIdx}-${issue.kind}`} className="inline-flex items-center gap-1">
                  <TriangleAlert className="w-3 h-3 shrink-0" aria-hidden="true" /> {issue.message}
                </li>
              ))}
            </ul>
          )}
        </header>

        {/* Main 2-column layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* LEFT: Teams & Roster (7 cols) */}
          <div className="lg:col-span-7 space-y-4 min-w-0">
            {/* Team Count & Size controls */}
            <div id="draft-teams" tabIndex={-1} className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 p-3.5 rounded-2xl comic-border">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-black uppercase text-slate-300">
                  Equipos:
                </span>
                {[2, 3, 4].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={setupConfig.teams.length === n}
                    onClick={() => setTeamCount(n)}
                    className={`w-8 h-8 rounded-lg font-black text-sm cursor-pointer ${
                      setupConfig.teams.length === n
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase text-slate-300">
                  Gusanos/Equipo:
                </span>
                {[2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={setupConfig.teams[0].members.length === n}
                    onClick={() => setTeamSize(n)}
                    className={`w-8 h-8 rounded-lg font-black text-sm cursor-pointer ${
                      setupConfig.teams[0].members.length === n
                        ? 'bg-sky-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            {/* Team Cards */}
            <div className="draft-teams grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {setupConfig.teams.map((team, tIdx) => (
                <div
                  key={team.id}
                  className="bg-slate-900/90 p-3.5 rounded-2xl comic-border space-y-2.5"
                  style={{ borderTopColor: team.color, borderTopWidth: 5 }}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={team.name}
                      maxLength={18}
                      onChange={(e) =>
                        updateTeam(tIdx, { name: e.target.value })
                      }
                      aria-label={`Nombre del equipo ${tIdx + 1}`}
                      className="flex-1 min-w-0 bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1 text-sm font-black text-white focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => randomizeTeam(tIdx)}
                      title="Equipo aleatorio"
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-amber-400 hover:text-slate-950 text-amber-300 transition-colors cursor-pointer"
                    >
                      <Shuffle className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Color & Controller row */}
                  <div className="draft-controls flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {TEAM_PALETTE.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => updateTeam(tIdx, { color: col })}
                          aria-pressed={team.color === col}
                          aria-label={`Color ${col}`}
                          className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                            team.color === col
                              ? 'border-white scale-110'
                              : 'border-black/60 opacity-65'
                          }`}
                          style={{ backgroundColor: col }}
                        />
                      ))}
                    </div>

                    <select
                      value={
                        team.controller === 'ai_novice'
                          ? 'ai_lv1'
                          : team.controller === 'ai_trainer'
                            ? 'ai_lv3'
                            : team.controller === 'ai_champion'
                              ? 'ai_lv5'
                              : team.controller
                      }
                      onChange={(e) =>
                        updateTeam(tIdx, {
                          controller: e.target.value as ControllerType,
                        })
                      }
                      aria-label={`Controlador del equipo ${team.name}`}
                      className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs font-extrabold text-sky-300 cursor-pointer"
                    >
                      {CONTROLLER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Team budget indicator (the budget grows with the team size) */}
                  <div className="flex items-center justify-between text-[0.625rem] font-bold text-slate-400">
                    <span>
                      Coste del equipo:{' '}
                      <strong className={teamCost(team.members) > teamBudget(team.members.length) ? 'text-rose-400' : 'text-amber-300'}>
                        {teamCost(team.members)}
                      </strong>{' '}
                      / {teamBudget(team.members.length)} pts
                    </span>
                    <span>Objeto equipado</span>
                  </div>

                  {/* Team Members list */}
                  <div className="space-y-1.5">
                    {team.members.map((member, mIdx) => {
                      const isSel =
                        teamIdx === tIdx &&
                        memberIdx === mIdx;
                      const skin = POKEMON_SKINS.find(
                        (s) => s.id === member.skinId,
                      )!;
                      const tMeta = TYPE_META[skin.type];
                      return (
                        <div
                          key={mIdx}
                          role="button"
                          aria-pressed={isSel}
                          tabIndex={0}
                          onFocus={() => setSelectedSlot({ teamIdx: tIdx, memberIdx: mIdx })}
                          onClick={() => setSelectedSlot({ teamIdx: tIdx, memberIdx: mIdx })}
                          onKeyDown={(e) => {
                            if (e.target !== e.currentTarget) return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedSlot({ teamIdx: tIdx, memberIdx: mIdx });
                            }
                          }}
                          className={`flex items-center gap-2 p-1.5 rounded-xl border-2 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                            isSel
                              ? 'bg-amber-500/20 border-amber-400'
                              : 'bg-slate-800/70 border-slate-700/80 hover:border-slate-500'
                          }`}
                        >
                          <WormPreviewCanvas skinId={member.skinId} size={36} animate={false} />
                          <input
                            type="text"
                            value={member.name}
                            maxLength={14}
                            onChange={(e) =>
                              setTeamMember(tIdx, mIdx, {
                                name: e.target.value,
                              })
                            }
                            aria-label={`Nombre del gusano ${mIdx + 1}`}
                            className="flex-1 min-w-0 bg-transparent text-xs font-extrabold text-white focus:outline-none focus:bg-slate-900 rounded px-1 py-0.5"
                          />
                          <span
                            className="px-1.5 py-0.5 rounded text-[0.625rem] font-black uppercase shrink-0"
                            style={{
                              backgroundColor: tMeta.color,
                              color: tMeta.textColor,
                            }}
                          >
                            {tMeta.shortLabel}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <HeldItemSpriteIcon
                              itemId={member.heldItem}
                              size={18}
                              className="w-4 h-4"
                              lowPriority
                            />
                            <select
                              value={member.heldItem ?? 'none'}
                              onChange={(e) =>
                                setTeamMember(tIdx, mIdx, {
                                  heldItem: e.target.value as HeldItemId,
                                })
                              }
                              aria-label={`Objeto de ${member.name}`}
                              className="bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-[0.625rem] font-bold text-amber-200 cursor-pointer max-w-[5.125rem]"
                            >
                              {HELD_ITEMS.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.shortName}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Poké-Worms Visual Draft Picker with Role Filters */}
            <div id="draft-roster" tabIndex={-1} className="bg-slate-900/90 p-4 rounded-2xl comic-border space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-black uppercase text-amber-300">
                  Selector ({POKEMON_SKINS.length} Poké-Worms) — Editando:{' '}
                  <span style={{ color: activeTeam?.color }}>
                    {activeTeam?.name} #{memberIdx + 1}
                  </span>
                </h2>
                <div className="flex items-center gap-2 text-[0.6875rem] font-bold">
                  <label className="inline-flex items-center gap-1 cursor-pointer text-sky-300">
                    <input
                      type="checkbox"
                      checked={setupConfig.weatherEnabled !== false}
                      onChange={(e) => setWeatherEnabled(e.target.checked)}
                    />
                    Clima dinámico
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer text-amber-300">
                    <input
                      type="checkbox"
                      checked={setupConfig.legendaryEventEnabled !== false}
                      onChange={(e) => setLegendaryEventEnabled(e.target.checked)}
                    />
                    Evento Legendario
                  </label>
                </div>
              </div>

              {/* Saved Team Presets Bar */}
              <div className="flex flex-wrap items-center gap-2 bg-slate-950/75 p-2.5 rounded-xl border border-slate-800">
                <span className="text-[0.6875rem] font-black uppercase text-sky-300">
                  {tr('setup.presets', language)}:
                </span>
                <input
                  type="text"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder={activeTeam?.name ?? 'Mi Equipo'}
                  maxLength={18}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-white w-32"
                />
                <button
                  type="button"
                  onClick={() => {
                    saveTeamPreset(presetName || activeTeam?.name || 'Mi Equipo', teamIdx);
                    setPresetName('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" /> {tr('setup.savePreset', language)}
                </button>
                {savedPresets.map((p) => (
                  <div key={p.id} className="inline-flex items-center rounded-lg bg-slate-800 border border-slate-700 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => loadTeamPreset(p.id, teamIdx)}
                      className="px-2 py-1 text-xs font-black text-amber-200 hover:bg-slate-700 cursor-pointer"
                      title={`Cargar ${p.name} en ${activeTeam?.name}`}
                    >
                      {p.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTeamPreset(p.id)}
                      aria-label={`Eliminar ${p.name}`}
                      className="px-1.5 py-1 text-rose-400 hover:bg-rose-950 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Active Creature Card (Weaknesses, Resistances & 2-Creature Comparator) */}
              {activeMember && (() => {
                const curSkin = getSkinById(activeMember.skinId);
                const cmpSkin = compareSkinId ? getSkinById(compareSkinId) : null;
                const weakTo = ALL_TYPES.filter((t) => getTypeEffectiveness(t, curSkin.type).category === 'super');
                const resists = ALL_TYPES.filter((t) => {
                  const cat = getTypeEffectiveness(t, curSkin.type).category;
                  return cat === 'weak' || cat === 'immune';
                });
                return (
                  <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-700/80 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <WormPreviewCanvas skinId={curSkin.id} size={40} animate={false} />
                        <div>
                          <div className="font-black text-white flex items-center gap-1.5">
                            <span>{curSkin.name}</span>
                            <span className="text-emerald-300">{curSkin.baseHp} HP</span>
                            <span className="text-sky-300">STM {curSkin.maxStamina}</span>
                            <span className="text-amber-300">Peso {curSkin.weight}</span>
                          </div>
                          <div className="text-[0.6875rem] text-slate-300">
                            <span className="text-rose-300 font-black">Débil ×1.75:</span>{' '}
                            {weakTo.length > 0 ? weakTo.map((t) => TYPE_META[t].shortLabel).join(', ') : '—'}
                            {' · '}
                            <span className="text-emerald-300 font-black">Resiste:</span>{' '}
                            {resists.length > 0 ? resists.map((t) => TYPE_META[t].shortLabel).join(', ') : '—'}
                          </div>
                        </div>
                      </div>
                      <select
                        value={compareSkinId ?? ''}
                        onChange={(e) => setCompareSkinId((e.target.value || null) as PokemonSkinId | null)}
                        aria-label={tr('setup.compare', language)}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[0.7rem] font-bold text-amber-200 cursor-pointer"
                      >
                        <option value="">⚖️ {tr('setup.compare', language)}...</option>
                        {POKEMON_SKINS.map((sk) => (
                          <option key={sk.id} value={sk.id}>
                            vs {sk.name} ({sk.baseHp} HP)
                          </option>
                        ))}
                      </select>
                    </div>
                    {cmpSkin && (
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800 text-center text-[0.7rem] font-black">
                        <div className="bg-slate-900/90 p-1.5 rounded-lg">
                          <div className="text-slate-400">HP</div>
                          <div>
                            <span className={curSkin.baseHp >= cmpSkin.baseHp ? 'text-emerald-400' : 'text-rose-300'}>
                              {curSkin.baseHp}
                            </span>
                            {' vs '}
                            <span className={cmpSkin.baseHp >= curSkin.baseHp ? 'text-emerald-400' : 'text-rose-300'}>
                              {cmpSkin.baseHp}
                            </span>
                          </div>
                        </div>
                        <div className="bg-slate-900/90 p-1.5 rounded-lg">
                          <div className="text-slate-400">Estamina</div>
                          <div>
                            <span className={curSkin.maxStamina >= cmpSkin.maxStamina ? 'text-emerald-400' : 'text-rose-300'}>
                              {curSkin.maxStamina}
                            </span>
                            {' vs '}
                            <span className={cmpSkin.maxStamina >= curSkin.maxStamina ? 'text-emerald-400' : 'text-rose-300'}>
                              {cmpSkin.maxStamina}
                            </span>
                          </div>
                        </div>
                        <div className="bg-slate-900/90 p-1.5 rounded-lg">
                          <div className="text-slate-400">Peso · Coste</div>
                          <div>
                            {curSkin.weight} ({curSkin.cost}pt) vs {cmpSkin.weight} ({cmpSkin.cost}pt)
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Role Filter Tabs */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setRoleFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-[0.6875rem] font-black cursor-pointer border ${
                    roleFilter === 'all'
                      ? 'bg-amber-400 text-slate-950 border-black'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  Todos ({POKEMON_SKINS.length})
                </button>
                {ALL_ROLES.map((r) => {
                  const rm = ROLE_META[r];
                  const cnt = POKEMON_SKINS.filter((s) => s.role === r).length;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRoleFilter(r)}
                      title={rm.description}
                      className={`px-2.5 py-1 rounded-lg text-[0.6875rem] font-black cursor-pointer border ${
                        roleFilter === r
                          ? 'bg-amber-400 text-slate-950 border-black'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {rm.emoji} {rm.label} ({cnt})
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2 max-h-[21.25rem] overflow-y-auto custom-scroll pr-1">
                {POKEMON_SKINS.filter(
                  (s) => roleFilter === 'all' || s.role === roleFilter,
                ).map((skin) => {
                  const tMeta = TYPE_META[skin.type];
                  const isCurrent = activeMember?.skinId === skin.id;
                  const isUnlocked = unlockedOffline.has(skin.id);
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      data-own-sound
                      disabled={!isUnlocked}
                      onClick={() => handleAssignSkin(skin.id)}
                      title={
                        isUnlocked
                          ? `${skin.passiveName}: ${skin.passiveDescription} · Peso ${skin.weight} · Estamina ${skin.maxStamina}`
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
            </div>
          </div>

          {/* RIGHT: Biome, Topography, Seed & Rules (5 cols) */}
          <div className="lg:col-span-5 space-y-4 min-w-0">
            <div id="draft-map" tabIndex={-1} className="bg-slate-900/90 p-4 rounded-2xl comic-border space-y-4">
              <div className="flex items-center gap-2">
                <MapIcon className="w-5 h-5 text-emerald-400" />
                <h2 className="text-base font-black text-white">
                  Mapa y Bioma
                </h2>
              </div>

              {/* Biomes */}
              <div className="grid grid-cols-2 gap-2.5">
                {BIOMES.map((b) => {
                  const selected = setupConfig.biome === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBiome(b.id)}
                      aria-pressed={selected}
                      className={`biome-tile text-left p-3 rounded-xl border-2 transition-all cursor-pointer ${
                        selected
                          ? 'border-amber-400 ring-2 ring-amber-400/40'
                          : 'border-slate-700 hover:border-slate-500'
                      }`}
                      style={{
                        backgroundColor: b.skyTop,
                        backgroundImage: `linear-gradient(0deg, #04102afc, #04102a9c 50%, transparent 85%), url("${getPublicAssetUrl(panoramaPath(b.id))}")`,
                      }}
                    >
                      {selected && <Check aria-hidden className="absolute top-1 right-1 w-5 h-5 p-0.5 rounded-full bg-amber-300 text-slate-950 stroke-[4]" />}
                      <span className="biome-name text-white comic-outline-sm block">
                        {b.name}
                      </span>
                      <span className="text-[0.6875rem] font-bold text-white/90 drop-shadow block mt-0.5">
                        {b.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="text-xs font-black uppercase tracking-wide text-sky-200">Relieve</h3>
                  <span className="text-xs font-bold text-slate-300 tabular-nums">Semilla {setupConfig.seed}</span>
                </div>
                <div className="terrain-options">
                  {TOPOGRAPHIES.map((top) => (
                    <button
                      key={top.id}
                      type="button"
                      aria-pressed={setupConfig.topography === top.id}
                      onClick={() => setTopography(top.id)}
                      title={top.description}
                    >
                      <MapPreviewCanvas gallery biome={setupConfig.biome} topography={top.id}
                        seed={setupConfig.seed} width={176} height={78} />
                      {top.name}
                      {setupConfig.topography === top.id && <Check aria-hidden />}
                    </button>
                  ))}
                </div>
                <p className="terrain-detail" aria-live="polite">
                  {TOPOGRAPHIES.find(t => t.id === setupConfig.topography)?.description}
                </p>
              </div>

              {showAdvanced && (
              <>
              {/* Seed */}
              <div>
                <label htmlFor="draft-seed" className="text-xs font-black uppercase text-slate-400 block mb-1.5">
                  Semilla del mapa
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    id="draft-seed"
                    value={seedText}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 9);
                      setSeedText(digits);
                      setSeed(digits === '' ? 0 : Number(digits));
                    }}
                    placeholder="0"
                    className="flex-1 bg-slate-800 border-2 border-slate-700 rounded-xl px-3 py-2 text-sm font-black text-amber-300 tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = randomSeed();
                      setSeed(next);
                      setSeedText(String(next));
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-amber-400 hover:text-slate-950 text-amber-300 font-black text-xs border-2 border-slate-700 cursor-pointer"
                  >
                    <Dices className="w-4 h-4" /> Aleatoria
                  </button>
                </div>
              </div>
              </>
              )}
            </div>

            {/* Rules Box + Scheme Presets & Custom Scheme Saver */}
            <div id="draft-rules" tabIndex={-1} className="bg-slate-900/90 p-4 rounded-2xl comic-border space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-black text-white">
                  Modos y reglas
                </h2>
                {allCpu && (
                  <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 border border-sky-400/40 text-[0.6875rem] font-black">
                    Modo Espectador (IA vs IA)
                  </span>
                )}
              </div>

              {/* Quick Scheme Presets */}
              <div className="grid grid-cols-2 gap-2">
                {MATCH_SCHEMES.map((sch) => {
                  const active = (setupConfig.scheme ?? 'classic') === sch.id;
                  return (
                    <button
                      key={sch.id}
                      type="button"
                      onClick={() => applyScheme(sch.id)}
                      className={`text-left p-2.5 rounded-xl border-2 transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-400/20 border-amber-400 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-black text-xs">{sch.name}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-950 text-[0.5625rem] font-black text-amber-300 uppercase">
                          {sch.badge}
                        </span>
                      </div>
                      <p className="text-[0.625rem] text-slate-400 leading-tight mt-0.5 line-clamp-2">
                        {sch.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Turn time */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-300">
                  Tiempo por turno
                </span>
                <div className="flex gap-1.5">
                  {[20, 35, 50].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setTurnTime(sec)}
                      className={`px-3 py-1 rounded-lg text-xs font-black cursor-pointer ${
                        setupConfig.turnTime === sec
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={toggleAdvanced}
                aria-expanded={showAdvanced}
                aria-controls="setup-advanced-rules"
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-left cursor-pointer"
              >
                <span className="min-w-0">
                  <span className="block text-xs font-black text-white">
                    {showAdvanced ? 'Ocultar opciones avanzadas' : 'Opciones avanzadas'}
                  </span>
                  {!showAdvanced && (
                    <span className="block text-[0.625rem] font-bold text-slate-400 truncate">
                      {advancedSummary}
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-300 shrink-0 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>

              {showAdvanced && (
              <div id="setup-advanced-rules" className="space-y-3.5">
              {/* Sudden Death (per full round) */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-300">
                  Muerte Súbita (por rondas)
                </span>
                <div className="flex gap-1.5">
                  {[
                    { val: 8, label: 'R8' },
                    { val: 12, label: 'R12' },
                    { val: 18, label: 'R18' },
                    { val: 0, label: 'Off' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      title={
                        opt.val === 0
                          ? 'Sin muerte súbita (se activa igualmente en la ronda 40 para que la partida no sea infinita)'
                          : undefined
                      }
                      onClick={() => setSuddenDeathTurn(opt.val)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-black cursor-pointer ${
                        setupConfig.suddenDeathTurn === opt.val
                          ? 'bg-rose-500 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sudden Death variant (random by default, or pick one) */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-300">Tipo de Muerte Súbita</span>
                <div className="flex gap-1.5 flex-wrap justify-end">
                  {(
                    [
                      { val: undefined, label: '🎲 Azar', title: 'Se elige una variante al azar en cada partida' },
                      { val: 'water_rise', label: '🌊 Marea', title: 'El agua sube rápidamente cada ronda' },
                      { val: 'terrain_crumble', label: '🌋 Terremoto', title: 'Temblores que derrumban el terreno + sube el agua' },
                      { val: 'storm_fury', label: '⛈️ Tormenta', title: 'Viento extremo y granizo/vendaval + sube el agua' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      title={opt.title}
                      onClick={() => setSuddenDeathVariant(opt.val)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-black cursor-pointer ${
                        setupConfig.suddenDeathVariant === opt.val
                          ? 'bg-rose-500 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Crate Frequency (per full round) */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-300">
                  Cajas y Minas (por rondas)
                </span>
                <div className="flex gap-1.5">
                  {[
                    { val: 1, label: 'Cada ronda' },
                    { val: 2, label: 'Cada 2' },
                    { val: 3, label: 'Cada 3' },
                    { val: 0, label: 'Off' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setCrateFrequency(opt.val)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-black cursor-pointer ${
                        setupConfig.crateFrequency === opt.val
                          ? 'bg-emerald-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Save / Load Custom Rule Schemes */}
              <div className="pt-2.5 border-t border-slate-800 space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={customSchemeName}
                    onChange={(e) => setCustomSchemeName(e.target.value.slice(0, 22))}
                    placeholder="Nombre de esquema personalizado..."
                    className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const name = customSchemeName.trim() || `Mi Regla ${customSchemes.length + 1}`;
                      const next = saveCustomScheme({
                        name,
                        badge: 'Custom',
                        description: `${setupConfig.turnTime}s · MS R${setupConfig.suddenDeathTurn || 'Off'} · Cajas ${setupConfig.crateFrequency || 'Off'}`,
                        turnTime: setupConfig.turnTime,
                        suddenDeathTurn: setupConfig.suddenDeathTurn,
                        crateFrequency: setupConfig.crateFrequency,
                      });
                      setCustomSchemes(next);
                      setCustomSchemeName('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black cursor-pointer shrink-0"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" /> Guardar
                  </button>
                </div>
                {customSchemes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {customSchemes.map((cs) => (
                      <div
                        key={cs.id}
                        className="inline-flex items-center gap-1 bg-slate-800 border border-slate-700 rounded-xl px-2 py-1 text-[0.6875rem]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setTurnTime(cs.turnTime);
                            setSuddenDeathTurn(cs.suddenDeathTurn);
                            setCrateFrequency(cs.crateFrequency);
                          }}
                          className="font-black text-sky-300 hover:text-white cursor-pointer"
                          title={cs.description}
                        >
                          {cs.name}
                        </button>
                        <button
                          type="button"
                          aria-label={`Eliminar esquema ${cs.name}`}
                          onClick={() => setCustomSchemes(deleteCustomScheme(cs.id))}
                          className="text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const ADVANCED_SETUP_KEY = 'pokeworms_setup_show_advanced';

function loadAdvancedSetupPref(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(ADVANCED_SETUP_KEY) === '1';
  } catch {
    return false;
  }
}

function saveAdvancedSetupPref(open: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(ADVANCED_SETUP_KEY, open ? '1' : '0');
  } catch {
    // Storage blocked (private mode): the toggle still works for this session.
  }
}
