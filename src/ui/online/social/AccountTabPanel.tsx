import { classifyOnlineError } from '../OnlineErrorBanner';
import { TrainerCard } from '../../profile/TrainerCard';
import { FormEvent, useState } from 'react';
import { History, LogOut, Loader2 } from 'lucide-react';
import { POKEMON_SKINS } from '../../../data/pokemonSkins';
import { getRankTierForElo } from '../../../net/protocol';
import { isRememberSessionEnabled, setRememberSessionEnabled } from '../../../net/onlineStorage';
import { useOnlineStore } from '../../../store/useOnlineStore';
import { WormPreviewCanvas } from '../../WormPreviewCanvas';

/** Shows the one-time recovery code until the player confirms they saved it. */
export function RecoveryCodeNotice() {
  const code = useOnlineStore((s) => s.pendingRecoveryCode);
  const dismiss = useOnlineStore((s) => s.dismissRecoveryCode);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
  if (!code) return null;
  return (
    <div
      role="alert"
      className="max-w-lg mx-auto bg-amber-400/95 text-slate-950 p-4 rounded-2xl comic-border space-y-2"
    >
      <h3 className="text-sm font-black">🔑 Tu código de recuperación (guárdalo ahora)</h3>
      <p className="text-xs font-bold">
        Si olvidas la contraseña, con tu usuario y este código podrás poner una nueva. Solo se muestra
        esta vez: apúntalo o haz una captura.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="px-3 py-2 rounded-lg bg-slate-950 text-amber-300 font-black tracking-wider text-sm select-all">
          {code}
        </code>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopyState('copied');
            } catch {
              setCopyState('manual');
            }
          }}
          className="px-3 py-2 rounded-lg bg-slate-900 text-white font-black text-xs cursor-pointer"
        >
          {copyState === 'copied' ? '¡Copiado!' : copyState === 'manual' ? 'Selecciona el código para copiarlo' : 'Copiar'}
        </button>
        <button
          type="button"
          onClick={dismiss}
          className="px-3 py-2 rounded-lg bg-emerald-600 text-white font-black text-xs cursor-pointer"
        >
          Ya lo he guardado
        </button>
      </div>
    </div>
  );
}

export function AccountTabPanel({ initialMode = 'register' }: { initialMode?: 'login' | 'register' } = {}) {
  const account = useOnlineStore((s) => s.account);
  const recentMatches = useOnlineStore((s) => s.recentMatches);
  const busy = useOnlineStore((s) => s.busy);
  const playerName = useOnlineStore((s) => s.playerName);
  const registerAccount = useOnlineStore((s) => s.registerAccount);
  const loginAccount = useOnlineStore((s) => s.loginAccount);
  const logoutAccount = useOnlineStore((s) => s.logoutAccount);
  const logoutAllSessions = useOnlineStore((s) => s.logoutAllSessions);
  const deleteAccount = useOnlineStore((s) => s.deleteAccount);
  const [deletePw, setDeletePw] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const changePassword = useOnlineStore((s) => s.changePassword);
  const recoverAccount = useOnlineStore((s) => s.recoverAccount);
  const regenerateRecoveryCode = useOnlineStore((s) => s.regenerateRecoveryCode);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [rememberSession, setRememberSession] = useState(() => isRememberSessionEnabled());
  const [regenPw, setRegenPw] = useState('');

  const [mode, changeMode] = useState<'login' | 'register' | 'recover'>(initialMode);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState(playerName);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');

  const setMode = (next: typeof mode) => {
    if (busy || next === mode) return;
    setSubmitError(null);
    setPassword('');
    setRecoveryInput('');
    changeMode(next);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setSubmitError(null);
    setRememberSessionEnabled(rememberSession);
    if (mode === 'register') {
      await registerAccount(username, password, displayName);
    } else if (mode === 'recover') {
      if (await recoverAccount(username, recoveryInput, password)) {
        setRecoveryInput('');
        setPassword('');
      }
    } else {
      await loginAccount(username, password);
    }
    // Signed in: forget the typed password. This panel stays mounted, and after «Cerrar sesión»
    // the form showed it again to whoever used the device next.
    if (useOnlineStore.getState().account) setPassword('');
    // A native dialog sits above the global toast stack, so show the failure here too.
    setSubmitError(useOnlineStore.getState().error);
  };

  if (!account) {
    return (
      <div className="max-w-lg mx-auto bg-slate-900/90 p-6 rounded-2xl comic-border space-y-4">
        <div className="arcade-tabs flex gap-2">
          <button
            type="button"
            aria-pressed={mode === 'register'}
            onClick={() => setMode('register')}
            className={`flex-1 py-2.5 rounded-xl font-black text-xs cursor-pointer ${
              mode === 'register'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            Crear cuenta
          </button>
          <button
            type="button"
            aria-pressed={mode !== 'register'}
            onClick={() => setMode('login')}
            className={`flex-1 py-2.5 rounded-xl font-black text-xs cursor-pointer ${
              mode !== 'register'
                ? 'bg-sky-400 text-slate-950'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            Ya tengo cuenta
          </button>
        </div>

        <p className="text-xs font-bold text-slate-300 leading-snug">
          Con una cuenta, tu historia, nivel, logros y colección se guardan en el servidor y te siguen a
          cualquier dispositivo. Lo que ya has jugado en este se sube al entrar.
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-black text-slate-300">Usuario único</span>
            <input
              type="text"
              required
              minLength={3}
              maxLength={18}
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="ej. ash_kanto"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm font-bold text-white"
            />
          </label>

          {mode === 'register' && (
            <label className="block space-y-1">
              <span className="text-xs font-black text-slate-300">Apodo visible</span>
              <input
                type="text"
                maxLength={18}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Tu nombre en combate"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm font-bold text-white"
              />
            </label>
          )}

          {mode === 'recover' && (
            <label className="block space-y-1">
              <span className="text-xs font-black text-slate-300">Código de recuperación</span>
              <input
                type="text"
                required
                autoComplete="off"
                value={recoveryInput}
                onChange={(e) => setRecoveryInput(e.target.value)}
                placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm font-bold text-white tracking-wider"
              />
            </label>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-black text-slate-300">
              {mode === 'recover' ? 'Contraseña nueva' : 'Contraseña'}
            </span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres seguros"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm font-bold text-white"
            />
          </label>

          <label className="flex items-center gap-2 text-xs font-bold text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={rememberSession}
              onChange={(e) => setRememberSession(e.target.checked)}
              className="w-4 h-4 accent-emerald-500"
            />
            Mantener sesión iniciada en este dispositivo (no lo marques en ordenadores compartidos)
          </label>

          {submitError && (
            <p role="alert" className="rounded-lg border border-rose-400/60 bg-rose-950 p-2 text-sm font-bold text-rose-100">
              {classifyOnlineError(submitError, 'es').message}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm comic-border-sm cursor-pointer disabled:opacity-50"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {mode === 'register'
              ? 'Crear cuenta y activar el ranking'
              : mode === 'recover'
                ? 'Poner contraseña nueva'
                : 'Iniciar sesión'}
          </button>
          {mode !== 'register' && (
            <button
              type="button"
              onClick={() => setMode(mode === 'recover' ? 'login' : 'recover')}
              className="w-full text-xs font-bold text-sky-300 hover:text-sky-200 underline cursor-pointer"
            >
              {mode === 'recover' ? 'Volver a iniciar sesión' : '¿Olvidaste tu contraseña?'}
            </button>
          )}
        </form>
      </div>
    );
  }

  const tier1 = getRankTierForElo(account.stats1v1.elo);
  const tier4 = getRankTierForElo(account.stats4v4.elo);

  return (
    <div className="space-y-4">
      <div className="bg-slate-900/90 p-5 rounded-2xl comic-border flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-2xl bg-slate-800 border-2 border-amber-400 flex items-center justify-center">
            <WormPreviewCanvas skinId={account.skinId} size={70} celebrating />
          </div>
          <div>
            <h2 className="text-2xl font-black text-white">{account.displayName}</h2>
            <p className="text-xs font-bold text-slate-400">
              @{account.username} · Código amigo:{' '}
              <strong className="text-amber-300">{account.friendCode}</strong>
            </p>
            <p className="text-xs font-bold text-slate-300 mt-1">
              {POKEMON_SKINS.find((s) => s.id === account.skinId)?.name} ·{' '}
              {account.matchesPlayed} partidas · {account.totalKos} KOs ·{' '}
              {account.totalDamage.toLocaleString('es-ES')} daño total
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void logoutAllSessions()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-black text-xs border border-slate-600 cursor-pointer"
          >
            Cerrar todas las sesiones
          </button>
          <button
            type="button"
            onClick={() => void logoutAccount()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white font-black text-xs comic-border-sm cursor-pointer"
          >
            <LogOut className="w-4 h-4" /> Cerrar Sesión
          </button>
        </div>
      </div>

      <RecoveryCodeNotice />

      <TrainerCard hideIdentity />

      {/* ELO Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[
          { label: 'Ranking 1 vs 1', stats: account.stats1v1, tier: tier1 },
          { label: 'Ranking 4 vs 4', stats: account.stats4v4, tier: tier4 },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-slate-900/90 p-4 rounded-2xl comic-border flex items-center justify-between"
          >
            <div>
              <span className="text-xs font-black uppercase text-slate-400">{card.label}</span>
              <p className="text-3xl font-black text-white tabular-nums mt-0.5">
                {card.stats.elo}{' '}
                <span className="text-sm font-black" style={{ color: card.tier.color }}>
                  ELO
                </span>
              </p>
              <p className="text-xs font-bold text-slate-400 mt-1">
                <span className="text-emerald-400">{card.stats.wins}V</span> ·{' '}
                <span className="text-rose-400">{card.stats.losses}D</span> ·{' '}
                <span>{card.stats.draws}E</span>
              </p>
            </div>
            <div
              className="px-3.5 py-2 rounded-xl bg-slate-950 border-2 text-sm font-black"
              style={{ borderColor: card.tier.color, color: card.tier.color }}
            >
              {card.tier.label}
            </div>
          </div>
        ))}
      </div>

      {/* Recent Matches */}
      <div className="bg-slate-900/90 p-4 rounded-2xl comic-border space-y-2.5">
        <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
          <History className="w-4 h-4" /> Historial Reciente
        </h3>
        {recentMatches.length === 0 ? (
          <p className="text-xs font-bold text-slate-300 text-center p-4">
            Aún no has completado partidas clasificatorias con esta cuenta.
          </p>
        ) : (
          <div className="space-y-1.5">
            {recentMatches.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-800/80 text-xs font-bold"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded font-black text-[0.625rem] uppercase ${
                      m.outcome === 'win'
                        ? 'bg-emerald-500 text-slate-950'
                        : m.outcome === 'loss'
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-600 text-white'
                    }`}
                  >
                    {m.outcome === 'win' ? 'Victoria' : m.outcome === 'loss' ? 'Derrota' : 'Empate'}
                  </span>
                  <span className="text-amber-300 font-black">{m.mode.toUpperCase()}</span>
                  <span className="text-slate-400">
                    {m.damageDealt} daño · {m.kos} KOs
                  </span>
                </div>
                <span
                  className={`font-black tabular-nums ${
                    m.eloDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {m.eloBefore} → {m.eloAfter} ({m.eloDelta >= 0 ? `+${m.eloDelta}` : m.eloDelta})
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Account security, folded away: the profile comes first */}
      <details className="group bg-slate-900/70 rounded-2xl border border-slate-700">
        <summary className="cursor-pointer select-none list-none px-4 py-3 text-xs font-black uppercase tracking-wider text-slate-300 hover:text-white">
          🔒 Seguridad de la cuenta <span className="normal-case tracking-normal font-bold text-slate-500">· recuperación, contraseña y borrado</span>
        </summary>
        <div className="space-y-4 p-3 pt-0">
        {/* Security: Recovery code (forgotten-password safety net) */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await regenerateRecoveryCode(regenPw)) setRegenPw('');
          }}
          className="bg-slate-900/90 p-4 rounded-2xl comic-border space-y-2.5"
        >
          <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
            Seguridad · Código de recuperación
          </h3>
          <p className="text-xs text-slate-300">
            Sirve para entrar si olvidas la contraseña. Generar uno nuevo invalida el anterior.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              required
              value={regenPw}
              onChange={(e) => setRegenPw(e.target.value)}
              placeholder="Tu contraseña actual"
              className="flex-1 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-white"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs comic-border-sm cursor-pointer disabled:opacity-50"
            >
              Generar código nuevo
            </button>
          </div>
        </form>

        {/* Security: Change Password */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await changePassword(currentPw, newPw);
            setCurrentPw('');
            setNewPw('');
          }}
          className="bg-slate-900/90 p-4 rounded-2xl comic-border space-y-2.5"
        >
          <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
            Seguridad · Cambiar Contraseña (cierra otras sesiones)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="password"
              required
              minLength={8}
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              placeholder="Contraseña actual"
              className="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-white"
            />
            <input
              type="password"
              required
              minLength={8}
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              placeholder="Nueva contraseña (mín. 8)"
              className="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-white"
            />
            <button
              type="submit"
              disabled={busy || currentPw.length < 8 || newPw.length < 8}
              className="px-4 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-xs comic-border-sm cursor-pointer disabled:opacity-40"
            >
              Actualizar Contraseña
            </button>
          </div>
        </form>

        {/* Privacy / GDPR: Permanent Account Deletion */}
        <div className="bg-rose-950/35 p-4 rounded-2xl border border-rose-500/40 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-rose-300">
                Privacidad (RGPD) · Eliminar Cuenta
              </h3>
              <p className="text-[0.6875rem] text-slate-400">
                Elimina permanentemente tu cuenta, sesiones, amigos, historial, reportes y datos asociados.
              </p>
              <p className="text-[0.6875rem] text-slate-400">
                Con cuenta registrada, el servidor guarda un resumen de tus partidas (también offline: resultado, daño,
                KOs, mapa y equipo) para estadísticas y equilibrado del juego. Se borra junto con tu cuenta.
              </p>
            </div>
            {!confirmDelete && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="px-3.5 py-1.5 rounded-xl bg-rose-700/80 hover:bg-rose-600 text-white font-black text-xs cursor-pointer"
              >
                Eliminar cuenta...
              </button>
            )}
          </div>
          {confirmDelete && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await deleteAccount(deletePw);
                setDeletePw('');
                setConfirmDelete(false);
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1"
            >
              <input
                type="password"
                required
                minLength={8}
                value={deletePw}
                onChange={(e) => setDeletePw(e.target.value)}
                placeholder="Confirma tu contraseña"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-rose-500/60 text-xs font-bold text-white"
              />
              <button
                type="submit"
                disabled={busy || deletePw.length < 8}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs comic-border-sm cursor-pointer disabled:opacity-40"
              >
                Confirmar eliminación definitiva
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(false);
                  setDeletePw('');
                }}
                className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 font-black text-xs cursor-pointer"
              >
                Cancelar
              </button>
            </form>
          )}
        </div>
        </div>
      </details>
    </div>
  );
}
