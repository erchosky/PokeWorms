import { Application } from 'express';
import { PokemonSkinId } from '../../src/data/pokemonSkins';
import { presenceRegistry } from '../presenceRegistry';
import { rateLimiter } from '../security/RateLimiter';
import { securityLogger } from '../security/SecurityLogger';
import { accountStore } from '../storage/AccountStore';
import { bodyString, getClientIp, extractBearerToken, publicErrorMessage } from './apiHelpers';

/** Same canonical form as AccountStore usernames, so rate-limit buckets can't be dodged with "victim!". */
function canonicalUsername(raw: unknown): string {
  return bodyString(raw, 64)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 32);
}

/** Accounts and authentication (register, login, sessions, recovery, profile). */
export function mountAuthRoutes(app: Application): void {
  // ==================== ACCOUNTS & AUTH ====================

  app.post('/api/auth/register', async (req, res) => {
    const ip = getClientIp(req);
    const ban = accountStore.getActiveBan(null, ip);
    if (ban) {
      securityLogger.log('AUTH_BANNED_BLOCKED', 'high', { route: 'register' }, { ip });
      res.status(403).json({ error: 'Acceso denegado.' });
      return;
    }

    const maxRegsPerHour = Number(process.env.REGISTER_LIMIT_PER_HOUR || 5);
    const rl = rateLimiter.consume(`reg:ip:${ip}`, maxRegsPerHour, 60 * 60_000);
    if (!rl.allowed) {
      securityLogger.log('AUTH_RATE_LIMITED', 'warn', { route: 'register' }, { ip });
      res.status(429).json({
        error: `Demasiados registros desde tu conexión. Reintenta en ${rl.retryAfterSec}s.`,
      });
      return;
    }

    try {
      const { username, password, displayName, skinId } = req.body as {
        username?: string;
        password?: string;
        displayName?: string;
        skinId?: PokemonSkinId;
      };
      // Only real strings reach the store (objects/arrays in JSON bodies used to surface Node errors)
      const session = await accountStore.register(
        bodyString(username, 64),
        bodyString(password, 256),
        typeof displayName === 'string' ? displayName.slice(0, 64) : undefined,
        typeof skinId === 'string' ? skinId : undefined,
      );
      presenceRegistry.heartbeat(session.account.id);
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json(session);
    } catch (err) {
      res.status(400).json({
        error: publicErrorMessage(err, 'No se pudo completar el registro con esos datos.'),
      });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const ip = getClientIp(req);
    const { username, password } = (req.body ?? {}) as {
      username?: string;
      password?: string;
    };
    // Canonicalize username before rate-limit keying so "victim!" and "victim@" share the SAME bucket (G2)!
    const cleanUser = canonicalUsername(username);

    // Rate limit per (IP, username) at 5/min (prevents G3 cross-IP account DoS AND M15 household lockout)
    // plus a generous per-IP global cap at 20/min (prevents G2 multi-username credential stuffing).
    // Both consumed SYNCHRONOUSLY before async scrypt to close H1 parallel race!
    const ipCapKey = `loginfail:ipcap:${ip}`;
    const pairKey = cleanUser ? `loginfail:pair:${ip}:${cleanUser}` : null;
    const ipCapRes = rateLimiter.consume(ipCapKey, 20, 60_000);
    if (!ipCapRes.allowed) {
      securityLogger.log('AUTH_RATE_LIMITED', 'warn', { route: 'login', scope: 'ip_cap' }, { ip });
      res.status(429).json({
        error: `Demasiados intentos fallidos. Espera ${ipCapRes.retryAfterSec}s antes de volver a intentar.`,
      });
      return;
    }
    if (pairKey) {
      const pairRes = rateLimiter.consume(pairKey, 5, 60_000);
      if (!pairRes.allowed) {
        rateLimiter.unconsumeOne(ipCapKey);
        securityLogger.log(
          'AUTH_RATE_LIMITED',
          'warn',
          { route: 'login', username: cleanUser },
          { ip },
        );
        res.status(429).json({
          error: `Demasiados intentos fallidos. Espera ${pairRes.retryAfterSec}s antes de volver a intentar.`,
        });
        return;
      }
    }

    try {
      const session = await accountStore.login(cleanUser, bodyString(password, 256), ip);
      // Refund the pre-consumed attempt slots on successful authentication
      rateLimiter.unconsumeOne(ipCapKey);
      if (pairKey) rateLimiter.resetKey(pairKey);
      presenceRegistry.heartbeat(session.account.id);
      res.setHeader('Cache-Control', 'no-store');
      res.json(session);
    } catch (err) {
      const msg = publicErrorMessage(err, 'Usuario o contraseña incorrectos.');
      const status = msg.includes('suspendida') ? 403 : 401;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    const acc = accountStore.authenticateToken(token);
    if (acc) {
      presenceRegistry.setStatus(acc.id, 'offline');
    }
    if (token) {
      accountStore.logout(token);
    }
    res.json({ ok: true });
  });

  app.post('/api/auth/refresh', (req, res) => {
    const ip = getClientIp(req);
    const rl = rateLimiter.consume(`auth-refresh:${ip}`, 12, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Demasiadas rotaciones de sesión.' });
      return;
    }
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Sesión requerida.' });
      return;
    }
    const rotated = accountStore.refreshSessionToken(token);
    if (!rotated) {
      res.status(401).json({ error: 'Sesión caducada o inválida.' });
      return;
    }
    res.json(rotated);
  });

  app.delete('/api/auth/account', async (req, res) => {
    const ip = getClientIp(req);
    const rl = rateLimiter.consume(`auth-del:${ip}`, 5, 15 * 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Demasiados intentos de eliminación de cuenta.' });
      return;
    }
    const token = extractBearerToken(req);
    const acc = accountStore.authenticateToken(token);
    if (!acc) {
      res.status(401).json({ error: 'Debes iniciar sesión.' });
      return;
    }
    const { password } = (req.body ?? {}) as { password?: string };
    try {
      await accountStore.deleteAccount(acc.id, bodyString(password, 256));
      presenceRegistry.setStatus(acc.id, 'offline');
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: publicErrorMessage(err, 'No se pudo eliminar la cuenta.'),
      });
    }
  });

  app.post('/api/auth/logout-all', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Debes iniciar sesión.' });
      return;
    }
    accountStore.logoutAllSessions(acc.id);
    presenceRegistry.setStatus(acc.id, 'offline');
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', async (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Debes iniciar sesión.' });
      return;
    }
    const rl = rateLimiter.consume(`changepw:${acc.id}`, 5, 15 * 60_000);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Demasiados cambios de contraseña. Espera ${rl.retryAfterSec}s.`,
      });
      return;
    }
    try {
      const { currentPassword, newPassword } = (req.body ?? {}) as {
        currentPassword?: string;
        newPassword?: string;
      };
      const session = await accountStore.changePassword(
        acc.id,
        bodyString(currentPassword, 256),
        bodyString(newPassword, 256),
      );
      res.json(session);
    } catch (err) {
      res.status(400).json({
        error: publicErrorMessage(err, 'No se pudo cambiar la contraseña.'),
      });
    }
  });

  // Forgotten password: username + one-time recovery code -> new password (strictly rate-limited)
  app.post('/api/auth/recover', async (req, res) => {
    const ip = getClientIp(req);
    const { username, recoveryCode, newPassword } = (req.body ?? {}) as {
      username?: string;
      recoveryCode?: string;
      newPassword?: string;
    };
    const userKey = canonicalUsername(username);
    const rlIp = rateLimiter.consume(`recover:ip:${ip}`, 5, 15 * 60_000);
    const rlUser = rateLimiter.consume(`recover:user:${userKey}`, 5, 60 * 60_000);
    if (!rlIp.allowed || !rlUser.allowed) {
      securityLogger.log('AUTH_RATE_LIMITED', 'warn', { route: 'recover' }, { ip });
      res.status(429).json({ error: 'Demasiados intentos de recuperación. Espera un rato.' });
      return;
    }
    try {
      const session = await accountStore.recoverWithCode(
        bodyString(username, 64),
        bodyString(recoveryCode, 64),
        bodyString(newPassword, 256),
        ip,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json(session);
    } catch (err) {
      res.status(400).json({
        error: publicErrorMessage(err, 'No se pudo recuperar la cuenta.'),
      });
    }
  });

  // Logged-in players can (re)generate their recovery code after re-entering their password
  app.post('/api/auth/recovery-code', async (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Debes iniciar sesión.' });
      return;
    }
    const rl = rateLimiter.consume(`recovery-code:${acc.id}`, 5, 15 * 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: `Demasiados intentos. Espera ${rl.retryAfterSec}s.` });
      return;
    }
    try {
      const { password } = (req.body ?? {}) as { password?: string };
      const recoveryCode = await accountStore.regenerateRecoveryCode(acc.id, bodyString(password, 256));
      res.setHeader('Cache-Control', 'no-store');
      res.json({ recoveryCode });
    } catch (err) {
      res.status(400).json({
        error: publicErrorMessage(err, 'No se pudo generar el código.'),
      });
    }
  });

  app.get('/api/auth/me', (req, res) => {
    const ip = getClientIp(req);
    if (!rateLimiter.consume(`me:${ip}`, 90, 60_000).allowed) {
      res.status(429).json({ error: 'Demasiadas consultas de sesión.' });
      return;
    }
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Sesión no iniciada o expirada.' });
      return;
    }
    presenceRegistry.heartbeat(acc.id);
    const activeMatch = presenceRegistry.getActiveMatch(acc.id);
    const recentMatches = accountStore.getRecentMatches(acc.id, 15);
    res.json({ account: acc, activeMatch, recentMatches });
  });

  app.patch('/api/auth/profile', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Debes iniciar sesión.' });
      return;
    }
    // Each update rewrites the account row and invalidates the leaderboard cache
    const rl = rateLimiter.consume(`profile:${acc.id}`, 10, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: `Demasiados cambios de perfil. Espera ${rl.retryAfterSec}s.` });
      return;
    }
    try {
      const { displayName, skinId } = (req.body ?? {}) as {
        displayName?: unknown;
        skinId?: unknown;
      };
      const updated = accountStore.updateProfile(acc.id, {
        displayName: typeof displayName === 'string' ? displayName.slice(0, 64) : undefined,
        skinId: typeof skinId === 'string' ? (skinId as PokemonSkinId) : undefined,
      });
      res.json({ account: updated });
    } catch (err) {
      res.status(400).json({
        error: publicErrorMessage(err, 'Error actualizando perfil.'),
      });
    }
  });
}
