import { useMemo, useState } from 'react';
import { Coins, Flag, Lightbulb, Play, ShieldHalf, Star } from 'lucide-react';
import { getSkinById } from '../../data/pokemonSkins';
import { getWeaponById } from '../../data/weapons';
import {
  availableBets,
  betTokens,
  getStoryChapter,
  getStoryLevel,
  TOKEN_XP,
} from '../../data/story/storyCampaign';
import { chapterNodeStates, getChapterRun } from '../../data/story/storyProgress';
import { levelStarLabels, objectiveLabel, rewardLabel } from '../../data/story/storyText';
import { fossilForLevel } from '../../data/story/storyFossils';
import { loadFoundFossils } from '../../data/story/storyFossilSave';
import { storyConsequences, storyMemoryLine } from '../../data/story/storyMemory';
import type { StoryBetId, StoryLevelId } from '../../data/story/storyTypes';
import { useGameStore } from '../../store/useGameStore';
import { autoFullscreenOnTouch } from '../fullscreen';
import { ModalDialog } from '../ModalDialog';
import { getPublicAssetUrl } from '../../renderer/AssetLoader';
import { GloomwormPortrait, moodForText } from '../GloomwormPortrait';

/** Gloomworm's rules card: shown before every story level (and with the hint after two defeats). */
export function StoryBriefing({ levelId, onClose }: { levelId: StoryLevelId; onClose: () => void }) {
  const progress = useGameStore((s) => s.storyProgress);
  const startStoryLevel = useGameStore((s) => s.startStoryLevel);
  const level = getStoryLevel(levelId);
  const chapter = getStoryChapter(level.chapter);
  const run = getChapterRun(progress, level.chapter);
  const state = chapter ? chapterNodeStates(chapter.steps, run)[levelId] : 'locked';
  const replay = state !== 'available' || run.finished;
  const roster = replay ? run.roster.map((m) => ({ ...m, hpFrac: 1, wounded: false })) : run.roster;
  const bets = useMemo(() => availableBets(level, roster), [level, roster]);
  const streak = progress.defeatStreak[levelId] ?? 0;
  const [picked, setPicked] = useState<StoryBetId[]>([]);
  const [relaxed, setRelaxed] = useState(false);
  const best = progress.bestStars[levelId] ?? [false, false, false];
  const starLabels = levelStarLabels(level);
  const reward = rewardLabel(level);
  const tokens = betTokens(picked);
  const profile = useGameStore((s) => s.trainerProfile);
  const foundFossils = useMemo(() => loadFoundFossils(), []);
  const memory = useMemo(
    () => storyMemoryLine(levelId, roster, { progress, profile, fossilsFound: foundFossils }),
    [levelId, roster, progress, profile, foundFossils],
  );
  const consequences = useMemo(() => storyConsequences(levelId, progress), [levelId, progress]);
  const fossil = fossilForLevel(levelId);
  const fossilFound = Boolean(fossil && foundFossils.includes(fossil.id));

  const briefingMood = useMemo(() => {
    if (streak >= 2) return streak % 2 === 0 ? 'cackle' : 'tired';
    if (level.boss) return 'wired';
    if (memory) return moodForText(memory, 'skeptical');
    return moodForText(level.intro.join(' '), level.chapter % 2 === 0 ? 'snack' : 'smug');
  }, [level, memory, streak]);

  const toggleBet = (id: StoryBetId) =>
    setPicked((cur) => (cur.includes(id) ? cur.filter((b) => b !== id) : [...cur, id]));

  return (
    <ModalDialog
      open
      onClose={onClose}
      title={`${level.code} · ${level.title}`}
      subtitle={level.tagline}
      panorama={level.biome}
      maxWidthClass="max-w-3xl"
      footer={(
        <div className="modal-actions flex items-center justify-end gap-2">
          <button type="button" className="story-btn story-btn-ghost" onClick={onClose}>Volver</button>
          <button
            type="button"
            autoFocus
            className="story-btn story-btn-primary text-lg short:text-base px-6"
            onClick={() => {
              autoFullscreenOnTouch();
              startStoryLevel(levelId, picked, relaxed);
            }}
          >
            <Play className="w-5 h-5 fill-current" aria-hidden="true" /> ¡A jugar!
          </button>
        </div>
      )}
    >
      <div className="flex flex-col gap-3 short:gap-2 text-slate-100">
        {/* Gloomworm's two lines */}
        <div className="flex items-start gap-3 p-2.5 short:p-1.5 rounded-2xl border-2 bg-[#0b0f0a]" style={{ borderColor: '#4d7c0f', boxShadow: '0 0 22px rgba(132,204,22,.2)' }}>
          <span className="shrink-0 rounded-xl border border-lime-700/70 overflow-hidden" style={{ background: 'radial-gradient(circle at 50% 35%, rgba(190,18,60,.35) 0%, rgba(10,12,9,.95) 70%)' }}>
            <span className="block short:hidden"><GloomwormPortrait mood={briefingMood} size={56} /></span>
            <span className="hidden short:block"><GloomwormPortrait mood={briefingMood} size={36} /></span>
          </span>
          <div className="min-w-0 space-y-1">
            <p className="text-[0.625rem] font-black uppercase tracking-[0.18em] text-lime-400">
              Gloomworm <span className="text-rose-400">· Maestro del Juego</span>
            </p>
            {level.intro.map((line) => (
              <p key={line} className="text-sm short:text-xs font-bold italic leading-snug text-lime-50">«{line}»</p>
            ))}
            {memory && (
              <p className="text-sm short:text-xs font-bold italic leading-snug text-amber-200">
                <span className="not-italic text-[0.625rem] font-black uppercase tracking-wider text-amber-400 mr-1">Se acuerda de ti</span>«{memory}»
              </p>
            )}
          </div>
        </div>

        {(consequences.length > 0 || fossil) && (
          <section className="p-2.5 short:p-1.5 rounded-xl bg-slate-800/70 border border-amber-500/40 space-y-1">
            {consequences.map((c) => (
              <p key={c.from + c.text} className="text-xs font-bold text-amber-100 leading-snug">
                <span className="font-black text-amber-300">Por tu desvío {c.from}:</span> {c.text}
              </p>
            ))}
            {fossil && (
              <p className="text-xs font-bold text-slate-200 leading-snug">
                <span className="font-black text-yellow-200">🦴 Archivo de Gloomworm:</span>{' '}
                {fossilFound
                  ? `ya desenterraste «${fossil.title}» aquí.`
                  : 'hay algo suyo enterrado en este nivel. Busca un destello en la roca y vuélala.'}
              </p>
            )}
          </section>
        )}

        <div className="grid sm:grid-cols-2 gap-3 short:gap-2">
          <section className="p-3 short:p-2 rounded-xl bg-slate-800/70 border border-slate-700">
            <h3 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-amber-300 mb-1.5">
              <Flag className="w-3.5 h-3.5" aria-hidden="true" /> Objetivo
            </h3>
            <ul className="space-y-1 text-sm short:text-xs font-bold">
              {level.objectives.map((o) => (
                <li key={o.kind} className="flex gap-1.5"><span className="text-lime-400">▸</span>{objectiveLabel(o, level)}</li>
              ))}
              {level.defeatIfCaptivesLost && (
                <li className="flex gap-1.5 text-rose-300"><span>✕</span>Pierdes si se ahogan todos los prisioneros</li>
              )}
              {level.defeatOnNoAmmo && (
                <li className="flex gap-1.5 text-rose-300"><span>✕</span>Pierdes si te quedas sin disparos</li>
              )}
              {level.roundLimit && (
                <li className="flex gap-1.5 text-rose-300"><span>✕</span>Tienes {level.roundLimit} rondas</li>
              )}
              {level.playerBanned && level.playerBanned.length > 0 && (
                <li className="flex gap-1.5 text-amber-300"><span>!</span>Gloomworm te confisca: {level.playerBanned.map((w) => getWeaponById(w).name).join(', ')}</li>
              )}
              {level.darkness ? (
                <li className="flex gap-1.5 text-violet-300"><span>!</span>Sala a oscuras: solo ves cerca de tus gusanos</li>
              ) : null}
              {level.gravity !== undefined && level.gravity !== 1 ? (
                <li className="flex gap-1.5 text-indigo-300">
                  <span>!</span>
                  {level.gravity < 1
                    ? `Sin peso: tus gusanos pesan un ${Math.round(level.gravity * 100)} % (saltos y empujones enormes)`
                    : `Gravedad aplastante: tus gusanos pesan un ${Math.round(level.gravity * 100)} %`}
                </li>
              ) : null}
            </ul>
            {reward && <p className="mt-2 text-xs font-black text-lime-300">Recompensa: {reward}</p>}
            {level.captives && level.captives.length > 0 && (
              <p className="mt-1 text-xs text-slate-300">
                Enjaulados: {level.captives.map((c) => c.name ?? getSkinById(c.skinId).name).join(' y ')}
              </p>
            )}
          </section>

          <section className="p-3 short:p-2 rounded-xl bg-slate-800/70 border border-slate-700">
            <h3 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-amber-300 mb-1.5">
              <Star className="w-3.5 h-3.5" aria-hidden="true" /> Estrellas
            </h3>
            <ul className="space-y-1 text-sm short:text-xs font-bold">
              {starLabels.map((label, i) => (
                <li key={label} className="flex items-center gap-1.5">
                  <span className={best[i] ? 'text-amber-300' : 'text-slate-500'} aria-label={best[i] ? 'conseguida' : 'pendiente'}>★</span>
                  <span className={relaxed && i === 2 ? 'line-through text-slate-500' : ''}>{label}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Team going in */}
        <section className="flex items-center gap-2 flex-wrap">
          <span className="text-[0.65rem] font-black uppercase tracking-widest text-slate-400">Entra tu equipo:</span>
          {roster.map((m) => {
            const pct = Math.round((m.wounded ? 0.35 : m.hpFrac) * 100);
            return (
              <span key={m.skinId} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-800 border border-slate-700 text-xs font-bold">
                <img alt="" className="w-8 h-8 object-contain -scale-x-100" src={getPublicAssetUrl(`sprites/worms/${m.skinId}.webp`)} />
                {m.name}
                <span className={pct > 60 ? 'text-emerald-300' : pct > 30 ? 'text-amber-300' : 'text-rose-300'}>{pct}%</span>
              </span>
            );
          })}
          {replay && (
            <span className="text-[0.65rem] font-bold text-sky-300">Repetición: vida completa, el capítulo no cambia.</span>
          )}
        </section>

        {/* Bets */}
        {bets.length > 0 && (
          <section className="p-3 short:p-2 rounded-xl border-2 border-dashed border-lime-700/60 bg-lime-950/30">
            <h3 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-lime-300 mb-1.5">
              <Coins className="w-3.5 h-3.5" aria-hidden="true" /> Apuestas de Gloomworm <span className="normal-case tracking-normal text-lime-200/60 font-bold">· en B y opcionales</span>
            </h3>
            <div className="flex flex-wrap gap-2">
              {bets.map((b) => {
                const on = picked.includes(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleBet(b.id)}
                    className={`text-left px-3 py-1.5 rounded-xl border-2 cursor-pointer transition-colors ${
                      on ? 'bg-lime-400 text-lime-950 border-lime-950' : 'bg-slate-900 border-slate-600 hover:border-lime-400'
                    }`}
                  >
                    <span className="block text-sm short:text-xs font-black">
                      {b.label} <span className={on ? 'text-lime-900' : 'text-lime-300'}>+{b.tokens} {b.tokens === 1 ? 'ficha' : 'fichas'}</span>
                    </span>
                    <span className={`block text-[0.68rem] font-bold ${on ? 'text-lime-900' : 'text-slate-400'}`}>{b.description}</span>
                  </button>
                );
              })}
            </div>
            {tokens > 0 && (
              <p className="mt-1.5 text-xs font-bold text-lime-200">
                Si ganas: +{tokens} {tokens === 1 ? 'ficha' : 'fichas'} (+{tokens * TOKEN_XP} XP de entrenador).
              </p>
            )}
          </section>
        )}

        {/* Help after two defeats in a row */}
        {streak >= 2 && (
          <section className="p-3 short:p-2 rounded-xl bg-sky-950/60 border border-sky-500/50 space-y-2">
            <p className="flex items-start gap-1.5 text-sm short:text-xs font-bold text-sky-100">
              <Lightbulb className="w-4 h-4 shrink-0 text-amber-300 mt-0.5" aria-hidden="true" />
              <span><b className="text-amber-300">Pista de Gloomworm:</b> {level.hint}</span>
            </p>
            {level.enemies && (
              <label className="flex items-center gap-2 text-sm short:text-xs font-bold cursor-pointer">
                <input type="checkbox" checked={relaxed} onChange={(e) => setRelaxed(e.target.checked)} className="w-4 h-4 accent-sky-400" />
                <ShieldHalf className="w-4 h-4 text-sky-300" aria-hidden="true" />
                Modo relajado: enemigos con un 25 % menos de vida (sin la tercera estrella)
              </label>
            )}
          </section>
        )}
      </div>
    </ModalDialog>
  );
}
