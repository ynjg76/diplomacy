import { useEffect, useRef, useState } from 'react';
import { GlobeView } from '../globe/GlobeView.ts';
import { RASTER_W, RASTER_H } from '../../shared/mapgen.ts';
import { useApp } from '../state.tsx';
import { onTheme } from '../theme.ts';

export function GlobeHost({ onReady, autoRotate, interactive = true }: { onReady: (g: GlobeView) => void; autoRotate?: boolean; interactive?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { map, raster } = useApp();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let g: GlobeView;
    try {
      g = new GlobeView(ref.current!, map, raster, RASTER_W, RASTER_H, { autoRotate, interactive });
    } catch (e) {
      // no WebGL (old device, blocked GPU, some remote browsers): keep the rest of the site working
      console.error(e);
      setFailed(true);
      return;
    }
    (window as any).__ob = g; // handy for debugging and browser tests
    onReady(g);
    const off = onTheme((t) => g.setPixel(t === 'pixel'));
    return () => { off(); g.dispose(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);
  if (failed) return (
    <div className="globe-host globe-fallback" role="note">
      <p>The map needs WebGL, which this browser has turned off or does not support. Try another browser, or turn on hardware acceleration in your browser settings.</p>
    </div>
  );
  return <div className="globe-host" ref={ref} />;
}
