import { createElement, lazy, useState, type ComponentProps, type ComponentType } from 'react';

/**
 * `React.lazy` with two fixes for instant-feeling buttons:
 *
 * 1. Once the chunk has loaded, the component renders synchronously. A plain `lazy()` component
 *    always suspends on its first render (even when its module was already prefetched), and
 *    React 19 then throttles revealing the Suspense content by ~300 ms: tapping "Pokédex" or
 *    "Ajustes" showed nothing for a third of a second.
 * 2. `preload()` starts (or reuses) the download so screens can be warmed up ahead of the tap.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- generic component props
export function lazyWithPreload<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
): ComponentType<ComponentProps<T>> & { preload: () => Promise<unknown> } {
  let loaded: T | null = null;
  let pending: Promise<{ default: T }> | null = null;
  const load = () => {
    pending ??= factory().then(
      (mod) => {
        loaded = mod.default;
        return mod;
      },
      (err: unknown) => {
        // Let a later attempt retry (e.g. after a network blip)
        pending = null;
        throw err;
      },
    );
    return pending;
  };
  const Lazy = lazy(load);
  const Preloadable = (props: ComponentProps<T>) => {
    // Chosen once per mount: swapping Lazy -> loaded later would remount the subtree and lose its state
    const [Component] = useState<ComponentType<ComponentProps<T>>>(
      () => (loaded ?? Lazy) as ComponentType<ComponentProps<T>>,
    );
    return createElement(Component, props);
  };
  Preloadable.preload = () => load().catch(() => undefined);
  return Preloadable;
}
