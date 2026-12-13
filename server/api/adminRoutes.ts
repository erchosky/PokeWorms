import { Application } from 'express';
import { balanceTelemetryStore } from '../balanceTelemetryStore';
import { connectionGuard } from '../security/ConnectionGuard';
import { securityLogger } from '../security/SecurityLogger';
import { accountStore } from '../storage/AccountStore';
import { WIPE_CONFIRM_PHRASE } from '../storage/account/wipe';
import { roomRegistry } from '../roomRegistry';
import { getClientIp, verifyAdminRequest, ClientErrorLog, publicErrorMessage } from './apiHelpers';

/** Admin moderation: bans and reports (ADMIN_API_KEY + rate limit). */
export function mountAdminModerationRoutes(app: Application): void {
  // ==================== ADMIN MODERATION (PROTECTED BY ADMIN_API_KEY + RATE LIMIT) ====================

  app.get('/api/admin/bans', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    res.json({ bans: accountStore.listActiveBans() });
  });

  app.get('/api/admin/reports', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 100));
    res.json({ reports: accountStore.listPlayerReports(limit) });
  });

  app.post('/api/admin/bans', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    const { targetType, targetValue, reason, durationMinutes } = (req.body ?? {}) as {
      targetType?: 'account' | 'ip';
      targetValue?: string;
      reason?: string;
      durationMinutes?: number;
    };
    if (
      (targetType !== 'account' && targetType !== 'ip') ||
      typeof targetValue !== 'string' ||
      !targetValue.trim()
    ) {
      res.status(400).json({ error: 'Indica targetType (account|ip) y targetValue.' });
      return;
    }
    const cleanReason =
      typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 160) : 'Moderación';
    const durationMs =
      typeof durationMinutes === 'number' && Number.isFinite(durationMinutes) && durationMinutes > 0
        ? Math.round(durationMinutes * 60_000)
        : undefined;
    if (targetType === 'account') {
      accountStore.banAccount(targetValue.trim(), cleanReason, durationMs);
    } else {
      accountStore.banIp(connectionGuard.normalizeIp(targetValue), cleanReason, durationMs);
    }
    securityLogger.log(
      'ADMIN_ACTION',
      'high',
      { action: 'ban', targetType, targetValue: targetValue.trim(), reason: cleanReason, durationMinutes },
      { ip: getClientIp(req) },
    );
    res.status(201).json({ ok: true });
  });

  app.delete('/api/admin/bans', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    const { targetType, targetValue } = (req.body ?? {}) as {
      targetType?: 'account' | 'ip';
      targetValue?: string;
    };
    if (
      (targetType !== 'account' && targetType !== 'ip') ||
      typeof targetValue !== 'string' ||
      !targetValue.trim()
    ) {
      res.status(400).json({ error: 'Indica targetType y targetValue.' });
      return;
    }
    accountStore.unban(targetType, targetValue.trim());
    securityLogger.log(
      'ADMIN_ACTION',
      'info',
      { action: 'unban', targetType, targetValue: targetValue.trim() },
      { ip: getClientIp(req) },
    );
    res.json({ ok: true });
  });
}

/** Admin insights: telemetry, players, activity, recovery codes, security logs. */
export function mountAdminInsightRoutes(app: Application, recentClientErrors: ClientErrorLog[]): void {
  app.get('/api/admin/telemetry', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    res.json({
      balance: balanceTelemetryStore.getSnapshot(),
      clientErrors: recentClientErrors.slice(-50),
    });
  });

  app.get('/api/admin/players', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({ players: accountStore.adminListAccounts(Number(req.query.limit) || 200) });
  });

  app.get('/api/admin/activity', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    const username = typeof req.query.username === 'string' ? req.query.username : undefined;
    res.setHeader('Cache-Control', 'no-store');
    res.json({ activity: accountStore.adminListActivity(Number(req.query.limit) || 100, username) });
  });

  // Owner helps a friend who lost password AND recovery code: issue a fresh one-time code
  app.post('/api/admin/recovery-code', async (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    const { username } = (req.body ?? {}) as { username?: string };
    try {
      const result = await accountStore.adminIssueRecoveryCode(String(username ?? ''));
      securityLogger.log(
        'ADMIN_ACTION',
        'warn',
        { action: 'issue_recovery_code', username: result.username },
        { ip: getClientIp(req) },
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (err) {
      res.status(404).json({ error: publicErrorMessage(err, 'No se pudo generar el código.') });
    }
  });

  // Full reset: every account, friend list, ranking and cloud save goes (a `prewipe-*` backup is
  // written first). Devices clear their local progress on their next start (progress epoch).
  app.post('/api/admin/wipe-accounts', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    const { confirm, force } = (req.body ?? {}) as { confirm?: string; force?: boolean };
    if (confirm !== WIPE_CONFIRM_PHRASE) {
      res.status(400).json({ error: `Escribe exactamente "${WIPE_CONFIRM_PHRASE}" en confirm.` });
      return;
    }
    const stats = roomRegistry.getStats();
    if ((stats.activeRooms > 0 || stats.onlinePlayers > 0) && force !== true) {
      res.status(409).json({
        error: 'Hay salas o jugadores conectados. Espera a que terminen o envía force: true.',
        ...stats,
      });
      return;
    }
    try {
      const result = accountStore.wipeAllAccounts();
      securityLogger.log('ADMIN_ACTION', 'high', { action: 'wipe_accounts', ...result }, { ip: getClientIp(req) });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ error: publicErrorMessage(err, 'No se pudo hacer la copia previa; no se ha borrado nada.') });
    }
  });

  app.get('/api/admin/security-logs', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
    res.json({ logs: securityLogger.getRecent(limit) });
  });
}
