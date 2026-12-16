/**
 * Night QA fuzz for story mode: every level of the campaign played by the pseudo-human driver
 * (any weapon, cancels, walking) against the level's own CPU, several runs each. Reports
 * exceptions, stuck phases and levels that never reach victory or defeat.
 * Run: npx tsx tests/fuzz/storyFuzz.fuzz.ts [runsPerLevel]
 */
import '../../src/data/story/storyLevels';
import { buildStoryMatchConfig, chapterLevelIds, STORY_CHAPTERS } from '../../src/data/story/storyCampaign';
import type { StoryRosterMember } from '../../src/data/story/storyTypes';
import { GameEngine } from '../../src/engine/GameEngine';
import { PRNG } from '../../src/engine/PRNG';
import { FIXED_DT } from '../../src/engine/types';
import { driveHuman } from './matchFuzz.fuzz';

const runs = Number(process.argv[2] ?? 2);
const STARTERS: StoryRosterMember[] = [
  { skinId: 'charizorm', name: 'Charizorm', hpFrac: 1, wounded: false },
  { skinId: 'blastworm', name: 'Blastworm', hpFrac: 1, wounded: false },
  { skinId: 'venuworm', name: 'Venuworm', hpFrac: 1, wounded: false },
];
const MAX_STEPS = 60 * 60 * 30;

const ids = STORY_CHAPTERS.flatMap((c) => chapterLevelIds(c));
let bad = 0;
let total = 0;
const outcomes = { victory: 0, defeat: 0, none: 0 };
const t0 = Date.now();
for (const id of ids) {
  for (let r = 0; r < runs; r++) {
    total++;
    const cfg = { ...buildStoryMatchConfig(id, STARTERS, [], r % 2 === 1), seed: 1000 + r * 7919 };
    const issues: string[] = [];
    let eng: GameEngine;
    try {
      eng = new GameEngine(cfg, {});
    } catch (e) {
      console.log(`✗ ${id} run ${r}: ctor ${(e as Error).message}`);
      bad++;
      continue;
    }
    const rng = new PRNG(r * 31 + id.length);
    let phase = eng.turnMachine.phase;
    let since = 0;
    let step = 0;
    let outcome: string | null = null;
    for (; step < MAX_STEPS; step++) {
      try {
        driveHuman(eng, rng, step);
        eng.tick(FIXED_DT);
      } catch (e) {
        issues.push(`tick@${step} ${eng.turnMachine.phase}: ${(e as Error).stack?.split('\n').slice(0, 4).join(' | ')}`);
        break;
      }
      const tm = eng.turnMachine;
      if (tm.phase !== phase) {
        phase = tm.phase;
        since = step;
      } else if (step - since > 60 * 120 && phase !== 'PLAYER_CONTROL') {
        issues.push(`stuck in ${phase} for 120s (turn ${tm.turnCount})`);
        break;
      }
      if (tm.phase === 'MATCH_OVER') {
        outcome = eng.matchSummary ? 'over' : 'over-no-summary';
        break;
      }
      if (step % 60 === 0) {
        for (const w of eng.worms) {
          if (!Number.isFinite(w.x) || !Number.isFinite(w.y)) {
            issues.push(`worm ${w.id} non-finite position`);
            break;
          }
        }
      }
    }
    const storyOutcome = (eng.story as unknown as { outcome?: string | null } | undefined)?.outcome ?? null;
    if (storyOutcome === 'victory') outcomes.victory++;
    else if (storyOutcome === 'defeat') outcomes.defeat++;
    else outcomes.none++;
    if (!outcome && !issues.length) issues.push(`no end after ${Math.round(step / 3600)} min (turn ${eng.turnMachine.turnCount}, phase ${eng.turnMachine.phase})`);
    if (outcome === 'over-no-summary') issues.push('MATCH_OVER without summary');
    if (issues.length) {
      bad++;
      console.log(`✗ ${id} run ${r}${r % 2 ? ' (relajado)' : ''}\n   - ${issues.join('\n   - ')}`);
    }
  }
}
console.log(`\n${total - bad}/${total} clean · victorias ${outcomes.victory} · derrotas ${outcomes.defeat} · sin resultado ${outcomes.none} · ${((Date.now() - t0) / 1000).toFixed(1)}s`);
