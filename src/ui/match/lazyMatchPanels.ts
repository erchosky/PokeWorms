import { lazy } from 'react';

export const OnlineMatchOverlay = lazy(() =>
  import('../OnlineMatchOverlay').then((m) => ({ default: m.OnlineMatchOverlay })),
);

export const PauseModal = lazy(() =>
  import('../PauseModal').then((m) => ({ default: m.PauseModal })),
);

export const TutorialOverlay = lazy(() =>
  import('../TutorialOverlay').then((m) => ({ default: m.TutorialOverlay })),
);

export const WeaponArsenal = lazy(() =>
  import('../WeaponArsenal').then((m) => ({ default: m.WeaponArsenal })),
);
