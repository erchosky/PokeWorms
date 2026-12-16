// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../../src/ui/ModalDialog';
import { PokeWormsLogo, WeaponSpriteIcon } from '../../src/ui/AssetIcons';
import { getMenuHeroUrl } from '../../src/renderer/AssetLoader';
import { WeaponArsenal } from '../../src/ui/WeaponArsenal';
import { GameHUD } from '../../src/ui/GameHUD';
import { GamemasterOverlay } from '../../src/ui/GamemasterOverlay';
import { narratorEngine } from '../../src/audio/NarratorEngine';
import { GameEngine } from '../../src/engine/GameEngine';
import { FIXED_DT } from '../../src/engine/types';
import { createPracticeConfig } from '../../src/data/tutorial';
import { createInitialAmmo } from '../../src/data/weapons';
import { useGameStore } from '../../src/store/useGameStore';
import { MatchIntroOverlay } from '../../src/ui/MatchIntroOverlay';
import { attachMatchInputHandlers, matchInputPatch } from '../../src/ui/match/matchInputHandlers';
import { preloadMenuDestinations, preloadStoryDestination } from '../../src/ui/lazyMenuScreens';
import { loadStoryLevels, storyLevelsLoaded } from '../../src/data/story/storyCampaign';

// React 19 testing flag for act()
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom does not implement HTMLDialogElement.prototype.showModal/close natively
beforeEach(() => {
  if (typeof HTMLDialogElement !== 'undefined') {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };
  }
});

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function mount(node: React.ReactElement): HTMLDivElement {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(node);
  });
  return container;
}

afterEach(() => {
  if (root) {
    act(() => {
      root!.unmount();
    });
    root = null;
  }
  if (container) {
    container.remove();
    container = null;
  }
});

describe('UI Components (jsdom)', () => {
  it.each(['Space', 'Escape', 'Enter'])('consumes %s when skipping the VS overlay', code => {
    const complete = vi.fn();
    const gameplay = vi.fn();
    window.addEventListener('keydown', gameplay);
    try {
      mount(<MatchIntroOverlay config={createPracticeConfig()} timeOfDay="day" onComplete={complete} />);
      const key = new KeyboardEvent('keydown', { code, cancelable: true });
      window.dispatchEvent(key);
      expect(key.defaultPrevented).toBe(true);
      expect(complete).toHaveBeenCalledOnce();
      expect(gameplay).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', gameplay);
    }
  });

  it('uses the second press for toggle mode and preserves other simultaneous inputs', () => {
    const engine = new GameEngine(createPracticeConfig());
    for (let i = 0; i < 180 && engine.turnMachine.phase !== 'PLAYER_CONTROL'; i++) engine.tick(FIXED_DT);
    const press = { fireJustPressed: true, fireHeld: true };
    const release = { fireJustReleased: true, fireHeld: false };
    engine.setInput(matchInputPatch(engine, press, true, true)!);
    for (let i = 0; i < 12; i++) engine.tick(FIXED_DT);
    expect(matchInputPatch(engine, release, true, true)).toBeNull();
    expect(matchInputPatch(engine, { ...release, left: true }, true, true)).toEqual({ left: true });
    const shot = matchInputPatch(engine, press, true, true)!;
    expect(shot).toMatchObject({ fireJustReleased: true, fireHeld: false, firePower: engine.getActiveWorm()?.chargeRatio });
    engine.setInput(shot);
    engine.tick(FIXED_DT);
    expect(engine.turnMachine.phase).toBe('ACTION_ACTIVE');
    expect(engine.projectiles).toHaveLength(1);
  });

  it.each([['dig', 'stopDig'], ['rolling_voltorb', 'detonate']] as const)(
    'offers a follow-up only during the active %s action', (id, label) => {
      const engine = new GameEngine(createPracticeConfig());
      for (let i = 0; i < 180 && engine.turnMachine.phase !== 'PLAYER_CONTROL'; i++) engine.tick(FIXED_DT);
      engine.setTutorialLoadout([id], id);
      expect(engine.getHudSnapshot().followUp).toBeUndefined();
      engine.setInput({ fireJustPressed: true });
      engine.tick(FIXED_DT);
      expect(engine.getHudSnapshot().followUp).toBe(label);
      engine.setInput({ fireJustPressed: true });
      engine.tick(FIXED_DT);
      expect(engine.getHudSnapshot().followUp).toBeUndefined();
    },
  );

  it('only fires a map-targeted weapon on a click released over the unpaused canvas', () => {
    const el = mount(<canvas />);
    const canvas = el.querySelector('canvas')!;
    const engine = new GameEngine(createPracticeConfig());
    for (let i = 0; i < 180 && engine.turnMachine.phase !== 'PLAYER_CONTROL'; i++) {
      engine.tick(FIXED_DT);
    }
    engine.setTutorialLoadout(['thunder'], 'thunder');
    const fire = vi.spyOn(engine, 'handleMapClick').mockReturnValue(true);
    const dispose = attachMatchInputHandlers({
      engine,
      renderer: { hoverWorldX: null, hoverWorldY: null },
      canvas,
      isOnline: false,
      onlineClient: null,
      canControlNow: () => true,
      sendOrSetInput: () => {},
      getCanvasRect: () => canvas.getBoundingClientRect(),
    });
    const mouse = (target: EventTarget, name: string, clientX = 100) =>
      target.dispatchEvent(new MouseEvent(name, { bubbles: true, clientX, clientY: 100 }));

    try {
      mouse(canvas, 'mousedown');
      useGameStore.setState({ pauseOpen: true });
      mouse(canvas, 'mouseup');
      useGameStore.setState({ pauseOpen: false });
      mouse(canvas, 'mousedown');
      mouse(window, 'mousemove', 150);
      mouse(canvas, 'mouseup', 150);
      mouse(canvas, 'mousedown');
      mouse(el, 'mouseup');
      expect(fire).not.toHaveBeenCalled();

      mouse(canvas, 'mousedown');
      mouse(canvas, 'mouseup');
      expect(fire).toHaveBeenCalledTimes(1);
    } finally {
      useGameStore.setState({ pauseOpen: false });
      dispose();
    }
  });

  it('stops movement on arsenal open and discards a fire release during pause', () => {
    const canvas = mount(<canvas />).querySelector('canvas')!;
    const engine = new GameEngine(createPracticeConfig());
    const advance = () => { for (let i = 0; i < 10; i++) engine.tick(FIXED_DT); };
    for (let i = 0; i < 18 && engine.turnMachine.phase !== 'PLAYER_CONTROL'; i++) advance();
    const dispose = attachMatchInputHandlers({
      engine, renderer: { hoverWorldX: null, hoverWorldY: null }, canvas,
      isOnline: false, onlineClient: null, canControlNow: () => true,
      sendOrSetInput: patch => engine.setInput(patch), getCanvasRect: () => canvas.getBoundingClientRect(),
    });
    try {
      const store = useGameStore.getState();
      engine.setInput({ right: true });
      store.setArsenalOpen(true);
      expect(engine.input.right).toBe(false);
      store.setArsenalOpen(false);
      engine.setInput({ fireJustPressed: true, fireHeld: true });
      advance();
      expect(engine.turnMachine.phase).toBe('CHARGING');
      store.setPauseOpen(true);
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
      expect(engine.input.fireJustReleased).toBe(false);
      store.setPauseOpen(false);
      advance();
      expect(engine.turnMachine.phase).toBe('PLAYER_CONTROL');
      expect(engine.projectiles).toHaveLength(0);
    } finally {
      dispose();
      useGameStore.setState({ arsenalOpen: false, pauseOpen: false });
    }
  });

  it('removes the Game Master caption after it fades out', () => {
    vi.useFakeTimers();
    // Gloomworm's box only shows over a match (and its results), never over the menus
    const prevScreen = useGameStore.getState().screen;
    useGameStore.setState({ screen: 'playing' });
    try {
      const el = mount(<GamemasterOverlay />);
      act(() => { narratorEngine.play('battle_start', { force: true }); });
      expect(el.querySelector('[role="status"]')).not.toBeNull();

      act(() => { vi.advanceTimersByTime(7000); });
      expect(el.querySelector('[role="status"]')?.classList.contains('opacity-0')).toBe(true);

      act(() => { vi.advanceTimersByTime(500); });
      expect(el.querySelector('[role="status"]')).toBeNull();
    } finally {
      useGameStore.setState({ screen: prevScreen });
      vi.useRealTimers();
    }
  });

  it('renders utility weapon icons from their WebP sprites', () => {
    const el = mount(
      <>
        <WeaponSpriteIcon weaponId="protect" fallbackGlyph="shield" />
        <WeaponSpriteIcon weaponId="heal_pulse" fallbackGlyph="sparkles" />
        <WeaponSpriteIcon weaponId="rock_girder" fallbackGlyph="anchor" />
      </>,
    );

    expect(el.querySelectorAll('svg')).toHaveLength(0);
    const sources = Array.from(el.querySelectorAll('img')).map((img) => img.getAttribute('src'));
    expect(sources).toHaveLength(3);
    expect(sources[0]).toContain('/weapons/icons/protect.webp');
    expect(sources[1]).toContain('/weapons/icons/heal_pulse.webp');
    expect(sources[2]).toContain('/weapons/icons/rock_girder.webp');
  });

  it('switches the main menu logo and hero URLs to 4K Ultra HD assets when particleQuality is ultra', () => {
    const prevQuality = useGameStore.getState().particleQuality;
    try {
      useGameStore.setState({ particleQuality: 'high' });
      const el = mount(<PokeWormsLogo />);
      expect(el.querySelector('img')?.getAttribute('src')).toContain('sprites/ui/logo.webp');

      act(() => {
        useGameStore.setState({ particleQuality: 'ultra' });
      });
      expect(el.querySelector('img')?.getAttribute('src')).toContain('sprites/ui/logo_ultra.webp');

      // Falls back cleanly to standard logo if ultra asset errors
      act(() => {
        el.querySelector('img')?.dispatchEvent(new Event('error'));
      });
      expect(el.querySelector('img')?.getAttribute('src')).toContain('sprites/ui/logo.webp');

      expect(getMenuHeroUrl('charizorm', false)).toContain('sprites/worms/charizorm.webp');
      expect(getMenuHeroUrl('charizorm', true)).toContain('sprites/worms/charizorm_ultra.webp');
      expect(getMenuHeroUrl('pikaworm', true)).toContain('sprites/worms/pikaworm_ultra.webp');
    } finally {
      useGameStore.setState({ particleQuality: prevQuality });
    }
  });

  it('renders ConfirmDialog and invokes onCancel / onConfirm callbacks', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    const el = mount(
      React.createElement(ConfirmDialog, {
        open: true,
        title: 'Expulsar jugador',
        message: '¿Expulsar a Gary de la sala?',
        confirmLabel: 'Expulsar',
        danger: true,
        onCancel,
        onConfirm,
      }),
    );

    expect(el.textContent).toContain('Expulsar jugador');
    expect(el.textContent).toContain('¿Expulsar a Gary de la sala?');

    const buttons = Array.from(el.querySelectorAll('button'));
    const confirmBtn = buttons.find((b) => b.textContent?.includes('Expulsar'));
    const cancelBtn = buttons.find((b) => b.textContent?.includes('Cancelar'));
    expect(confirmBtn).toBeTruthy();
    expect(cancelBtn).toBeTruthy();

    act(() => {
      cancelBtn!.click();
      confirmBtn!.click();
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('displays super-effective (↑) and not-very-effective (↓) badges in WeaponArsenal', () => {
    const onSelectWeapon = vi.fn();
    const el = mount(
      React.createElement(WeaponArsenal, {
        open: true,
        ammo: createInitialAmmo(),
        selectedWeapon: 'flamethrower',
        turnCount: 5,
        nearestEnemyType: 'grass',
        nearestEnemyName: 'Bulbaworm',
        grenadeFuse: 3,
        onSelectWeapon,
        onSetFuse: () => {},
        onClose: () => {},
      }),
    );

    expect(el.textContent).toContain('↑×1.75');
    expect(el.textContent).toContain('↓×0.6');
  });

  it('offers to restart an untimed story puzzle once every tool is spent', async () => {
    await loadStoryLevels();
    const restartSameSeed = vi.fn();
    const engine = new GameEngine(createPracticeConfig());
    useGameStore.setState({
      photoMode: false,
      arsenalOpen: false,
      restartSameSeed,
      activeMatchConfig: { ...engine.config, practice: false, tutorial: false, story: { levelId: '10-3B' } } as never,
    });
    const props = {
      canControlOverride: true,
      minimapRef: { current: null },
      fpsRef: { current: null },
      onMinimapClick: vi.fn(),
      onCenterCamera: vi.fn(),
      onSetFuse: vi.fn(),
      onToggleAirstrikeDir: vi.fn(),
      onTouchInput: vi.fn(),
      onResetInputs: vi.fn(),
    };
    const base = { ...engine.getHudSnapshot(), phase: 'PLAYER_CONTROL' as const, activeTeamController: 'human' as const };
    const empty = Object.fromEntries(Object.keys(base.activeTeamAmmo).map((k) => [k, 0]));
    const stuck = mount(React.createElement(GameHUD, { ...props, hud: { ...base, activeTeamAmmo: empty } as never }));
    const restart = [...stuck.querySelectorAll('button')].find((b) => b.textContent === 'Reiniciar nivel');
    expect(restart).toBeTruthy();
    act(() => restart!.click());
    expect(restartSameSeed).toHaveBeenCalledTimes(1);

    const armed = mount(React.createElement(GameHUD, { ...props, hud: { ...base, activeTeamAmmo: { ...empty, vine_whip: 1 } } as never }));
    expect(armed.textContent).not.toContain('Reiniciar nivel');
  });

  it('does not label a remote human as CPU or offer the arsenal during their shot', () => {
    useGameStore.setState({ photoMode: false });
    const engine = new GameEngine(createPracticeConfig());
    const el = mount(React.createElement(GameHUD, {
      hud: { ...engine.getHudSnapshot(), phase: 'ACTION_ACTIVE', activeTeamController: 'human' },
      canControlOverride: false,
      minimapRef: { current: null },
      fpsRef: { current: null },
      onMinimapClick: vi.fn(),
      onCenterCamera: vi.fn(),
      onSetFuse: vi.fn(),
      onToggleAirstrikeDir: vi.fn(),
      onTouchInput: vi.fn(),
      onResetInputs: vi.fn(),
    }));
    expect(el.textContent).not.toContain('(CPU)');
    expect(el.querySelector<HTMLButtonElement>('[aria-label*="abrir arsenal"]')?.disabled).toBe(true);
  });

  it('renders GameHUD without a Turn-1 controls bar, with Repeat Last Shot button, and Photo Mode toolbar', () => {
    useGameStore.setState({
      photoMode: false,
      arsenalOpen: false,
    });

    const engine = new GameEngine({
      seed: 4242,
      biome: 'kanto_meadow',
      topography: 'islands',
      turnTime: 30,
      suddenDeathTurn: 12,
      crateFrequency: 0.4,
      scheme: 'classic',
      humanFirst: true,
      teams: [
        {
          id: 'team_1',
          name: 'Equipo Rojo',
          color: '#EF4444',
          controller: 'human',
          members: [{ name: 'Charizorm', skinId: 'charizorm' }],
        },
        {
          id: 'team_2',
          name: 'Equipo Azul',
          color: '#3B82F6',
          controller: 'ai_trainer',
          members: [{ name: 'Venuworm', skinId: 'venuworm' }],
        },
      ],
    });
    const hud = {
      ...engine.getHudSnapshot(),
      phase: 'PLAYER_CONTROL' as const,
      turnCount: 1,
      lastShotAvailable: true,
    };

    const el = mount(
      React.createElement(GameHUD, {
        hud,
        minimapRef: { current: null },
        fpsRef: { current: null },
        onMinimapClick: () => {},
        onCenterCamera: () => {},
        onSetFuse: () => {},
        onToggleAirstrikeDir: () => {},
        onRepeatLastShot: () => {},
        onCapturePhoto: () => {},
        onTouchInput: () => {},
        onResetInputs: () => {},
      }),
    );

    // The first-turn controls strip is gone: it covered too much of the screen on phones
    expect(el.textContent).not.toContain('Disparar');
    expect(el.textContent).toContain('Repetir');

    act(() => {
      useGameStore.setState({ photoMode: true });
    });
    expect(el.textContent).toContain('Modo Foto');
    expect(el.textContent).toContain('Capturar PNG');
  });

  it('preloads menu destinations and transitions synchronously into Story once levels are loaded', async () => {
    preloadMenuDestinations();
    preloadStoryDestination();
    await loadStoryLevels();
    expect(storyLevelsLoaded()).toBe(true);

    const prevScreen = useGameStore.getState().screen;
    try {
      useGameStore.setState({ screen: 'menu' });
      // Synchronous transition: screen updates immediately without waiting a microtask
      useGameStore.getState().openStory();
      expect(useGameStore.getState().screen).toBe('story');
    } finally {
      useGameStore.setState({ screen: prevScreen });
    }
  });
});
