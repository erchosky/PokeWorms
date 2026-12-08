import { PresenceStatus } from '../../../net/protocol';

export const PRESENCE_META: Record<
  PresenceStatus,
  { label: string; dot: string; text: string }
> = {
  in_match: { label: 'En combate', dot: 'bg-rose-400', text: 'text-rose-300' },
  in_lobby: { label: 'En sala', dot: 'bg-amber-400', text: 'text-amber-300' },
  in_party: { label: 'En grupo', dot: 'bg-fuchsia-400', text: 'text-fuchsia-300' },
  online: { label: 'En línea', dot: 'bg-emerald-400', text: 'text-emerald-300' },
  offline: { label: 'Desconectado', dot: 'bg-slate-500', text: 'text-slate-300' },
};
