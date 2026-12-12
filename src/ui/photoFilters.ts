import type { PhotoFilterId } from '../renderer/CanvasRenderer';

export const PHOTO_FILTERS: { id: PhotoFilterId; label: string }[] = [
  { id: 'none', label: 'Normal' },
  { id: 'comic', label: 'Cómic' },
  { id: 'retro', label: 'Retro GB' },
  { id: 'noir', label: 'Noir' },
  { id: 'sunset', label: 'Atardecer' },
];
