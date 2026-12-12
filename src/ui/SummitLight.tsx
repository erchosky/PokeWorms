import { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';

// Move just the transparent foreground planes. The illustration stays registered
// to the platform under the characters, including on portrait phones.
export function SummitLight() {
  const ultra = useGameStore(s => s.particleQuality === 'ultra');
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = layer.current;
    if (!node || !ultra) return;
    const motion = matchMedia('(prefers-reduced-motion: no-preference) and (pointer: fine)');
    const move = (e: PointerEvent) => {
      if (!motion.matches) return;
      node.style.transform = `translate(${(e.clientX / innerWidth - .5) * 24}px, ${(e.clientY / innerHeight - .5) * 15}px)`;
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, [ultra]);
  if (!ultra) return null;
  return (
    <div className="summit-light" ref={layer}>
      <div className="sunburst" />
      {Array.from({ length: 16 }, (_, i) => (
        <i key={i} style={{
          left: (i * 37 % 98) + '%', top: (i * 61 % 92) + '%',
          animationDelay: -i * .71 + 's', animationDuration: 7 + i % 6 + 's',
        }} />
      ))}
    </div>
  );
}
