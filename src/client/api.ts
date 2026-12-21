// Talks to the game. In normal mode that is the Node server; in the self-contained
// demo build the very same game code runs inside the browser.
import { buildRaster, type GameMap } from '../shared/mapgen.ts';

export interface Api {
  demo: boolean;
  /** Present when logins go through Supabase Auth. */
  auth?: import('./supa.ts').AuthExtras;
  call<T = any>(method: string, args?: any): Promise<T>;
  loadMap(): Promise<GameMap>;
}

export class HttpApi implements Api {
  demo = false;
  async call<T>(method: string, args?: any): Promise<T> {
    if (method === 'logout') sessionStorage.removeItem('dominion.room');
    const r = await fetch(`/api/rpc/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ args: { ...args, roomId: sessionStorage.getItem('dominion.room') } }),
    });
    let j: any = null;
    try { j = await r.json(); } catch { /* ignore */ }
    if (j?.error === 'Select a world you belong to.') { sessionStorage.removeItem('dominion.room'); location.reload(); }
    if (!r.ok) throw new Error(j?.error || `Request failed (${r.status})`);
    return j.result as T;
  }
  async loadMap() {
    const r = await fetch('/api/map');
    if (!r.ok) throw new Error('Could not load the map.');
    return (await r.json()) as GameMap;
  }
}

let rasterCache: { version: string; raster: Uint16Array } | null = null;
export function rasterFor(map: GameMap) {
  if (rasterCache?.version === map.version) return rasterCache.raster;
  const raster = buildRaster(map);
  rasterCache = { version: map.version, raster };
  return raster;
}
export function primeRaster(map: GameMap, raster: Uint16Array) { rasterCache = { version: map.version, raster }; }

export async function makeApi(): Promise<Api> {
  if (import.meta.env.VITE_DEMO) {
    const { LocalApi } = await import('./demo.ts');
    return new LocalApi();
  }
  const env = import.meta.env;
  if (env.VITE_SUPABASE_URL) {
    const { SupabaseApi } = await import('./supa.ts');
    const providers = String(env.VITE_AUTH_PROVIDERS || '').split(',').map((s: string) => s.trim()).filter((s: string) => s === 'google' || s === 'discord');
    return new SupabaseApi(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, env.VITE_API_BASE || '/api/rpc', env.VITE_MAP_URL || '/api/map', providers as any);
  }
  return new HttpApi();
}
