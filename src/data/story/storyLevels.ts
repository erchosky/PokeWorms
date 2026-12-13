import { CHAPTER_1_LEVELS } from './chapter1';
import { CHAPTER_2_LEVELS } from './chapter2';
import { CHAPTER_3_LEVELS } from './chapter3';
import { CHAPTER_4_LEVELS } from './chapter4';
import { CHAPTER_5_LEVELS } from './chapter5';
import { CHAPTER_6_LEVELS } from './chapter6';
import { CHAPTER_7_LEVELS } from './chapter7';
import { CHAPTER_8_LEVELS } from './chapter8';
import { CHAPTER_9_LEVELS } from './chapter9';
import { CHAPTER_10_LEVELS } from './chapter10';
import { CHAPTER_11_LEVELS } from './chapter11';
import { CHAPTER_12_LEVELS } from './chapter12';
import { CHAPTER_13_LEVELS } from './chapter13';
import { CHAPTER_14_LEVELS } from './chapter14';
import { CHAPTER_15_LEVELS } from './chapter15';
import { CHAPTER_16_LEVELS } from './chapter16';
import { CHAPTER_17_LEVELS } from './chapter17';
import { CHAPTER_18_LEVELS } from './chapter18';
import { CHAPTER_19_LEVELS } from './chapter19';
import { CHAPTER_20_LEVELS } from './chapter20';
import { registerStoryEngine } from '../../engine/game/storyHooks';
import { StoryRuntime } from '../../engine/story/StoryRuntime';
import { generateStoryTerrain } from '../../engine/story/storyTerrain';
import { registerStoryLevels } from './storyCampaign';
import type { StoryLevelDef } from './storyTypes';

/** Every hand-made story level, chapters 1–20 (lazy chunk, see loadStoryLevels; it also brings the story runtime). */
export const ALL_STORY_LEVELS: readonly StoryLevelDef[] = [
  ...CHAPTER_1_LEVELS,
  ...CHAPTER_2_LEVELS,
  ...CHAPTER_3_LEVELS,
  ...CHAPTER_4_LEVELS,
  ...CHAPTER_5_LEVELS,
  ...CHAPTER_6_LEVELS,
  ...CHAPTER_7_LEVELS,
  ...CHAPTER_8_LEVELS,
  ...CHAPTER_9_LEVELS,
  ...CHAPTER_10_LEVELS,
  ...CHAPTER_11_LEVELS,
  ...CHAPTER_12_LEVELS,
  ...CHAPTER_13_LEVELS,
  ...CHAPTER_14_LEVELS,
  ...CHAPTER_15_LEVELS,
  ...CHAPTER_16_LEVELS,
  ...CHAPTER_17_LEVELS,
  ...CHAPTER_18_LEVELS,
  ...CHAPTER_19_LEVELS,
  ...CHAPTER_20_LEVELS,
];

registerStoryEngine({ Runtime: StoryRuntime, generateTerrain: generateStoryTerrain });
registerStoryLevels(ALL_STORY_LEVELS);
