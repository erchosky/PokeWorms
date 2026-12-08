import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Activity, BarChart3, KeyRound, LogOut, RefreshCw, Shield, Users } from 'lucide-react';
import { getSkinById, PokemonSkinId } from '../data/pokemonSkins';
import { getWeaponById, WeaponId } from '../data/weapons';
import { getDefaultServerUrl } from '../net/onlineStorage';

/**
 * Owner-only admin panel (open the game with `?admin` in the URL).
 * Every call needs the server's ADMIN_API_KEY; it is kept only for this browser tab.
 */

const KEY_STORAGE = 'pokeworms_admin_key_session';

interface PlayerRow {
  username: string;
  displayName: string;
  createdAt: number;
  lastSeenAt: number;
  matchesPlayed: number;
  totalKos: number;
  elo1v1: number;
  elo4v4: number;
  hasRecoveryCode: boolean;
  offlineMatches: number;
}

interface ActivityRow {
  username: string;
  displayName: string;
  kind: string;
  detail: Record<string, unknown>;
  at: number;
}

interface TelemetryResponse {
  balance: {
    matchesReported: number;
    weapons: Record<string, { shots: number; totalDamage: number; kos: number }>;
    skins: Record<string, { picks: number; wins: number; kos: number }>;
  };
  clientErrors: { ts: number; kind: string; message: string; source?: string }[];
}

type Tab = 'activity' | 'players' | 'recovery' | 'telemetry';

function loadKey(): string {
  try {
    return sessionStorage.getItem(KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

function fmtDate(ms: number): string {
  return new Date(ms).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
}

const KIND_LABEL: Record<string, string> = {
  offline_match: 'Partida offline',
  online_1v1: 'Online 1v1',
  online_4v4: 'Online 4v4',
};

const MODE_LABEL: Record<string, string> = {
  vs_cpu: 'vs CPU',
  daily: 'Reto diario',
  local_multiplayer: 'Local (mismo dispositivo)',
};

export default function AdminPanel() {
  const [key, setKey] = useState(loadKey);
  const [keyDraft, setKeyDraft] = useState('');
  const [tab, setTab] = useState<Tab>('activity');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [activityFilter, setActivityFilter] = useState('');
  const [telemetry, setTelemetry] = useState<TelemetryResponse | null>(null);
  const [recoveryUser, setRecoveryUser] = useState('');
  const [recoveryResult, setRecoveryResult] = useState<{ username: string; recoveryCode: string } | null>(null);

  const base = getDefaultServerUrl().replace(/\/+$/, '');

  const api = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const res = await fetch(`${base}${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', 'X-Admin-Key': key, ...(init?.headers ?? {}) },
      });
      const body = (await res.json().catch(() => ({}))) as T & { error?: string };
      if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`);
      return body;
    },
    [base, key],
  );

  const refresh = useCallback(async () => {
    if (!key) return;
    setLoading(true);
    setError(null);
    try {
      if (tab === 'players' || tab === 'recovery') {
        setPlayers((await api<{ players: PlayerRow[] }>('/api/admin/players')).players);
      } else if (tab === 'activity') {
        const q = activityFilter.trim() ? `&username=${encodeURIComponent(activityFilter.trim())}` : '';
        setActivity((await api<{ activity: ActivityRow[] }>(`/api/admin/activity?limit=200${q}`)).activity);
      } else {
        setTelemetry(await api<TelemetryResponse>('/api/admin/telemetry'));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error de conexión');
    } finally {
      setLoading(false);
    }
  }, [api, key, tab, activityFilter]);

  useEffect(() => {
    // Reload when the tab or key changes (the activity filter has its own button)
    const id = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tab]);

  const login = (e: FormEvent) => {
    e.preventDefault();
    const k = keyDraft.trim();
    try {
      sessionStorage.setItem(KEY_STORAGE, k);
    } catch {
      // Kept in memory only
    }
    setKey(k);
    setKeyDraft('');
  };

  const logout = () => {
    try {
      sessionStorage.removeItem(KEY_STORAGE);
    } catch {
      // ignore
    }
    setKey('');
  };

  const issueRecovery = async (username: string) => {
    if (!username.trim()) return;
    if (!window.confirm(`¿Generar un código de recuperación NUEVO para «${username}»? El anterior dejará de funcionar.`)) return;
    setError(null);
    setRecoveryResult(null);
    try {
      setRecoveryResult(
        await api<{ username: string; recoveryCode: string }>('/api/admin/recovery-code', {
          method: 'POST',
          body: JSON.stringify({ username: username.trim() }),
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo generar el código');
    }
  };

  if (!key) {
    return (
      <div className="w-full h-full overflow-y-auto bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <form onSubmit={login} className="w-full max-w-sm bg-slate-900 rounded-2xl comic-border p-5 space-y-3">
          <h1 className="text-xl font-black text-amber-300 inline-flex items-center gap-2">
            <Shield className="w-5 h-5" aria-hidden="true" /> Panel de administración
          </h1>
          <p className="text-xs text-slate-400">
            Introduce la <b>ADMIN_API_KEY</b> configurada en tu servidor. Solo se guarda en esta pestaña.
          </p>
          <input
            type="password"
            autoComplete="off"
            value={keyDraft}
            onChange={(e) => setKeyDraft(e.target.value)}
            placeholder="Clave de administrador"
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm"
          />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black cursor-pointer">
            Entrar
          </button>
          <p className="text-[0.6875rem] text-slate-500">Servidor: {base || '(mismo origen)'}</p>
        </form>
      </div>
    );
  }

  return (
    <div className="w-full h-full overflow-y-auto bg-slate-950 text-slate-100 p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-black text-amber-300 inline-flex items-center gap-2">
            <Shield className="w-6 h-6" aria-hidden="true" /> PokéWorms · Admin
          </h1>
          <div className="flex gap-2">
            <button type="button" onClick={() => void refresh()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-black cursor-pointer">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Actualizar
            </button>
            <button type="button" onClick={logout} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-black cursor-pointer">
              <LogOut className="w-4 h-4" aria-hidden="true" /> Salir
            </button>
          </div>
        </header>

        <nav className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'activity', label: 'Actividad', icon: <Activity className="w-4 h-4" aria-hidden="true" /> },
              { id: 'players', label: 'Jugadores', icon: <Users className="w-4 h-4" aria-hidden="true" /> },
              { id: 'recovery', label: 'Recuperar cuenta', icon: <KeyRound className="w-4 h-4" aria-hidden="true" /> },
              { id: 'telemetry', label: 'Telemetría', icon: <BarChart3 className="w-4 h-4" aria-hidden="true" /> },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-black cursor-pointer ${
                tab === t.id ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </nav>

        {error && <p className="px-3 py-2 rounded-xl bg-rose-950 border border-rose-500 text-rose-200 text-sm font-bold">{error}</p>}

        {tab === 'activity' && (
          <section className="space-y-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void refresh();
              }}
              className="flex gap-2"
            >
              <input
                value={activityFilter}
                onChange={(e) => setActivityFilter(e.target.value)}
                placeholder="Filtrar por usuario (vacío = todos)"
                className="flex-1 max-w-xs px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm"
              />
              <button type="submit" className="px-3 py-2 rounded-xl bg-sky-500 text-slate-950 text-sm font-black cursor-pointer">
                Filtrar
              </button>
            </form>
            <p className="text-xs text-slate-500">
              Partidas offline de jugadores con cuenta registrada y todas sus partidas online. Las de invitados no se guardan.
            </p>
            <div className="overflow-x-auto rounded-2xl border border-slate-800">
              <table className="w-full text-sm">
                <thead className="bg-slate-900 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="px-3 py-2 text-left">Cuándo</th>
                    <th className="px-3 py-2 text-left">Jugador</th>
                    <th className="px-3 py-2 text-left">Tipo</th>
                    <th className="px-3 py-2 text-left">Resultado</th>
                    <th className="px-3 py-2 text-right">Daño</th>
                    <th className="px-3 py-2 text-right">KOs</th>
                    <th className="px-3 py-2 text-left">Equipo / detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {activity.map((a, i) => {
                    const d = a.detail as Record<string, unknown>;
                    const outcome = String(d.outcome ?? '');
                    const team = Array.isArray(d.team) ? (d.team as string[]) : [];
                    return (
                      <tr key={`${a.at}-${i}`}>
                        <td className="px-3 py-1.5 text-slate-400 whitespace-nowrap">{fmtDate(a.at)}</td>
                        <td className="px-3 py-1.5 font-black">{a.displayName} <span className="text-slate-500 font-normal">@{a.username}</span></td>
                        <td className="px-3 py-1.5">
                          {KIND_LABEL[a.kind] ?? a.kind}
                          {typeof d.mode === 'string' && <span className="text-slate-500"> · {MODE_LABEL[d.mode] ?? d.mode}</span>}
                        </td>
                        <td className={`px-3 py-1.5 font-black ${outcome === 'win' ? 'text-emerald-300' : outcome === 'loss' ? 'text-rose-300' : 'text-slate-300'}`}>
                          {outcome === 'win' ? 'Victoria' : outcome === 'loss' ? 'Derrota' : outcome === 'draw' ? 'Empate' : '—'}
                          {typeof d.eloDelta === 'number' && <span className="text-slate-400 font-bold"> ({d.eloDelta >= 0 ? '+' : ''}{d.eloDelta} ELO)</span>}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{String(d.damage ?? '—')}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{String(d.kos ?? '—')}</td>
                        <td className="px-3 py-1.5 text-xs text-slate-300">
                          {team.map((s) => getSkinById(s as PokemonSkinId)?.name ?? s).join(', ')}
                          {typeof d.turns === 'number' && <span className="text-slate-500"> · {d.turns} turnos</span>}
                          {typeof d.opponent === 'string' && d.opponent !== 'local' && <span className="text-slate-500"> · rival {d.opponent}</span>}
                        </td>
                      </tr>
                    );
                  })}
                  {activity.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-slate-500">Sin actividad todavía.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {(tab === 'players' || tab === 'recovery') && (
          <section className="space-y-3">
            {tab === 'recovery' && (
              <div className="rounded-2xl border border-amber-500/50 bg-amber-950/30 p-4 space-y-2">
                <h2 className="font-black text-amber-300">Recuperar la cuenta de un amigo</h2>
                <ol className="text-xs text-slate-300 list-decimal list-inside space-y-0.5">
                  <li>Comprueba que de verdad es él (por WhatsApp, en persona…).</li>
                  <li>Genera un código nuevo y envíaselo por privado.</li>
                  <li>En el juego: Multijugador → Online → pestaña Cuenta → Iniciar sesión → «¿Olvidaste tu contraseña?». Pone su usuario, el código y una contraseña nueva.</li>
                </ol>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void issueRecovery(recoveryUser);
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <input
                    value={recoveryUser}
                    onChange={(e) => setRecoveryUser(e.target.value)}
                    placeholder="Usuario"
                    className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm"
                  />
                  <button type="submit" className="px-3 py-2 rounded-xl bg-amber-400 text-slate-950 text-sm font-black cursor-pointer">
                    Generar código
                  </button>
                </form>
                {recoveryResult && (
                  <p className="text-sm">
                    Código para <b>@{recoveryResult.username}</b>:{' '}
                    <code className="px-2 py-1 rounded-lg bg-slate-950 text-emerald-300 font-black select-all">{recoveryResult.recoveryCode}</code>
                    <span className="block text-xs text-slate-400 mt-1">Solo se muestra ahora. Sirve una vez.</span>
                  </p>
                )}
              </div>
            )}
            <div className="overflow-x-auto rounded-2xl border border-slate-800">
              <table className="w-full text-sm">
                <thead className="bg-slate-900 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="px-3 py-2 text-left">Jugador</th>
                    <th className="px-3 py-2 text-left">Última vez</th>
                    <th className="px-3 py-2 text-left">Alta</th>
                    <th className="px-3 py-2 text-right">Online</th>
                    <th className="px-3 py-2 text-right">Offline</th>
                    <th className="px-3 py-2 text-right">KOs</th>
                    <th className="px-3 py-2 text-right">ELO 1v1 / 4v4</th>
                    {tab === 'recovery' && <th className="px-3 py-2" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {players.map((p) => (
                    <tr key={p.username}>
                      <td className="px-3 py-1.5 font-black">{p.displayName} <span className="text-slate-500 font-normal">@{p.username}</span></td>
                      <td className="px-3 py-1.5 text-slate-400 whitespace-nowrap">{fmtDate(p.lastSeenAt)}</td>
                      <td className="px-3 py-1.5 text-slate-400 whitespace-nowrap">{fmtDate(p.createdAt)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{p.matchesPlayed}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{p.offlineMatches}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{p.totalKos}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{p.elo1v1} / {p.elo4v4}</td>
                      {tab === 'recovery' && (
                        <td className="px-3 py-1.5 text-right">
                          <button type="button" onClick={() => void issueRecovery(p.username)} className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-xs font-black cursor-pointer">
                            Nuevo código
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === 'telemetry' && telemetry && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-800 p-3 space-y-2">
              <h2 className="font-black">Armas · {telemetry.balance.matchesReported} partidas</h2>
              <table className="w-full text-sm">
                <thead className="text-xs uppercase text-slate-400">
                  <tr><th className="text-left py-1">Arma</th><th className="text-right">Disparos</th><th className="text-right">Daño medio</th><th className="text-right">KOs</th></tr>
                </thead>
                <tbody>
                  {Object.entries(telemetry.balance.weapons).sort((a, b) => b[1].shots - a[1].shots).map(([wid, w]) => (
                    <tr key={wid} className="border-t border-slate-800">
                      <td className="py-1">{getWeaponById(wid as WeaponId)?.name ?? wid}</td>
                      <td className="text-right tabular-nums">{w.shots}</td>
                      <td className="text-right tabular-nums">{w.shots ? Math.round(w.totalDamage / w.shots) : 0}</td>
                      <td className="text-right tabular-nums">{w.kos}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="rounded-2xl border border-slate-800 p-3 space-y-2">
              <h2 className="font-black">Poké-Worms</h2>
              <table className="w-full text-sm">
                <thead className="text-xs uppercase text-slate-400">
                  <tr><th className="text-left py-1">Poké-Worm</th><th className="text-right">Elegido</th><th className="text-right">% victoria</th><th className="text-right">KOs</th></tr>
                </thead>
                <tbody>
                  {Object.entries(telemetry.balance.skins).sort((a, b) => b[1].picks - a[1].picks).map(([sid, s]) => (
                    <tr key={sid} className="border-t border-slate-800">
                      <td className="py-1">{getSkinById(sid as PokemonSkinId)?.name ?? sid}</td>
                      <td className="text-right tabular-nums">{s.picks}</td>
                      <td className="text-right tabular-nums">{s.picks ? Math.round((s.wins / s.picks) * 100) : 0}%</td>
                      <td className="text-right tabular-nums">{s.kos}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="lg:col-span-2 rounded-2xl border border-slate-800 p-3 space-y-2">
              <h2 className="font-black">Errores recientes del juego</h2>
              {telemetry.clientErrors.length === 0 ? (
                <p className="text-sm text-slate-500">Ninguno 🎉</p>
              ) : (
                <ul className="space-y-1 text-xs font-mono">
                  {[...telemetry.clientErrors].reverse().map((e, i) => (
                    <li key={i} className="text-slate-300"><span className="text-slate-500">{fmtDate(e.ts)}</span> [{e.kind}] {e.message}</li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
