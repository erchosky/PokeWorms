import { loadStoryLevels } from '../data/story/storyCampaign';
import { lazyWithPreload } from './lazyWithPreload';
import { PauseModal } from './match/lazyMatchPanels';

export { PauseModal };

export const AchievementsModal = lazyWithPreload(() =>
  import('./AchievementsModal').then((m) => ({ default: m.AchievementsModal })),
);

export const MatchSetup = lazyWithPreload(() =>
  import('./MatchSetup').then((m) => ({ default: m.MatchSetup })),
);

export const OnlineHub = lazyWithPreload(() =>
  import('./OnlineHub').then((m) => ({ default: m.OnlineHub })),
);

export const VictoryScreen = lazyWithPreload(() =>
  import('./VictoryScreen').then((m) => ({ default: m.VictoryScreen })),
);

export const StoryScreen = lazyWithPreload(() =>
  import('./story/StoryScreen').then((m) => ({ default: m.StoryScreen })),
);

export const TypeChartModal = lazyWithPreload(() =>
  import('./TypeChartModal').then((m) => ({ default: m.TypeChartModal })),
);

export const ProfileModal = lazyWithPreload(() => import('./profile/ProfileModal'));

export function preloadStoryDestination(): void {
  void StoryScreen.preload();
  void loadStoryLevels().catch(() => undefined);
}

/**
 * Warms both OnlineHub and its network client chunk on multiplayer intent (hover / opening the
 * Multiplayer submenu) so the first tap inside OnlineHub doesn't stall on parsing the Colyseus SDK.
 */
export function preloadOnlineDestination(): void {
  void OnlineHub.preload();
  void import('../net/onlineClient').catch(() => undefined);
}

/**
 * Warms every destination reachable from the main menu so the first tap renders synchronously
 * (avoiding React 19's ~300 ms Suspense reveal throttle on lazy chunks).
 */
export function preloadMenuDestinations(): void {
  void TypeChartModal.preload();
  void AchievementsModal.preload();
  void PauseModal.preload();
  void ProfileModal.preload();
  void MatchSetup.preload();
  preloadStoryDestination();
  void OnlineHub.preload();
}
