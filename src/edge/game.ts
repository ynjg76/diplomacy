// Supabase Edge Function "game": the whole game API for the hosted site (GitHub Pages).
// Each request loads the world from Postgres, runs one game action and saves what changed.
// Writes take a row lock on the world, so two players acting at once never overwrite each other.
// Read-only requests skip the lock. A pg_cron job calls the "tick" action every few minutes so
// the daily resolution happens on time even when nobody is online.
//
// Built into supabase/functions/game/index.ts by `npm run build:edge` (esbuild bundles the
// shared game code), then deployed to Supabase.
import { Game, GameError, newDb, type Db } from '../shared/game.ts';
import type { GameMap } from '../shared/mapgen.ts';
import { connect, loadDb, saveDb } from '../server/pgstore.ts';
import { supabaseRpc, READ_ONLY } from '../server/rpc.ts';
import { SupabaseAuth } from '../server/auth.ts';

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void };

// The planet is ~600 KB of JSON, so it is fetched once per function instance rather than bundled
// (deploys stay small). Generating it here would take ~3 s of CPU, over the Edge limit.
const mapUrl = () => (globalThis as any).OATHBOUND_MAP_URL || Deno.env.get('MAP_URL') || 'https://raw.githubusercontent.com/ynjg76/diplomacy/main/src/client/public/map.json';
let mapPromise: Promise<GameMap> | null = null;
function loadMap() {
  mapPromise ??= fetch(mapUrl()).then((r) => { if (!r.ok) throw new Error(`map fetch ${r.status}`); return r.json() as Promise<GameMap>; })
    .catch((e) => { mapPromise = null; throw e; });
  return mapPromise;
}
let map: GameMap;
const WORLD = Deno.env.get('WORLD_ID') || 'main';
const sql = connect(Deno.env.get('SUPABASE_DB_URL')!, 3);
const auth = new SupabaseAuth(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!);
// Keep only recent history in memory per request; older days stay in the database.
const LOAD = { messages: 1500, reports: 40 };
const OPEN_TICK = (Deno.env.get('OPEN_TICK') ?? '0') === '1';
const BOTS = Number(Deno.env.get('BOTS') ?? 2);

const cors = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') || '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function hex(n: number) { return [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join(''); }
function makeGame(db: Db) {
  const flags = { dirty: false };
  const game = new Game(db, map, {
    now: () => Date.now(), token: () => hex(18),
    hash: async () => { throw new GameError('Sign in through the login page.'); },
    verify: async () => false,
    save: () => { flags.dirty = true; },
  });
  return { game, flags };
}

async function run(method: string, args: unknown, who: Awaited<ReturnType<SupabaseAuth['verify']>>) {
  if (READ_ONLY.has(method) || method === 'tick') {
    const { db } = await loadDb(sql, WORLD, LOAD);
    // no world yet, or the tick is due: both need the locked path below
    if (db && Date.now() < db.world.nextTickAt && !db.rooms?.some(r => Date.now() >= r.db.world.nextTickAt)) {
      if (method === 'tick') return { ticked: false };
      const { game, flags } = makeGame(db);
      const out = await supabaseRpc(game, method, args, who);
      if (!flags.dirty) return out;
      // it changed something (a first-visit profile, say): fall through and redo it under the lock
    }
  }
  return await sql.begin(async (tx) => {
    const loaded = await loadDb(tx, WORLD, { ...LOAD, lock: true });
    const marks = loaded.marks;
    let db = loaded.db;
    let fresh = false;
    if (!db) { db = newDb(map, Date.now(), { openTick: OPEN_TICK }); fresh = true; }
    const { game, flags } = makeGame(db);
    if (fresh) { game.seedBots(BOTS); flags.dirty = true; console.log('Created a new world', WORLD); }
    const out = method === 'tick' ? { ticked: game.maybeTick() } : await supabaseRpc(game, method, args, who);
    if (flags.dirty || method === 'tick' || fresh) await saveDb(tx, WORLD, db, marks);
    return out;
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const method = new URL(req.url).pathname.split('/').pop() || '';
  let body: any = {};
  try { body = await req.json(); } catch { /* empty body */ }
  try {
    map = await loadMap();
    // The browser sends the player's Supabase access token only when someone is signed in.
    const bearer = /^Bearer (.+)$/i.exec(req.headers.get('authorization') || '')?.[1];
    const player = bearer ? await auth.verify(bearer) : null;
    if (bearer && !player) return json({ error: 'Your session has expired. Please log in again.' }, 401);
    const scoped = method.startsWith('private_');
    if (scoped && !body?.args?.roomId) throw new GameError('Select a world you belong to.');
    return json({ result: await run(scoped ? method.slice(8) : method, body?.args ?? {}, player) });
  } catch (e) {
    if (e instanceof GameError) return json({ error: e.message }, 400);
    console.error(e);
    return json({ error: 'Something went wrong on the server.' }, 500);
  }
});
