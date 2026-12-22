// Postgres (Supabase) storage for the game, schema `oathbound` (supabase/migrations/).
// The fast-changing core of the world (units, owners, nations, orders, coalitions, settings,
// read markers) is one JSONB row per world, rewritten on save. Things that only grow (players,
// chat messages, daily reports) get their own tables and are written incrementally, so a save
// stays small however long the world runs.
// Used by the Node server (PgStore, long-lived) and by the Supabase Edge Function (one load and
// save per request, under a row lock). Keep this file free of Node-only imports.
import postgres from 'postgres';
import type { Db, DayReport, Message, User } from '../shared/game.ts';

type Sql = postgres.Sql | postgres.TransactionSql;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What is already in the database, so a save writes only what changed. */
export interface Marks { users: Map<string, string>; lastMessageId: number; lastReportDay: number }
export interface LoadOptions { messages?: number; reports?: number; lock?: boolean }

export function connect(url: string, max = 4) {
  // prepare:false keeps it compatible with Supabase's transaction pooler (port 6543)
  return postgres(url, { prepare: false, max, idle_timeout: 30, onnotice: () => {} });
}

export async function loadDb(sql: Sql, worldId: string, o: LoadOptions = {}): Promise<{ db: Db | null; marks: Marks }> {
  const marks: Marks = { users: new Map(), lastMessageId: 0, lastReportDay: 0 };
  // a transaction-scoped advisory lock also covers the moment a world is first created
  if (o.lock) await sql`select pg_advisory_xact_lock(hashtext('oathbound:' || ${worldId}))`;
  const [row] = await sql`select state from oathbound.worlds where id = ${worldId}`;
  if (!row) return { db: null, marks };
  const state = row.state as Omit<Db, 'users' | 'messages' | 'reports'>;
  const players = await sql`select * from oathbound.players where world_id = ${worldId} order by created_at, id`;
  const msgs = await sql`select * from (select id, channel, sender, body, at from oathbound.messages where world_id = ${worldId}
    order by id desc limit ${o.messages ?? 5000}) m order by id`;
  const reps = await sql`select report from (select day, report from oathbound.day_reports where world_id = ${worldId}
    order by day desc limit ${o.reports ?? 100000}) r order by day`;
  const users: User[] = players.map((p) => ({
    id: p.id, username: p.username, email: p.email ?? '', hash: p.password_hash ?? '', isAdmin: p.is_admin,
    createdAt: new Date(p.created_at).getTime(), nationId: p.nation_id,
  }));
  const messages: Message[] = msgs.map((m) => ({ id: m.id, channel: m.channel, from: m.sender, body: m.body, at: new Date(m.at).getTime() }));
  const reports = reps.map((r) => r.report as DayReport);
  for (const u of users) marks.users.set(u.id, JSON.stringify(u));
  // message ids are allocated from the saved counter (state.nextMessageId); only newer ones get written
  marks.lastMessageId = Math.max(0, (state.nextMessageId ?? 1) - 1);
  marks.lastReportDay = reports.length ? reports[reports.length - 1].day : 0;
  const [{ maxday }] = await sql`select coalesce(max(day), 0)::int as maxday from oathbound.day_reports where world_id = ${worldId}`;
  marks.lastReportDay = Math.max(marks.lastReportDay, maxday);
  return { db: { ...state, users, messages, reports } as Db, marks };
}

/** Writes what changed since `marks` and advances them. Run it inside a transaction. */
export async function saveDb(sql: Sql, worldId: string, db: Db, marks: Marks) {
  const { users, messages, reports, purge, ...state } = db;
  // snapshot now: the game can keep changing while the write is in flight
  const changed = users.map((u) => ({ u: { ...u }, json: JSON.stringify(u) })).filter((x) => marks.users.get(x.u.id) !== x.json);
  const stateJson = JSON.parse(JSON.stringify(state));
  const newMessages = messages.filter((m) => m.id > marks.lastMessageId).map((m) => ({ ...m }));
  const drop = { users: [...(purge?.users ?? [])], senders: [...(purge?.senders ?? [])], messages: [...(purge?.messages ?? [])] };
  const newReports = reports.filter((r) => r.day > marks.lastReportDay).map((r) => JSON.parse(JSON.stringify(r)) as DayReport);
  await sql`insert into oathbound.worlds (id, map_seed, state, updated_at)
    values (${worldId}, ${db.mapSeed}, ${sql.json(stateJson)}, now())
    on conflict (id) do update set state = excluded.state, map_seed = excluded.map_seed, updated_at = now()`;
  for (const { u } of changed) {
    const authId = UUID.test(u.id) ? u.id : null;
    await sql`insert into oathbound.players (world_id, id, auth_user_id, username, email, password_hash, is_admin, nation_id, created_at)
      values (${worldId}, ${u.id}, ${authId}, ${u.username}, ${u.email || null}, ${u.hash || null}, ${u.isAdmin}, ${u.nationId}, ${new Date(u.createdAt)})
      on conflict (world_id, id) do update set username = excluded.username, email = excluded.email, password_hash = excluded.password_hash,
        is_admin = excluded.is_admin, nation_id = excluded.nation_id`;
  }
  if (newMessages.length) {
    const rows = newMessages.map((m) => ({ world_id: worldId, id: m.id, channel: m.channel, sender: m.from, body: m.body, at: new Date(m.at) }));
    await sql`insert into oathbound.messages ${sql(rows, 'world_id', 'id', 'channel', 'sender', 'body', 'at')} on conflict do nothing`;
  }
  for (const r of newReports) {
    await sql`insert into oathbound.day_reports (world_id, day, resolved_at, report)
      values (${worldId}, ${r.day}, ${new Date(r.resolvedAt)}, ${sql.json(r as any)})
      on conflict (world_id, day) do update set report = excluded.report, resolved_at = excluded.resolved_at`;
  }
  // Deleted accounts and removed messages. Only recent chat is loaded, so older rows go by sender. The
  // login itself lives in Supabase Auth; deleting it here keeps both in one transaction.
  if (drop.senders.length) await sql`delete from oathbound.messages where world_id = ${worldId} and sender = any(${drop.senders})`;
  if (drop.messages.length) await sql`delete from oathbound.messages where world_id = ${worldId} and id = any(${drop.messages})`;
  if (drop.users.length) {
    await sql`delete from oathbound.players where world_id = ${worldId} and id = any(${drop.users})`;
    const logins = drop.users.filter((id) => UUID.test(id));
    if (logins.length) await sql`delete from auth.users where id = any(${logins}::uuid[])`;
  }
  if (purge) {
    purge.users = purge.users.filter((x) => !drop.users.includes(x));
    purge.senders = purge.senders.filter((x) => !drop.senders.includes(x));
    purge.messages = purge.messages.filter((x) => !drop.messages.includes(x));
  }
  for (const id of drop.users) marks.users.delete(id);
  for (const { u, json } of changed) marks.users.set(u.id, json);
  if (newMessages.length) marks.lastMessageId = newMessages[newMessages.length - 1].id;
  if (newReports.length) marks.lastReportDay = newReports[newReports.length - 1].day;
}

/** Long-lived store for the Node server: the whole world stays in memory between saves. */
export class PgStore {
  readonly label = 'Postgres (schema oathbound)';
  private sql: postgres.Sql;
  private marks: Marks = { users: new Map(), lastMessageId: 0, lastReportDay: 0 };
  constructor(url: string, private worldId = 'main') { this.sql = connect(url); }
  async load() { const r = await loadDb(this.sql, this.worldId); this.marks = r.marks; return r.db; }
  async save(db: Db) { await this.sql.begin((tx) => saveDb(tx, this.worldId, db, this.marks)); }
  async close() { await this.sql.end({ timeout: 5 }); }
}
