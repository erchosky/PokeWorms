import { drawPodium } from '../renderer/podium';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Award, Crosshair, FastForward, Film, Home, Play, RotateCcw, Sliders, Sparkles, TrendingDown, Trophy, UserPlus, Users } from 'lucide-react';
import { getSkinById } from '../data/pokemonSkins';
import { computeLevelFromXp, getClosestAchievements, getLevelRewardLabels, getRewardLevels, type MatchProgressionReward } from '../data/progression';
import { getClaimableMissions, type MissionDef } from '../data/missions';
import { getWeaponById } from '../data/weapons';
import { MatchSummary } from '../engine/types';
import { tr } from '../i18n';
import { getLoadedOnlineClient } from '../net/onlineRuntime';
import { getNextRankTierForElo } from '../net/protocol';
import { getPublicAssetUrl, panoramaPath } from '../renderer/AssetLoader';
import { recordPodium } from './match/recordPodium';
import { useGameStore } from '../store/useGameStore';
import { useOnlineStore } from '../store/useOnlineStore';
import { useShotReplayStore } from '../store/useShotReplayStore';
import { WeaponSpriteIcon } from './AssetIcons';
import { MatchStatsPanel } from './MatchStatsPanel';
import { lazyWithPreload } from './lazyWithPreload';
import { useMenuGamepadNav } from './useMenuGamepadNav';

const ShotReplayModal = lazyWithPreload(() => import('./ShotReplayModal').then((m) => ({ default: m.ShotReplayModal })));

function TrainerProgress({ reward }: { reward: MatchProgressionReward }) {
  const { level, currentLevelXp, nextLevelXp, progressRatio } = computeLevelFromXp(reward.profile.xp);
  const next = getRewardLevels().find(lv => lv > level);
  return (
    <div className="space-y-2 text-xs font-bold text-slate-200">
      {level < 50 ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <span>{currentLevelXp} / {nextLevelXp} XP</span>
            <span className="text-emerald-300">Faltan {nextLevelXp - currentLevelXp} XP para el nivel {level + 1}</span>
          </div>
          <div role="progressbar" aria-label="Experiencia del nivel" aria-valuenow={currentLevelXp}
            aria-valuemin={0} aria-valuemax={nextLevelXp} className="h-2.5 rounded-full bg-slate-700 overflow-hidden">
            <div className="h-full rounded-full bg-linear-to-r from-teal-500 to-lime-300 origin-left motion-safe:animate-[xpFill_700ms_ease-out]"
              style={{ width: progressRatio * 100 + '%' }} />
          </div>
        </>
      ) : <p className="text-amber-300">Nivel máximo · {reward.profile.xp} XP</p>}
      {next && <p className="text-amber-200">Nivel {next} · {getLevelRewardLabels(next).join(' · ')}</p>}
      <details>
        <summary className="cursor-pointer text-sky-300 hover:text-white">Desglose de XP</summary>
        <ul className="mt-1 divide-y divide-slate-700">
          {reward.xpBreakdown.map(({ label, xp }) => (
            <li key={label} className="flex justify-between gap-3 py-1">
              <span>{label}</span><span className="text-emerald-300 tabular-nums">+{xp}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** The achievements closest to unlocking (and the Poké-Worm they gift), so the next goal is visible. */
function AboutToDrop({ profile }: { profile: MatchProgressionReward['profile'] }) {
  const close = getClosestAchievements(profile, 2, 0.5);
  if (close.length === 0) return null;
  return (
    <div className="space-y-1 pt-1">
      <p className="text-[0.6875rem] font-black uppercase text-sky-300">A punto de caer</p>
      {close.map(({ def, current, target, skinId }) => (
        <div key={def.id} className="text-[0.6875rem] font-bold text-slate-200">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate">
              🏆 {def.title}
              {skinId ? <span className="text-sky-300"> · regala {getSkinById(skinId).name}</span> : ''}
            </span>
            <span className="tabular-nums text-slate-400 shrink-0">{current}/{target}</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full bg-sky-400" style={{ width: `${Math.round((current / Math.max(1, target)) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Missions completed by this match (and any other ready to claim) with a claim button right here,
 * so the reward lands while the win still feels fresh.
 */
function MissionClaims({ recent }: { recent: readonly MissionDef[] }) {
  const claimMission = useGameStore((s) => s.claimMission);
  const revision = useGameStore((s) => s.localSaveRevision);
  // Re-read on every claim (the claim bumps the revision) and when a cloud merge lands
  const claimable = useMemo(() => {
    void revision;
    return getClaimableMissions();
  }, [revision]);
  const recentIds = new Set(recent.map((m) => m.id));
  if (claimable.length === 0 && recent.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
      {claimable.length === 0 && recent.length > 0 && (
        <span className="px-3 py-1 rounded-xl bg-emerald-950/90 border border-emerald-400 text-emerald-200 text-xs font-black">
          🎉 Misiones completadas: {recent.map((m) => m.title).join(' · ')} (ya reclamadas)
        </span>
      )}
      {claimable.map((m) => (
        <button
          key={m.id}
          type="button"
          onClick={() => claimMission(m.id)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black border-2 border-black cursor-pointer ${
            recentIds.has(m.id) ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 animate-pulse' : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
          }`}
          title={m.description}
        >
          🎁 {recentIds.has(m.id) ? '¡Completada!' : 'Pendiente'} · {m.title} · Reclamar {m.rewardLabel}
        </button>
      ))}
    </div>
  );
}

export interface VictoryScreenProps {
  summary: MatchSummary;
  captionRef: (element: HTMLDivElement | null) => void;
}

export function VictoryScreen({ summary, captionRef }: VictoryScreenProps) {
  const podiumRef = useRef<HTMLCanvasElement | null>(null);
  const rematch = useGameStore((s) => s.rematch);
  const setScreen = useGameStore((s) => s.setScreen);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const recentlyCompletedMissions = useGameStore((s) => s.recentlyCompletedMissions);
  const lastProgressionReward = useGameStore((s) => s.lastProgressionReward);
  const language = useGameStore((s) => s.language);
  const ultra = useGameStore(s => s.particleQuality === 'ultra');
  const activeMatchConfig = useGameStore((s) => s.activeMatchConfig);
  const inOnlineMatch = useOnlineStore((s) => s.inOnlineMatch);
  const [exportingClip, setExportingClip] = useState(false);
  const [skipAnim, setSkipAnim] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  const [exportFailed, setExportFailed] = useState(false);
  const shotReplay = useShotReplayStore((s) => s.lastShotReplay);
  const [replayOpen, setReplayOpen] = useState(false);

  // No B-to-menu here: players mashing B (= jump) at the end of a match would skip the results.
  // Use the D-pad + A on the "Menú" button instead.
  useMenuGamepadNav(true);

  const biome = activeMatchConfig?.biome;
  const cancelExport = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (podiumRef.current) return drawPodium(podiumRef.current, summary, biome, ultra, skipAnim);
  }, [summary, biome, ultra, skipAnim]);
  useEffect(() => () => cancelExport.current?.(), []);

  const handleExportHighlightClip = () => {
    if (!podiumRef.current || exportingClip) return;
    setExportFailed(false);
    setExportingClip(true);
    cancelExport.current = recordPodium(
      podiumRef.current,
      canvas => drawPodium(canvas, summary, biome, ultra, false),
      ok => {
        setExportingClip(false);
        setExportFailed(!ok);
      },
    );
  };

  const lobby = useOnlineStore((s) => s.lobby);
  const playerId = useOnlineStore((s) => s.playerId);
  const lastRankingDeltas = useOnlineStore((s) => s.lastRankingDeltas);
  const voteRematch = useOnlineStore((s) => s.voteRematch);
  const voteStayAsTeam = useOnlineStore((s) => s.voteStayAsTeam);
  const returnToLobby = useOnlineStore((s) => s.returnToLobby);
  const leaveOnlineSession = useOnlineStore((s) => s.leaveOnlineSession);

  const myRankingDelta = lastRankingDeltas.find((d) => d.playerId === playerId);
  const [eloBarAnimated, setEloBarAnimated] = useState(false);

  // Warm the replay viewer so its button opens it on the first tap
  useEffect(() => {
    void ShotReplayModal.preload();
  }, []);

  useEffect(() => {
    if (!myRankingDelta) return;
    const id = window.setTimeout(() => setEloBarAnimated(true), 120);
    return () => window.clearTimeout(id);
  }, [myRankingDelta]);

  // Reaching a league pays its Ranked-exclusive trail (and the ones below) for good
  const grantRankedRewards = useGameStore((s) => s.grantRankedRewards);
  const rankedTier = myRankingDelta?.tier.id;
  useEffect(() => {
    if (rankedTier) grantRankedRewards(rankedTier);
  }, [rankedTier, grantRankedRewards]);

  const isOnlineHost = Boolean(
    lobby && lobby.hostSessionId === getLoadedOnlineClient()?.getMatchSessionId(),
  );
  const hasVotedRematch = Boolean(lobby?.rematchVotes.includes(playerId));
  const hasVotedStay = Boolean(lobby?.stayAsTeamVotes?.includes(playerId));
  const stayCount = lobby?.stayAsTeamVotes?.length ?? 0;
  const connectedCount =
    lobby?.players.filter((p) => p.connected).length ?? 0;

  // Compute ELO progress bar toward next rank tier
  const eloProgress = myRankingDelta
    ? (() => {
        const nextTier = getNextRankTierForElo(myRankingDelta.eloAfter);
        const tierFloor = myRankingDelta.tier.minElo;
        const tierCeil = nextTier ? nextTier.minElo : tierFloor + 400;
        const span = Math.max(1, tierCeil - tierFloor);
        const pctBefore = Math.max(
          4,
          Math.min(100, ((myRankingDelta.eloBefore - tierFloor) / span) * 100),
        );
        const pctAfter = Math.max(
          4,
          Math.min(100, ((myRankingDelta.eloAfter - tierFloor) / span) * 100),
        );
        return {
          nextTier,
          pctBefore,
          pctAfter,
          remaining: nextTier ? Math.max(0, nextTier.minElo - myRankingDelta.eloAfter) : 0,
        };
      })()
    : null;

  return (
    <div style={activeMatchConfig ? { '--arena': `url("${getPublicAssetUrl(panoramaPath(activeMatchConfig.biome))}")` } as React.CSSProperties : undefined}
      className="w-full h-full arcade-screen results flex flex-col" data-still={skipAnim || undefined}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain custom-scroll safe-screen safe-screen-tight-y">
      <div className="animate-fade-in-up max-w-5xl mx-auto space-y-5">
        {/* Title Banner */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-amber-400 text-slate-950 font-black text-xs uppercase comic-border-sm">
            <Trophy className="w-4 h-4" aria-hidden="true" /> Fin del combate · {summary.totalTurns} {summary.totalTurns === 1 ? 'turno' : 'turnos'}
          </div>
          <h1
            className="text-4xl sm:text-5xl font-black comic-outline"
            style={{ color: summary.winnerColor ?? '#FACC15' }}
          >
            {summary.isDraw
              ? '¡EMPATE EXPLOSIVO!'
              : `¡VICTORIA DE ${summary.winnerTeamName?.toUpperCase()}!`}
          </h1>

          {/* Highlights: Daily Score, Elemental Combos & Newly Completed Missions */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {summary.isDailyChallenge && summary.dailyScore !== undefined && (
              <span className="px-3 py-1 rounded-full bg-fuchsia-600 text-white text-xs font-black comic-border-sm">
                📅 Reto Diario ({summary.dailyDateKey}): {summary.dailyScore} pts
              </span>
            )}
            {(summary.combosTriggered ?? 0) > 0 && (
              <span className="px-3 py-1 rounded-full bg-sky-600 text-white text-xs font-black comic-border-sm">
                ⚡ {summary.combosTriggered} Combos Elementales
              </span>
            )}
          </div>
          {(summary.dailyStreak ?? 0) > 0 && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-600 text-white text-xs font-black comic-border-sm">
              🔥 Racha diaria: {summary.dailyStreak} {summary.dailyStreak === 1 ? 'día' : 'días'} · vuelve mañana
            </div>
          )}
          {(summary.nemesisRevenge ?? 0) > 0 && (
            <div className="inline-flex items-center gap-1.5 ml-2 px-3 py-1 rounded-full bg-rose-700 text-white text-xs font-black comic-border-sm">
              💢 ¡Venganza! KO a tu Némesis ×{summary.nemesisRevenge}
            </div>
          )}
          <MissionClaims recent={recentlyCompletedMissions} />
        </div>

        {/* Animated Podium Canvas + Export Clip Button */}
        <div className="podium flex flex-col items-center gap-3">
          <canvas
            aria-label="Podio del combate"
            ref={podiumRef}
            className="w-full max-w-[42.5rem] h-auto rounded-2xl comic-border"
          />
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={exportingClip}
              onClick={handleExportHighlightClip}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-black border border-slate-600 cursor-pointer disabled:opacity-60"
            >
              <Film className="w-3.5 h-3.5" aria-hidden="true" />
              {exportingClip ? tr('victory.recordingClip', language) : tr('victory.exportClip', language)}
            </button>
            {!skipAnim && (
              <button
                type="button"
                onClick={() => {
                  setSkipAnim(true);
                  setEloBarAnimated(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-xs font-bold border border-slate-700 cursor-pointer"
              >
                <FastForward className="w-3.5 h-3.5" aria-hidden="true" />
                {tr('victory.skipAnim', language)}
              </button>
            )}
          </div>
          {exportFailed && <p role="alert">{language === 'en' ? 'Export failed' : 'No se pudo guardar el podio'}</p>}
          <div className="results-caption empty:hidden" ref={captionRef} />
        </div>

        {/* Trainer XP Progression + Shot of the Match Highlight Row */}
        {(lastProgressionReward || summary.bestShot) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {lastProgressionReward && (
              <div className="bg-slate-900/95 p-4 rounded-2xl comic-border space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase text-amber-300">
                    <Sparkles className="w-4 h-4" aria-hidden="true" /> Progreso de Entrenador
                  </span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500 text-slate-950 font-black text-xs">
                    +{lastProgressionReward.xpEarned} XP
                  </span>
                </div>
                <p className="text-sm font-black text-white">
                  Nivel {lastProgressionReward.newLevel}
                  {lastProgressionReward.leveledUp && (
                    <span className="ml-2 text-amber-300">¡SUBISTE DE NIVEL!</span>
                  )}
                </p>
                <TrainerProgress reward={lastProgressionReward} />
                {(lastProgressionReward.ticketsGained ?? 0) > 0 && (
                  <p className="text-xs font-black text-amber-300">
                    🎟️ +{lastProgressionReward.ticketsGained} Ticket{(lastProgressionReward.ticketsGained ?? 0) > 1 ? 's' : ''} de Captura:
                    <span className="font-bold text-amber-100"> elige tu Poké-Worm en Logros → Recompensas</span>
                  </p>
                )}
                <AboutToDrop profile={lastProgressionReward.profile} />
                {lastProgressionReward.newlyUnlockedSkins.length > 0 && (
                  <p className="text-xs font-bold text-sky-300">
                    Desbloqueados:{' '}
                    {lastProgressionReward.newlyUnlockedSkins
                      .map((id) => getSkinById(id).name)
                      .join(', ')}
                  </p>
                )}
                {(lastProgressionReward.levelRewards?.length ?? 0) > 0 && (
                  <p className="text-xs font-bold text-amber-200">
                    Recompensas de nivel: {lastProgressionReward.levelRewards!.join(' · ')}
                  </p>
                )}
                {(lastProgressionReward.masteryUps?.length ?? 0) > 0 && (
                  <p className="text-xs font-bold text-orange-200">
                    Maestría:{' '}
                    {lastProgressionReward.masteryUps!
                      .map((m) => `${getSkinById(m.skinId).name} → ${m.tier === 'gold' ? 'Oro' : m.tier === 'silver' ? 'Plata' : 'Bronce'}`)
                      .join(' · ')}
                  </p>
                )}
                {(lastProgressionReward.newShinies?.length ?? 0) > 0 && (
                  <p className="text-xs font-black text-fuchsia-300">
                    ✨ ¡Variocolor desbloqueado! {lastProgressionReward.newShinies!.map((id) => getSkinById(id).name).join(', ')}
                    <span className="font-bold text-slate-400"> (actívalo o quítalo en la Pokédex)</span>
                  </p>
                )}
                {lastProgressionReward.newlyUnlockedAchievements.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {lastProgressionReward.newlyUnlockedAchievements.map((ach) => (
                      <span
                        key={ach.id}
                        className="px-2 py-0.5 rounded-lg bg-amber-400/20 border border-amber-400/60 text-amber-200 text-[0.6875rem] font-black"
                      >
                        Logro: {ach.title} (+{ach.xpReward} XP)
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {summary.bestShot && (
              <div className="bg-slate-900/95 p-4 rounded-2xl comic-border flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-slate-950 border border-amber-400/60 flex items-center justify-center shrink-0">
                  <WeaponSpriteIcon
                    weaponId={summary.bestShot.weaponId}
                    fallbackGlyph={getWeaponById(summary.bestShot.weaponId).iconGlyph}
                    size={34}
                    className="w-8 h-8"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="inline-flex items-center gap-1 text-[0.6875rem] font-black uppercase text-amber-300">
                    <Crosshair className="w-3.5 h-3.5" aria-hidden="true" /> Disparo de la Partida (Turno {summary.bestShot.turn})
                  </span>
                  <p className="text-sm font-black text-white truncate">
                    <span style={{ color: summary.bestShot.teamColor }}>{summary.bestShot.wormName}</span>{' '}
                    con {getWeaponById(summary.bestShot.weaponId).name}
                  </p>
                  <p className="text-xs font-bold text-slate-300">
                    {summary.bestShot.damage} HP de impacto
                    {summary.bestShot.kills > 0 ? ` · ${summary.bestShot.kills} KO` : ''} · Potencia{' '}
                    {Math.round(summary.bestShot.power * 100)}%
                  </p>
                </div>
                {shotReplay && !inOnlineMatch && (
                  <button
                    type="button"
                    onClick={() => setReplayOpen(true)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-b from-red-400 to-red-600 hover:from-red-300 hover:to-red-500 text-white font-black text-xs comic-border-sm cursor-pointer"
                    title="Ver la repetición del mejor disparo"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" aria-hidden="true" /> Ver repetición
                  </button>
                )}
              </div>
            )}
            {replayOpen && shotReplay && summary.bestShot && (
              <Suspense fallback={null}>
                <ShotReplayModal
                  replay={shotReplay}
                  title={`${summary.bestShot.wormName} · ${getWeaponById(summary.bestShot.weaponId).name} · ${summary.bestShot.damage} HP`}
                  onClose={() => setReplayOpen(false)}
                />
              </Suspense>
            )}
          </div>
        )}

        {/* Animated Ranked ELO Progress Banner */}
        {inOnlineMatch && myRankingDelta && eloProgress && (
          <div className="max-w-xl mx-auto bg-slate-900/95 p-4 rounded-2xl comic-border space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[0.6875rem] font-black uppercase text-slate-300 block">
                  Ranking Oficial Ranked · {myRankingDelta.mode.toUpperCase()}
                </span>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="text-2xl font-black text-white tabular-nums">
                    {myRankingDelta.eloBefore} → {myRankingDelta.eloAfter} ELO
                  </span>
                  <span
                    className={`text-sm font-black px-2 py-0.5 rounded-lg ${
                      myRankingDelta.eloDelta >= 0
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {myRankingDelta.eloDelta >= 0
                      ? `+${myRankingDelta.eloDelta}`
                      : myRankingDelta.eloDelta}{' '}
                    ELO
                  </span>
                </div>
              </div>
              <span
                className="px-3.5 py-1.5 rounded-xl bg-slate-950 border-2 text-sm font-black"
                style={{
                  borderColor: myRankingDelta.tier.color,
                  color: myRankingDelta.tier.color,
                }}
              >
                Liga {myRankingDelta.tier.label}
              </span>
            </div>

            {/* Animated progress bar toward next tier */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[0.6875rem] font-bold text-slate-300">
                <span>Progreso de rango</span>
                <span>
                  {eloProgress.nextTier
                    ? `Faltan ${eloProgress.remaining} ELO para ${eloProgress.nextTier.label}`
                    : '¡Rango máximo alcanzado!'}
                </span>
              </div>
              <div className="h-3.5 w-full rounded-full bg-slate-800 border-2 border-black overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-1000 ease-out"
                  style={{
                    width: `${skipAnim || eloBarAnimated ? eloProgress.pctAfter : eloProgress.pctBefore}%`,
                    backgroundColor: myRankingDelta.tier.color,
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* HP Per Turn Line Chart */}
        {summary.hpTimeline && summary.hpTimeline.length >= 2 && (
          <div className="bg-slate-900/95 p-4 rounded-2xl comic-border space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-black uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                <TrendingDown className="w-4 h-4" aria-hidden="true" /> {tr('victory.hpChart', language)}
              </h2>
              <div className="flex flex-wrap gap-3 text-[0.6875rem] font-black">
                {summary.teamStats.map((t) => (
                  <span key={t.teamId} className="inline-flex items-center gap-1.5" style={{ color: t.color }}>
                    <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: t.color }} />
                    {t.teamName}
                  </span>
                ))}
              </div>
            </div>
            {(() => {
              const pts = summary.hpTimeline;
              const maxHp = Math.max(
                100,
                ...pts.flatMap((p) => Object.values(p.teamHps)),
              );
              const W = 640;
              const H = 150;
              const padL = 34;
              const padR = 14;
              const padT = 12;
              const padB = 22;
              const innerW = W - padL - padR;
              const innerH = H - padT - padB;
              return (
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-36 sm:h-40 overflow-visible">
                  {[0, 0.5, 1].map((frac) => {
                    const y = padT + innerH * (1 - frac);
                    return (
                      <g key={frac}>
                        <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="rgba(148,163,184,0.2)" strokeDasharray="4 4" />
                        <text x={padL - 6} y={y + 3} textAnchor="end" fill="#94A3B8" fontSize="9" fontWeight="700">
                          {Math.round(maxHp * frac)}
                        </text>
                      </g>
                    );
                  })}
                  {summary.teamStats.map((team) => {
                    const poly = pts
                      .map((p, idx) => {
                        const x = padL + (idx / Math.max(1, pts.length - 1)) * innerW;
                        const hp = p.teamHps[team.teamId] ?? 0;
                        const y = padT + innerH * (1 - Math.min(1, hp / maxHp));
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ');
                    return (
                      <polyline
                        key={team.teamId}
                        fill="none"
                        stroke={team.color}
                        strokeWidth={3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={poly}
                      />
                    );
                  })}
                  <text x={padL} y={H - 4} fill="#94A3B8" fontSize="9" fontWeight="700">
                    T{pts[0].turn}
                  </text>
                  <text x={W - padR} y={H - 4} textAnchor="end" fill="#94A3B8" fontSize="9" fontWeight="700">
                    T{pts[pts.length - 1].turn}
                  </text>
                </svg>
              );
            })()}
          </div>
        )}

        {/* Worms-Style Post-Match Awards */}
        <div>
          <h2 className="text-sm font-black uppercase tracking-wider text-amber-300 mb-2.5 flex items-center gap-2">
            <Award className="w-4 h-4" aria-hidden="true" /> Premios del Combate
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {summary.awards.map((a) => (
              <div
                key={a.title}
                className="bg-slate-900/90 p-3.5 rounded-2xl comic-border flex flex-col justify-between"
              >
                <div>
                  <span className="text-xs font-black uppercase text-amber-300 block">
                    {a.title}
                  </span>
                  <span className="text-[0.6875rem] text-slate-300 block mt-0.5">
                    {a.subtitle}
                  </span>
                </div>
                <div className="mt-3 pt-2 border-t border-slate-800 flex items-center justify-between gap-2">
                  <span
                    className="font-black text-sm truncate"
                    style={{ color: a.teamColor }}
                  >
                    {a.winnerName}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-xs font-black text-white shrink-0">
                    {a.valueLabel}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Team stats (button to expand, filter players / CPU) */}
        <MatchStatsPanel summary={summary} config={activeMatchConfig} localPlayerId={inOnlineMatch ? playerId : undefined} />

      </div>
      </div>
      <footer className="results-actions flex flex-wrap items-center justify-center gap-3">
          {inOnlineMatch && lobby ? (
            <>
              <button
                type="button"
                disabled={hasVotedRematch}
                onClick={voteRematch}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-emerald-800 disabled:text-emerald-200 text-slate-950 font-black text-base comic-border cursor-pointer"
              >
                <RotateCcw className="w-5 h-5" aria-hidden="true" />
                {hasVotedRematch
                  ? `Esperando revancha (${lobby.rematchVotes.length}/${connectedCount})`
                  : `Votar Revancha (${lobby.rematchVotes.length}/${connectedCount})`}
              </button>

              {lobby.isMatchedRoom && (
                <button
                  type="button"
                  disabled={hasVotedStay}
                  onClick={voteStayAsTeam}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-sky-400 hover:bg-sky-300 disabled:bg-sky-900 disabled:text-sky-200 text-slate-950 font-black text-base comic-border cursor-pointer"
                >
                  <UserPlus className="w-5 h-5" aria-hidden="true" />
                  {hasVotedStay
                    ? `Siguiendo con el grupo (${stayCount})...`
                    : `Seguir con este grupo${stayCount > 0 ? ` (${stayCount})` : ''}`}
                </button>
              )}

              {isOnlineHost && (
                <button
                  type="button"
                  onClick={returnToLobby}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-base comic-border cursor-pointer"
                >
                  <Users className="w-5 h-5" aria-hidden="true" /> Volver a la Sala
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  await leaveOnlineSession();
                  returnToMenu();
                }}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-extrabold text-base comic-border cursor-pointer"
              >
                <Home className="w-5 h-5" aria-hidden="true" /> Salir del Online
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={rematch}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-base comic-border cursor-pointer transition-transform hover:scale-[1.02] active:scale-[0.98]"
              >
                <RotateCcw className="w-5 h-5" aria-hidden="true" /> {tr('victory.playAnother', language)}
              </button>
              <button
                type="button"
                onClick={() => setScreen('setup')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-base comic-border cursor-pointer transition-transform hover:scale-[1.02] active:scale-[0.98]"
              >
                <Sliders className="w-5 h-5" aria-hidden="true" /> {tr('victory.changeSetup', language)}
              </button>
              <button
                type="button"
                onClick={returnToMenu}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-extrabold text-base comic-border cursor-pointer transition-transform hover:scale-[1.02] active:scale-[0.98]"
              >
                <Home className="w-5 h-5" aria-hidden="true" /> {tr('victory.mainMenu', language)}
              </button>
            </>
          )}
      </footer>
    </div>
  );
}
