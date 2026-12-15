import { memo, useMemo, useSyncExternalStore } from 'react';
import { BookOpen, Cloud, CloudOff, Loader2, Sparkles, Swords, Trophy } from 'lucide-react';
import { POKEMON_SKINS, PokemonSkinId, getSkinById } from '../../data/pokemonSkins';
import {
  ACHIEVEMENTS,
  computeLevelFromXp,
  getMasteryTier,
  getTrainerTitle,
  getUnlockedOfflineSkins,
  isShinyUnlocked,
} from '../../data/progression';
import { storyOverview } from '../../data/story/storyProgress';
import { STORY_EXCLUSIVE_SKINS, STORY_GUARDIANS } from '../../data/storyGuardians';
import { STORY_FOSSILS } from '../../data/story/storyFossils';
import { loadFoundFossils } from '../../data/story/storyFossilSave';
import { getFossilsVersion, subscribeFossils } from '../../store/storyGuardianSync';
import { RANK_TIERS, getRankTierForElo } from '../../net/protocol';
import { getCloudSyncStatus, subscribeCloudSync } from '../../net/cloudSync';
import { getPublicAssetUrl } from '../../renderer/AssetLoader';
import { useGameStore } from '../../store/useGameStore';
import { useOnlineStore } from '../../store/useOnlineStore';
import { GloomwormPortrait } from '../GloomwormPortrait';

const wormSrc = (id: string) => getPublicAssetUrl(`sprites/worms/${id}.webp`);
const num = (n: number | undefined) => (n ?? 0).toLocaleString('es-ES');

/**
 * The trainer as the game knows them: level, story run, guardians, collection, favourite
 * Poké-Worms, career and ranked badges. Every number comes from the real saves (trainer profile,
 * story save, online account), nothing is decorative.
 */
export const TrainerCard = memo(function TrainerCard({ hideIdentity = false }: { hideIdentity?: boolean } = {}) {
  const profile = useGameStore((s) => s.trainerProfile);
  const story = useGameStore((s) => s.storyProgress);
  const account = useOnlineStore((s) => s.account);
  const playerName = useOnlineStore((s) => s.playerName);
  const playerSkinId = useOnlineStore((s) => s.playerSkinId);
  const cloud = useSyncExternalStore(subscribeCloudSync, getCloudSyncStatus, getCloudSyncStatus);

  const lv = useMemo(() => computeLevelFromXp(profile.xp), [profile.xp]);
  const overview = useMemo(() => storyOverview(story), [story]);
  const beaten = useMemo(() => new Set(story.recruits), [story.recruits]);
  const unlocked = useMemo(() => getUnlockedOfflineSkins(profile), [profile]);
  const shinies = useMemo(
    () => POKEMON_SKINS.filter((s) => isShinyUnlocked(profile, s.id)).length,
    [profile],
  );
  const achievementsDone = useMemo(() => {
    const achievements = new Set(profile.unlockedAchievements);
    let n = 0;
    for (const { id } of ACHIEVEMENTS) if (achievements.has(id)) n++;
    return n;
  }, [profile.unlockedAchievements]);
  const creatureMastery = profile.creatureMastery;
  const { masteryGold, favourites } = useMemo(() => {
    const masteryEntries = Object.entries(creatureMastery ?? {});
    let gold = 0;
    const favs: { id: PokemonSkinId; e: NonNullable<typeof creatureMastery>[PokemonSkinId]; score: number }[] = [];
    for (const [id, e] of masteryEntries) {
      if (!e) continue;
      const tierInfo = getMasteryTier(e);
      if (tierInfo.tier === 'gold') gold++;
      if (e.matches > 0 && POKEMON_SKINS.some((s) => s.id === id)) {
        favs.push({ id: id as PokemonSkinId, e, score: tierInfo.score });
      }
    }
    favs.sort((a, b) => b.score - a.score);
    return { masteryGold: gold, favourites: favs.slice(0, 3) };
  }, [creatureMastery]);
  const avatar = account?.skinId ?? playerSkinId;
  const name = account?.displayName ?? playerName;
  const winRate = profile.matchesPlayed > 0 ? Math.round((profile.matchesWon / profile.matchesPlayed) * 100) : 0;

  return (
    <div className="space-y-3">
      {/* Who */}
      <section className="trainer-identity flex items-center gap-3 p-3 rounded-2xl border border-sky-300/40">
        {!hideIdentity && <img src={wormSrc(avatar)} alt="" className="w-16 h-16 object-contain -scale-x-100 shrink-0" />}
        <div className="flex-1 min-w-0">
          {!hideIdentity && <p className="text-lg font-black text-white truncate leading-tight">{name}</p>}
          <p className="flex flex-wrap justify-between gap-x-2 text-xs font-bold text-amber-300">
            <span>Nivel {lv.level} · {getTrainerTitle(lv.level)}</span>
            <span className="text-sky-100 tabular-nums">{lv.currentLevelXp} / {lv.nextLevelXp} XP</span>
          </p>
          <div className="mt-1 h-1.5 rounded-full bg-slate-800 overflow-hidden" aria-hidden="true">
            <div className="h-full bg-gradient-to-r from-amber-400 to-emerald-400" style={{ width: `${Math.round(lv.progressRatio * 100)}%` }} />
          </div>
          <CloudLine signedIn={Boolean(account)} state={cloud.state} />
        </div>
      </section>

      {/* Story */}
      <section className="p-3 rounded-2xl bg-slate-900/90 border border-slate-700 space-y-2">
        <h3 className="flex items-center justify-between gap-2 text-xs font-black uppercase tracking-wider text-lime-300">
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="w-4 h-4" aria-hidden="true" /> El Juego de Gloomworm
          </span>
          <span className="text-slate-300 normal-case tracking-normal">{overview.percentLabel} %</span>
        </h3>
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Capítulos" value={`${overview.chaptersBeaten}/${STORY_GUARDIANS.length}`} />
          <Stat label="Estrellas" value={`${overview.stars}/${overview.maxStars}`} />
          <Stat label="Dominados" value={String(overview.chaptersMastered)} />
        </div>
        <p className="text-[0.6875rem] font-bold text-slate-400">Guardianes vencidos: se desbloquean en todo el juego.</p>
        <ul className="grid grid-cols-5 sm:grid-cols-10 gap-1" aria-label="Guardianes de la historia">
          {STORY_GUARDIANS.map((g) => {
            const got = beaten.has(g.skinId);
            const exclusive = STORY_EXCLUSIVE_SKINS.includes(g.skinId);
            const skinName = getSkinById(g.skinId).name;
            return (
              <li
                key={g.chapter}
                title={got ? `${skinName} · capítulo ${g.chapter}` : `Capítulo ${g.chapter}: ${g.title}${exclusive ? ' (solo en la historia)' : ''}`}
                className={`relative aspect-square min-w-0 rounded-lg flex items-center justify-center border ${
                  got ? 'bg-lime-400/15 border-lime-400/60' : exclusive ? 'bg-slate-800 border-fuchsia-400/50' : 'bg-slate-800 border-slate-700'
                }`}
              >
                <img
                  src={wormSrc(g.skinId)}
                  alt={got ? skinName : `Guardián del capítulo ${g.chapter}, sin vencer`}
                  className={`w-full h-full object-contain p-0.5 ${got ? '' : 'brightness-0 opacity-40'}`}
                  loading="lazy"
                />
                {!got && (
                  <span className="absolute inset-0 flex items-center justify-center text-[0.625rem] font-black text-slate-300">
                    {g.chapter}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Gloomworm's archive: pages from the fossils dug up in the story */}
      <FossilArchive />

      {/* Collection + favourites */}
      <section className="p-3 rounded-2xl bg-slate-900/90 border border-slate-700 space-y-2">
        <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
          <Sparkles className="w-4 h-4" aria-hidden="true" /> Colección
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          <Stat label="Poké-Worms" value={`${unlocked.size}/${POKEMON_SKINS.length}`} />
          <Stat label="Variocolor" value={String(shinies)} />
          <Stat label="Logros" value={`${achievementsDone}/${ACHIEVEMENTS.length}`} />
          <Stat label="Maestría oro" value={String(masteryGold)} />
        </div>
        {favourites.length > 0 && (
          <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {favourites.map((f) => (
              <li key={f.id} className="flex items-center gap-2 p-1.5 rounded-xl bg-slate-800/80">
                <img src={wormSrc(f.id)} alt="" className="w-10 h-10 object-contain -scale-x-100 shrink-0" />
                <span className="min-w-0 text-[0.6875rem] font-bold text-slate-300 leading-tight">
                  <span className="block text-xs font-black text-white truncate">{getSkinById(f.id).name}</span>
                  {getMasteryTier(f.e).labelEs}
                  <span className="block">
                    {num(f.e.matches)} partidas · {num(f.e.kos)} KO
                    {f.e.bestShot ? ` · récord ${num(f.e.bestShot)}` : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Career */}
      <section className="p-3 rounded-2xl bg-slate-900/90 border border-slate-700 space-y-2">
        <h3 className="text-xs font-black uppercase tracking-wider text-sky-300 inline-flex items-center gap-1.5">
          <Swords className="w-4 h-4" aria-hidden="true" /> Trayectoria
        </h3>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
          <Stat label="Partidas" value={num(profile.matchesPlayed)} />
          <Stat label="Victorias" value={`${num(profile.matchesWon)} · ${winRate} %`} />
          <Stat label="KOs" value={num(profile.totalKos)} />
          <Stat label="Súper eficaces" value={num(profile.totalSuperEffective)} />
          <Stat label="Al agua" value={num(profile.totalDrownings)} />
          <Stat label="Retos diarios" value={num(profile.dailyWins)} />
        </div>
      </section>

      {/* Ranked */}
      {account && (
        <section className="p-3 rounded-2xl bg-slate-900/90 border border-slate-700 space-y-2">
          <h3 className="text-xs font-black uppercase tracking-wider text-rose-300 inline-flex items-center gap-1.5">
            <Trophy className="w-4 h-4" aria-hidden="true" /> Clasificatoria
          </h3>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['1 vs 1', account.stats1v1],
                ['4 vs 4', account.stats4v4],
              ] as const
            ).map(([label, st]) => {
              const tier = getRankTierForElo(st.elo);
              const games = st.wins + st.losses + st.draws;
              return (
                <span
                  key={label}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-950 border-2 text-xs font-black"
                  style={{ borderColor: tier.color, color: tier.color }}
                >
                  {label} · {games > 0 ? `${tier.label} · ${st.elo}` : 'sin jugar'}
                </span>
              );
            })}
          </div>
          {cloud.seasons.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5" aria-label="Insignias de temporada">
              {cloud.seasons.map((s) => {
                const tier = RANK_TIERS.find((t) => t.id === s.tierId) ?? RANK_TIERS[0];
                return (
                  <li
                    key={`${s.seasonId}-${s.mode}`}
                    className="px-2 py-0.5 rounded-lg text-[0.6875rem] font-black border bg-slate-950"
                    style={{ borderColor: tier.color, color: tier.color }}
                    title={`Terminaste la temporada ${s.seasonId} en ${tier.label} (${s.elo} ELO)`}
                  >
                    🏅 {s.seasonId} · {s.mode} · {tier.label}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-[0.6875rem] font-bold text-slate-400">
              Al cerrar cada temporada, tu rango (Plata o más) queda aquí como insignia permanente y se ve junto a tu nombre en las partidas online.
            </p>
          )}
        </section>
      )}
    </div>
  );
});

function FossilArchive() {
  useSyncExternalStore(subscribeFossils, getFossilsVersion, getFossilsVersion);
  const found = new Set(loadFoundFossils());
  const archiveMood =
    found.size >= STORY_FOSSILS.length ? 'psychedelic' : found.size > 0 ? 'chill' : 'zoned';
  return (
    <details className="p-3 rounded-2xl bg-slate-900/90 border border-slate-700 space-y-2">
      <summary className="cursor-pointer flex items-center justify-between gap-2 text-xs font-black uppercase tracking-wider text-yellow-200">
        <span className="inline-flex items-center gap-2">
          <span className="rounded-lg border border-lime-700/60 bg-[#0b0f0a] overflow-hidden shrink-0">
            <GloomwormPortrait mood={archiveMood} size={28} />
          </span>
          🦴 Archivo de Gloomworm
        </span>
        <span className="text-slate-300 normal-case tracking-normal">
          {found.size}/{STORY_FOSSILS.length} páginas ▾
        </span>
      </summary>
      <p className="text-[0.6875rem] font-bold text-slate-400">
        Cada capítulo esconde un fósil en su segundo nivel. Vuela la roca donde destella para leer su pasado.
      </p>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {STORY_FOSSILS.map((f) =>
          found.has(f.id) ? (
            <li key={f.id}>
              <details className="rounded-xl bg-yellow-400/10 border border-yellow-300/40 px-2.5 py-1.5">
                <summary className="cursor-pointer text-xs font-black text-yellow-100">
                  {f.chapter}. {f.title}
                </summary>
                <p className="mt-1 text-[0.75rem] font-semibold leading-snug text-slate-200">{f.lore}</p>
              </details>
            </li>
          ) : (
            <li key={f.id} className="rounded-xl bg-slate-800/70 border border-slate-700 px-2.5 py-1.5 text-xs font-bold text-slate-400">
              {f.chapter}. Página sin desenterrar · nivel {f.levelId}
            </li>
          ),
        )}
      </ul>
    </details>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-1.5 rounded-xl bg-slate-800/80 min-w-0">
      <p className="text-sm font-black text-white tabular-nums truncate">{value}</p>
      <p className="text-[0.625rem] font-bold text-slate-400 truncate">{label}</p>
    </div>
  );
}

function CloudLine({ signedIn, state }: { signedIn: boolean; state: string }) {
  if (!signedIn) {
    return (
      <p className="mt-1 text-[0.6875rem] font-bold text-slate-400 inline-flex items-center gap-1">
        <CloudOff className="w-3.5 h-3.5" aria-hidden="true" /> Solo en este dispositivo. Inicia sesión para guardarlo en tu cuenta.
      </p>
    );
  }
  if (state === 'syncing') {
    return (
      <p className="mt-1 text-[0.6875rem] font-bold text-sky-300 inline-flex items-center gap-1">
        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Guardando en tu cuenta…
      </p>
    );
  }
  if (state === 'error') {
    return (
      <p className="mt-1 text-[0.6875rem] font-bold text-amber-300 inline-flex items-center gap-1">
        <CloudOff className="w-3.5 h-3.5" aria-hidden="true" /> Sin conexión: se guardará al volver.
      </p>
    );
  }
  return (
    <p className="mt-1 text-[0.6875rem] font-bold text-emerald-300 inline-flex items-center gap-1">
      <Cloud className="w-3.5 h-3.5" aria-hidden="true" /> Guardado en tu cuenta: historia, nivel, logros y colección.
    </p>
  );
}
