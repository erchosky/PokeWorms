import { FIXED_DT, TurnPhase } from '../../../src/engine/types';
import { roomRegistry } from '../../roomRegistry';
import type { PokeMatchRoom } from '../PokeMatchRoom';
import * as lobbySys from './lobbyState';
import * as matchSys from './matchLifecycle';

/** Ping table broadcast during a match: every 180 ticks (~3 s). */
const PING_BROADCAST_EVERY_TICKS = 180;

/**
 * Wall-clock driven fixed-step accumulator: timer jitter or a short event-loop stall no longer slows
 * (or speeds up) match time. Catch-up is capped at 2 steps per frame (the leftover is kept, up to
 * 1.5 steps) so a long stall is absorbed over the next frames instead of freezing every room.
 */
export function onSimulationFrame(matchRoom: PokeMatchRoom, deltaMs: number): void {
  if (matchRoom.phase !== 'playing' || !matchRoom.engine) {
    matchRoom.simAccumulator = 0;
    matchRoom.stopSimulationLoop();
    return;
  }
  const dtSec =
    typeof deltaMs === 'number' && Number.isFinite(deltaMs) && deltaMs > 0
      ? Math.min(deltaMs, 250) / 1000
      : FIXED_DT;
  matchRoom.simAccumulator += dtSec;
  let steps = 0;
  while (matchRoom.simAccumulator >= FIXED_DT - 1e-6 && steps < 2) {
    matchRoom.simAccumulator -= FIXED_DT;
    steps++;
    onSimulationTick(matchRoom);
    if (matchRoom.phase !== 'playing' || !matchRoom.engine) {
      matchRoom.simAccumulator = 0;
      matchRoom.stopSimulationLoop();
      return;
    }
  }
  if (steps >= 2) {
    matchRoom.simAccumulator = Math.min(matchRoom.simAccumulator, FIXED_DT * 1.5);
  }
}

/** One deterministic step: simulate, track turns (AFK / CPU cover), then stream the state. */
export function onSimulationTick(matchRoom: PokeMatchRoom): void {
  const engine = matchRoom.engine;
  if (matchRoom.phase !== 'playing' || !engine) return;

  const t0 = performance.now();
  try {
    matchRoom.simTick += 1;
    // Always the exact deterministic FIXED_DT (never skip or stretch physics steps)
    engine.fixedStep(FIXED_DT, true);

    const prevPhase = matchRoom.lastBroadcastPhase;
    const curPhase = engine.turnMachine.phase;
    if (curPhase !== prevPhase) {
      matchRoom.lastBroadcastPhase = curPhase;
      onTurnPhaseChange(matchRoom, prevPhase, curPhase);
    }

    if (curPhase === 'MATCH_OVER') {
      matchSys.finishMatch(matchRoom);
      return;
    }

    const { send, keyframe } = matchRoom.net.cadence(matchRoom.simTick, curPhase);
    if (send) {
      // Events + terrain ops + state delta bundled in ONE WebSocket frame
      matchSys.broadcastDeltaSnapshot(matchRoom, keyframe);
    }

    matchRoom.pingBroadcastCounter++;
    if (matchRoom.pingBroadcastCounter >= PING_BROADCAST_EVERY_TICKS) {
      matchRoom.pingBroadcastCounter = 0;
      const pings: Record<string, number> = {};
      for (const p of matchRoom.players.values()) {
        if (p.connected && p.pingMs !== undefined) pings[p.playerId] = p.pingMs;
      }
      matchRoom.broadcast('pings_update', pings);
    }
  } finally {
    roomRegistry.recordTickDuration(performance.now() - t0);
  }
}

function onTurnPhaseChange(matchRoom: PokeMatchRoom, prevPhase: TurnPhase | null, curPhase: TurnPhase): void {
  const engine = matchRoom.engine!;
  const active = curPhase === 'PLAYER_CONTROL' ? engine.getActiveWorm() : undefined;
  // Humans the CPU actually played a turn for (disconnect / AFK cover) this match
  if (active?.botControlled && active.ownerPlayerId) {
    matchRoom.cpuCoveredPlayerIds.add(active.ownerPlayerId);
  }
  const verdict = matchRoom.afk.onPhaseChange(
    prevPhase,
    curPhase,
    engine.turnMachine.turnCount,
    active ? { playerId: active.ownerPlayerId, botControlled: Boolean(active.botControlled) } : null,
    (playerId) => Boolean(matchRoom.players.get(playerId)?.connected),
  );
  if (!verdict) return;
  const name = matchRoom.players.get(verdict.playerId)?.name ?? 'Jugador';
  if (verdict.action === 'warn') {
    lobbySys.pushChat(matchRoom, undefined, 'Sistema', -1,
      `⚠️ Aviso AFK para ${name}: si agotas otro turno sin actuar, un bot tomará el control.`, true);
    return;
  }
  // No ELO penalty here: reclaiming control before the end of the match costs nothing
  engine.setPlayerBotOverride(verdict.playerId, true);
  lobbySys.pushChat(matchRoom, undefined, 'Sistema', -1,
    `🤖 ${name} estuvo AFK 2 turnos seguidos: la IA toma el control (pulsa cualquier tecla para retomarlo).`, true);
}
