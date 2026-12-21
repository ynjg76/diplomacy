import { useEffect, useRef, useState } from 'react';
import { mulberry32 } from '../../shared/rng.ts';

const W = 1200, H = 56;
/** The edge between two bands of the page, drawn like a border between two regions of the map. */
export function Border({ seed }: { seed: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!('IntersectionObserver' in window)) { setSeen(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { rootMargin: '0px 0px -8% 0px' });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, []);
  const r = mulberry32(seed);
  const pts: [number, number][] = [[0, 12 + r() * 32]];
  for (let x = 34 + r() * 50; x < W - 30; x += 34 + r() * 92) pts.push([Math.round(x), Math.round(5 + r() * (H - 10))]);
  pts.push([W, 12 + r() * 32]);
  const line = 'M' + pts.map((p) => p.join(' ')).join('L');
  return (
    <svg ref={ref} className="border" data-seen={seen || undefined} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      <path className="land" d={`${line}V${H + 2}H0z`} />
      <path className="ink" d={line} />
    </svg>
  );
}
