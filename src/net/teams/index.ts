/**
 * Online teams, shared by server and client:
 * - roomModes   — 1v1 / 4v4 / custom, capacities, labels.
 * - teamStyles  — color, name and engine id of each team slot.
 * - customRules — custom room limits and worms per team.
 * - customBots  — host-placed CPU players in custom rooms.
 * - customPlan  — the resulting custom teams (used by the server AND the lobby UI).
 */
export * from './roomModes';
export * from './teamStyles';
export * from './customRules';
export * from './customBots';
export * from './customPlan';
