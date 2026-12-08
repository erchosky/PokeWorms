export const OUTLINE = '#141416';

export const TEAM_SHAPES: readonly ('▲' | '●' | '■' | '◆')[] = ['▲', '●', '■', '◆'];

export type PhotoFilterId = 'none' | 'comic' | 'retro' | 'noir' | 'sunset';

// Static pre-allocated effectiveness hints (zero heap allocations per enemy per frame!)
export const EFF_HINTS = {
  superOff: { label: '×1.75 SÚPER', color: '#FACC15', highlight: false },
  superOn: { label: '×1.75 SÚPER', color: '#FACC15', highlight: true },
  weakOff: { label: '×0.6 POCO', color: '#94A3B8', highlight: false },
  weakOn: { label: '×0.6 POCO', color: '#94A3B8', highlight: true },
  immuneOff: { label: '×0.35 RESISTE', color: '#F87171', highlight: false },
  immuneOn: { label: '×0.35 RESISTE', color: '#F87171', highlight: true },
} as const;
