export function formatRoomCode(code: string): string {
  const clean = code.trim().toUpperCase();
  return clean.length >= 4 ? `PKW·${clean}` : clean;
}

export function formatMmSs(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function buildInviteUrl(kind: 'sala' | 'grupo', code: string): string {
  if (typeof window === 'undefined') return code;
  return `${window.location.origin}${window.location.pathname}?${kind}=${encodeURIComponent(code)}`;
}
