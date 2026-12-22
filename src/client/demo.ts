// Offline demo: runs the real game service in the browser and keeps the world in
// localStorage, so the prototype can be tried from a single HTML file.
import { generateMap, type GameMap } from '../shared/mapgen.ts';
import { Game, newDb, type Db } from '../shared/game.ts';
import { primeRaster, type Api } from './api.ts';

const KEY = 'oathbound-demo-world';
const mem = new Map<string, string>();
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return mem.get(k) ?? null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { mem.set(k, v); } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { mem.delete(k); } },
};
const TOKEN = 'oathbound-demo-token';

async function pbkdf2(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: 100000 }, key, 256);
  return new Uint8Array(bits);
}
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s: string) => new Uint8Array(s.match(/../g)!.map((h) => parseInt(h, 16)));

export class LocalApi implements Api {
  demo = true;
  private game: Game | null = null;
  private map: GameMap | null = null;
  private init() {
    if (this.game) return this.game;
    const { map, raster } = generateMap(7031);
    primeRaster(map, raster);
    this.map = map;
    let db: Db;
    const saved = store.get(KEY);
    let fresh = false;
    if (saved) db = JSON.parse(saved);
    else { db = newDb(map, Date.now(), { openTick: true }); fresh = true; }
    let t: any = null;
    this.game = new Game(db, map, {
      now: () => Date.now(),
      token: () => hex(crypto.getRandomValues(new Uint8Array(18))),
      hash: async (p) => { const s = crypto.getRandomValues(new Uint8Array(16)); return `pbkdf2$${hex(s)}$${hex(await pbkdf2(p, s))}`; },
      verify: async (p, h) => { const [, s, d] = h.split('$'); return hex(await pbkdf2(p, unhex(s))) === d; },
      save: () => { clearTimeout(t); t = setTimeout(() => { store.set(KEY, JSON.stringify(db)); }, 200); },
    });
    if (fresh) this.game.seedBots(2);
    setInterval(() => this.game!.maybeTick(), 5000);
    return this.game;
  }
  async loadMap() { this.init(); return this.map!; }
  async call<T>(method: string, args?: any): Promise<T> {
    const g = this.init();
    const token = store.get(TOKEN) ?? undefined;
    const out = await g.call(method, token, args);
    if ((method === 'login' || method === 'signup') && out?.token) { store.set(TOKEN, out.token); return { me: out.me } as T; }
    if (method === 'logout' || method === 'deleteAccount') store.del(TOKEN);
    return JSON.parse(JSON.stringify(out ?? null)) as T;
  }
  reset() { store.del(KEY); store.del(TOKEN); location.reload(); }
}
