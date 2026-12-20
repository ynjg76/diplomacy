// Dominion server: one Express app that serves the game API, the map and the built client,
// and runs the daily tick.
import express from 'express';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import { randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateMap } from '../shared/mapgen.ts';
import { Game, GameError, newDb, nextTick, type Db } from '../shared/game.ts';
import { supabaseRpc } from './rpc.ts';
import { FileStore, PgStore, saver, type Store } from './store.ts';
import { SupabaseAuth } from './auth.ts';

const scrypt = promisify(_scrypt) as (p: string, s: Buffer, l: number) => Promise<Buffer>;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// settings from .env if present (Node 20.12+); real environment variables win
try { process.loadEnvFile(path.join(root, '.env')); } catch { /* no .env */ }
const DATA_DIR = process.env.DATA_DIR || path.join(root, 'data');
const PORT = Number(process.env.PORT || 8787);
const SEED = Number(process.env.MAP_SEED || 7031);
const BOTS = Number(process.env.BOTS ?? 2);
const [tickH, tickM] = (process.env.TICK_UTC || '20:00').split(':').map(Number);
const EVERY = Number(process.env.TICK_EVERY_MINUTES || 0);
const OPEN_TICK = (process.env.OPEN_TICK ?? '0') === '1';
const DATABASE_URL = process.env.DATABASE_URL || '';
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '';
if (SUPABASE_URL && !SUPABASE_KEY) throw new Error('SUPABASE_URL is set but SUPABASE_PUBLISHABLE_KEY is missing.');

// Logins: Supabase Auth when configured, otherwise the prototype's own accounts.
const supa = SUPABASE_URL ? new SupabaseAuth(SUPABASE_URL, SUPABASE_KEY) : null;
// Storage: Postgres (Supabase) when DATABASE_URL is set, otherwise data/world.json.
const store: Store = DATABASE_URL ? new PgStore(DATABASE_URL, process.env.WORLD_ID || 'main') : new FileStore(DATA_DIR);

console.log('Generating Veyra…');
const { map } = generateMap(SEED);
const mapJson = JSON.stringify(map);

let db: Db;
let fresh = false;
const loaded = await store.load();
if (loaded) {
  db = loaded;
  if (db.mapSeed !== SEED) throw new Error(`The saved world was made with map seed ${db.mapSeed}; start a fresh world or set MAP_SEED.`);
} else {
  db = newDb(map, Date.now(), { tickHourUtc: tickH, tickMinuteUtc: tickM || 0, tickEveryMinutes: EVERY, openTick: OPEN_TICK });
  fresh = true;
}
// env overrides persisted settings so the schedule can be changed by restarting
if (process.env.TICK_UTC || process.env.TICK_EVERY_MINUTES || process.env.OPEN_TICK) {
  db.settings = { ...db.settings, tickHourUtc: tickH, tickMinuteUtc: tickM || 0, tickEveryMinutes: EVERY, openTick: OPEN_TICK };
  db.world.nextTickAt = nextTick(db.settings, Date.now());
}

const saves = saver(store, () => db);
const game = new Game(db, map, {
  now: () => Date.now(),
  token: () => randomBytes(24).toString('base64url'),
  hash: async (p) => { const salt = randomBytes(16); const h = await scrypt(p, salt, 32); return `scrypt$${salt.toString('hex')}$${h.toString('hex')}`; },
  verify: async (p, stored) => {
    const [, s, h] = stored.split('$');
    if (!s || !h) return false;
    const got = await scrypt(p, Buffer.from(s, 'hex'), 32);
    return timingSafeEqual(got, Buffer.from(h, 'hex'));
  },
  save: saves.schedule,
});
if (fresh) { game.seedBots(BOTS); await saves.flush(); console.log(`New world created with ${BOTS} computer-run nations.`); }
console.log(`World kept in ${store.label}. Logins: ${supa ? 'Supabase Auth' : 'local accounts'}.`);

const app = express();
app.disable('x-powered-by');
app.use(compression());
app.use(cookieParser());
app.use(express.json({ limit: '64kb' }));

app.get('/api/map', (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.setHeader('ETag', map.version);
  if (req.headers['if-none-match'] === map.version) return res.status(304).end();
  res.send(mapJson);
});

// naive rate limit for auth endpoints
const hits = new Map<string, number[]>();
function limited(ip: string, max: number) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => t > now - 60000);
  list.push(now); hits.set(ip, list);
  return list.length > max;
}

app.post('/api/rpc/:method', async (req, res) => {
  const method = req.params.method;
  try {
    if (supa) {
      // Supabase mode: the browser signs in with Supabase and sends its access token.
      const bearer = /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1];
      const who = await supa.verify(bearer);
      if (bearer && !who) return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
      if (method === 'claimName' && limited(req.ip || 'x', 10)) return res.status(429).json({ error: 'Too many attempts. Wait a minute.' });
      return res.json({ result: await supabaseRpc(game, method, req.body?.args, who) });
    }
    // Local accounts (prototype): httpOnly session cookie.
    const token = typeof req.cookies?.ob_session === 'string' ? req.cookies.ob_session : undefined;
    if ((method === 'login' || method === 'signup') && limited(req.ip || 'x', 10)) return res.status(429).json({ error: 'Too many attempts. Wait a minute.' });
    const out = await game.call(method, token, req.body?.args);
    if ((method === 'login' || method === 'signup') && out?.token) {
      res.cookie('ob_session', out.token, { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 60, secure: req.secure });
      return res.json({ result: { me: out.me } });
    }
    if (method === 'logout') res.clearCookie('ob_session');
    res.json({ result: out ?? null });
  } catch (e) {
    if (e instanceof GameError) return res.status(400).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  }
});

const dist = path.join(root, 'dist');
if (fs.existsSync(path.join(dist, 'index.html'))) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

setInterval(() => { try { if (game.maybeTick()) console.log(`Day ${db.world.day - 1} resolved.`); } catch (e) { console.error('tick failed', e); } }, 5000);
const shutdown = async () => { await saves.flush(); await store.close(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

app.listen(PORT, () => {
  console.log(`Dominion server on http://localhost:${PORT}`);
  console.log(`Day ${db.world.day}. Next tick ${new Date(db.world.nextTickAt).toISOString()}`);
});
