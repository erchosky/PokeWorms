import { Application } from 'express';
import { balanceTelemetryStore, VALID_TELEMETRY_SKINS, VALID_TELEMETRY_WEAPONS } from '../balanceTelemetryStore';
import { rateLimiter } from '../security/RateLimiter';
import { stripDangerousUnicode } from '../security/textSanitizer';
import { accountStore } from '../storage/AccountStore';
import {
  getClientIp,
  extractBearerToken,
  resolveAnyAuthenticatedPlayerId,
  ClientErrorLog,
} from './apiHelpers';

/** Client telemetry: offline balance stats and client error reports. */
export function mountTelemetryRoutes(app: Application, recentClientErrors: ClientErrorLog[]): void {
  app.post('/api/telemetry/balance', (req, res) => {
    const ip = getClientIp(req);
    const token = extractBearerToken(req);
    const acc = accountStore.authenticateToken(token);
    if (!acc && !process.env.VITEST) {
      res.status(401).json({ error: 'Cuenta registrada requerida para enviar telemetría.' });
      return;
    }
    // Hourly caps too: one account (or one network) must not be able to skew the balance stats
    const who = acc?.id ?? ip;
    const rl = rateLimiter.consume(`tel-bal:${who}`, 6, 60_000);
    const rlHour = rateLimiter.consume(`tel-bal:h:${who}`, 30, 60 * 60_000);
    const rlIp = rateLimiter.consume(`tel-bal:ip:${ip}`, 60, 60 * 60_000);
    if (!rl.allowed || !rlHour.allowed || !rlIp.allowed) {
      res.status(429).json({ error: 'Demasiados reportes de telemetría.' });
      return;
    }
    const body = (req.body ?? {}) as {
      weapons?: Record<string, { shots?: number; totalDamage?: number; kos?: number }>;
      skins?: Record<string, { picks?: number; wins?: number; kos?: number }>;
      activity?: {
        mode?: unknown;
        outcome?: unknown;
        turns?: unknown;
        damage?: unknown;
        kos?: unknown;
        biome?: unknown;
        team?: unknown[];
        opponent?: unknown;
      };
    };
    let acceptedMetrics = 0;
    if (body.weapons && typeof body.weapons === 'object' && !Array.isArray(body.weapons)) {
      for (const wid of Object.keys(body.weapons).slice(0, 24)) {
        if (!VALID_TELEMETRY_WEAPONS.has(wid)) continue;
        const s = body.weapons[wid];
        if (!s || typeof s !== 'object') continue;
        const shots = Math.max(0, Math.min(200, Math.round(Number(s.shots) || 0)));
        const dmg = Math.max(0, Math.min(10000, Math.round(Number(s.totalDamage) || 0)));
        const kos = Math.max(0, Math.min(30, Math.round(Number(s.kos) || 0)));
        if (shots === 0 && dmg === 0 && kos === 0) continue;
        const cur = (balanceTelemetryStore.weapons[wid] ??= { shots: 0, totalDamage: 0, kos: 0 });
        cur.shots += shots;
        cur.totalDamage += dmg;
        cur.kos += kos;
        acceptedMetrics++;
      }
    }
    if (body.skins && typeof body.skins === 'object' && !Array.isArray(body.skins)) {
      for (const sid of Object.keys(body.skins).slice(0, 16)) {
        if (!VALID_TELEMETRY_SKINS.has(sid)) continue;
        const s = body.skins[sid];
        if (!s || typeof s !== 'object') continue;
        const picks = Math.max(0, Math.min(10, Math.round(Number(s.picks) || 0)));
        const wins = Math.max(0, Math.min(10, Math.round(Number(s.wins) || 0)));
        const kos = Math.max(0, Math.min(30, Math.round(Number(s.kos) || 0)));
        if (picks === 0 && wins === 0 && kos === 0) continue;
        const cur = (balanceTelemetryStore.skins[sid] ??= { picks: 0, wins: 0, kos: 0 });
        cur.picks += picks;
        cur.wins += wins;
        cur.kos += kos;
        acceptedMetrics++;
      }
    }
    if (acceptedMetrics === 0) {
      res.status(400).json({ error: 'Sin métricas válidas de armas o personajes.' });
      return;
    }
    balanceTelemetryStore.matchesReported++;
    balanceTelemetryStore.markDirty();
    // Per-player activity (registered accounts only), so the server owner can follow what friends play
    if (acc && body.activity && typeof body.activity === 'object' && !Array.isArray(body.activity)) {
      const a = body.activity;
      const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
      const num = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
      try {
        accountStore.recordActivity(acc.id, 'offline_match', {
          mode: str(a.mode, 24),
          outcome: a.outcome === 'win' || a.outcome === 'loss' || a.outcome === 'draw' ? a.outcome : undefined,
          turns: num(a.turns, 500),
          damage: num(a.damage, 20000),
          kos: num(a.kos, 50),
          biome: str(a.biome, 32),
          team: Array.isArray(a.team) ? a.team.filter((x): x is string => VALID_TELEMETRY_SKINS.has(String(x))).slice(0, 5) : [],
          opponent: str(a.opponent, 24),
        });
      } catch {
        // Activity log is best-effort
      }
    }
    res.status(202).json({ ok: true });
  });

  app.post('/api/telemetry/client-error', (req, res) => {
    const ip = getClientIp(req);
    const authedId = resolveAnyAuthenticatedPlayerId(req);
    const rl = rateLimiter.consume(`tel-err:${authedId ?? ip}`, authedId ? 10 : 5, 60_000);
    const rlIp = rateLimiter.consume(`tel-err:ip:${ip}`, 20, 60_000);
    if (!rl.allowed || !rlIp.allowed) {
      res.status(429).json({ error: 'Rate limit de telemetría.' });
      return;
    }
    const body = (req.body ?? {}) as {
      kind?: string;
      context?: string;
      message?: string;
      source?: string;
      stack?: string;
    };
    // Shown in the admin panel: drop control/BiDi/invisible characters (stack keeps its newlines)
    const text = (v: unknown, max: number) =>
      typeof v === 'string' ? stripDangerousUnicode(v.slice(0, max * 2)).trim().slice(0, max) || undefined : undefined;
    const message = text(body.message, 320) ?? '';
    if (!message) {
      res.status(400).json({ error: 'Mensaje requerido.' });
      return;
    }
    const context = text(body.context, 60);
    const source = text(body.source, 120) ?? context;
    const stack =
      typeof body.stack === 'string'
        ? body.stack
            .slice(0, 400)
            .split('\n')
            .map((line) => stripDangerousUnicode(line))
            .join('\n')
        : undefined;
    recentClientErrors.push({
      ts: Date.now(),
      kind: text(body.kind, 40) ?? context ?? 'error',
      context,
      message,
      source,
      stack,
    });
    if (recentClientErrors.length > 200) recentClientErrors.shift();
    res.status(202).json({ ok: true });
  });
}
