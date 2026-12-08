// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LobbyPlayerInfo, LobbySnapshot } from '../src/net/protocol';
import { LobbyTeamsBoard } from '../src/ui/online/hub/LobbyTeamsBoard';
import { CustomRulesFields } from '../src/ui/online/hub/CustomRulesFields';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Canvas previews are irrelevant here (jsdom has no 2D context)
vi.mock('../src/ui/WormPreviewCanvas', () => ({ WormPreviewCanvas: () => null }));

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function mount(node: React.ReactElement): HTMLDivElement {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(node));
  return container;
}

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
});

const p = (id: string, teamIndex: number, extra: Partial<LobbyPlayerInfo> = {}): LobbyPlayerInfo => ({
  sessionId: '',
  playerId: id,
  name: id,
  skinId: 'pikaworm',
  teamIndex,
  ready: false,
  isHost: false,
  connected: true,
  ...extra,
});

function lobbyWith(players: LobbyPlayerInfo[], settings: Partial<LobbySnapshot['settings']> = {}): LobbySnapshot {
  return {
    roomId: 'r',
    roomCode: 'ABC123',
    phase: 'lobby',
    countdownSeconds: 0,
    players,
    hostSessionId: 'h',
    rematchVotes: [],
    settings: {
      mode: 'custom',
      privacy: 'private',
      roomCode: 'ABC123',
      biome: 'kanto_meadow',
      topography: 'islands',
      turnTime: 35,
      suddenDeathTurn: 12,
      crateFrequency: 2,
      scheme: 'classic',
      fillWithBots: false,
      wormsPerPlayer: 3,
      balanceTeams: true,
      ...settings,
    },
  };
}

describe('Custom lobby UI', () => {
  it('shows a free-for-all of three solo teams with join buttons on the others', () => {
    const onSwitch = vi.fn();
    const el = mount(
      <LobbyTeamsBoard
        lobby={lobbyWith([p('Ana', 0, { isHost: true }), p('Bea', 1), p('Cris', 2)])}
        myPlayerId="Ana"
        playerPings={{}}
        onSwitchTeam={onSwitch}
      />,
    );
    expect(el.textContent).toContain('Todos contra todos');
    expect(el.textContent).toContain('3/10 jugadores · 3 equipos');
    expect(el.textContent).toContain('Equipo Rojo');
    expect(el.textContent).toContain('Equipo Verde');
    expect(el.textContent?.match(/3 gusanos/g)).toHaveLength(3);
    const joins = Array.from(el.querySelectorAll('button')).filter((b) => b.textContent === 'Unirme');
    expect(joins).toHaveLength(2);
    act(() => joins[0].click());
    expect(onSwitch).toHaveBeenCalledWith(1);
    // Already alone: no "go solo" button
    expect(el.textContent).not.toContain('Ir solo');
  });

  it('offers "Ir solo" when sharing a team and shows balanced worm counts', () => {
    const onSwitch = vi.fn();
    const el = mount(
      <LobbyTeamsBoard
        lobby={lobbyWith([p('Ana', 0), p('Bea', 0), p('Cris', 3), p('Dani', 3), p('Eva', 3)])}
        myPlayerId="Bea"
        playerPings={{}}
        onSwitchTeam={onSwitch}
      />,
    );
    expect(el.textContent).toContain('Equipos libres');
    expect(el.textContent?.match(/9 gusanos/g)).toHaveLength(2);
    const solo = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes('Ir solo'))!;
    act(() => solo.click());
    expect(onSwitch).toHaveBeenCalledWith('solo');
  });

  it('hides "Unirme" on a full team of 5 and flags the 30-worm cap', () => {
    const five = ['a', 'b', 'c', 'd', 'e'].map((id) => p(id, 0));
    const el = mount(
      <LobbyTeamsBoard
        lobby={lobbyWith([...five, p('Solo', 1)], { wormsPerPlayer: 5 })}
        myPlayerId="Solo"
        playerPings={{}}
        onSwitchTeam={() => {}}
      />,
    );
    expect(el.textContent).toContain('5/5 · 15 gusanos');
    expect(el.textContent).toContain('1/5 · 15 gusanos');
    expect(Array.from(el.querySelectorAll('button')).some((b) => b.textContent === 'Unirme')).toBe(false);
    expect(el.textContent).toContain('Tope de 30 gusanos');
  });

  it('warns when everybody is on one team and nobody added bots', () => {
    const el = mount(
      <LobbyTeamsBoard lobby={lobbyWith([p('Ana', 0), p('Bea', 0)])} myPlayerId="Ana" playerPings={{}} onSwitchTeam={() => {}} />,
    );
    expect(el.textContent).toContain('Hace falta un rival');
    expect(el.textContent).toContain('que el anfitrión añada bots');
    // Guests never see bot controls
    expect(el.textContent).not.toContain('Rellenar con bots');
  });

  it('host bot controls: fill, remove all, add CPU team, +/- per team', () => {
    const onSetBots = vi.fn();
    const bots = Array(10).fill(0);
    bots[1] = 1; // one bot next to Bea
    const el = mount(
      <LobbyTeamsBoard
        lobby={lobbyWith([p('Ana', 0, { isHost: true }), p('Bea', 1), p('Cris', 2), p('Dani', 2)], { customBots: bots })}
        myPlayerId="Ana"
        playerPings={{}}
        onSwitchTeam={() => {}}
        onSetBots={onSetBots}
      />,
    );
    expect(el.textContent).toContain('1 bot');
    expect(el.textContent).toContain('Bot CPU');
    const btn = (label: string) =>
      Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes(label) || b.getAttribute('aria-label')?.includes(label))!;

    act(() => btn('Rellenar con bots').click());
    expect(onSetBots).toHaveBeenLastCalledWith([1, 1, 0, 0, 0, 0, 0, 0, 0, 0]); // everyone up to 2

    act(() => btn('Sin bots').click());
    expect(onSetBots).toHaveBeenLastCalledWith(Array(10).fill(0));

    act(() => btn('Añadir equipo CPU').click());
    expect(onSetBots).toHaveBeenLastCalledWith([0, 1, 0, 1, 0, 0, 0, 0, 0, 0]);

    act(() => btn('Quitar un bot del Equipo Azul').click());
    expect(onSetBots).toHaveBeenLastCalledWith(Array(10).fill(0));

    act(() => btn('Añadir un bot al Equipo Rojo').click());
    expect(onSetBots).toHaveBeenLastCalledWith([1, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('keeps the classic Red vs Blue columns for 4v4', () => {
    const el = mount(
      <LobbyTeamsBoard
        lobby={lobbyWith([p('Ana', 0), p('Bea', 1)], { mode: '4v4', fillWithBots: true })}
        myPlayerId="Ana"
        playerPings={{}}
        onSwitchTeam={() => {}}
      />,
    );
    expect(el.textContent).toContain('Equipo Rojo');
    expect(el.textContent).toContain('Equipo Azul');
    expect(el.textContent).toContain('(1/4)');
    expect(el.textContent).toContain('Bot CPU (auto)');
  });

  it('lets the host pick worms per player', () => {
    const onChange = vi.fn();
    const el = mount(<CustomRulesFields wormsPerPlayer={3} balanceTeams disabled={false} onChange={onChange} />);
    const radios = Array.from(el.querySelectorAll('[role="radio"]')) as HTMLButtonElement[];
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true', 'false', 'false']);
    act(() => radios[0].click());
    expect(onChange).toHaveBeenCalledWith({ wormsPerPlayer: 1 });
  });
});
