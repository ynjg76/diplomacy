import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { generateMap, type GameMap } from '../src/shared/mapgen.ts';
import { Game, newDb, type Db } from '../src/shared/game.ts';
import { supabaseRpc, READ_ONLY } from '../src/server/rpc.ts';
import { connect, loadDb, saveDb } from '../src/server/pgstore.ts';

let map: GameMap;
beforeAll(() => { map = generateMap(7031).map; });
const flag = { field: '#aa3333', division: 'plain', second: '#ffffff', charge: 'none', chargeColor: '#ffffff' };
const uid = (n: number) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const ADA = { uid: uid(1) }, BO = { uid: uid(2) }, CY = { uid: uid(3) };

function setup(db?: Db) {
  let now = Date.UTC(2026, 11, 17, 10), n = 0, saves = 0;
  const fresh = !db;
  db ??= newDb(map, now, { autoResolve: false });
  const g = new Game(db, map, { now: () => now, hash: async () => '', verify: async () => false, token: () => 'tok' + n++, save: () => { saves++; } });
  if (fresh) {
    g.addExternalUser(ADA.uid, 'ada@x.io', 'Ada');
    g.addExternalUser(BO.uid, 'bo@x.io', 'Bo');
    g.addExternalUser(CY.uid, 'cy@x.io', 'Cy');
  }
  const call = (who: { uid: string } | undefined, method: string, args: any = {}) => g.call(method, who, args) as Promise<any>;
  const found = async (who: { uid: string }, name: string, roomId?: string): Promise<number> => {
    const spot = (await call(who, 'startSpots', { culture: 'keshi', roomId }))[0];
    return (await call(who, 'found', { culture: 'keshi', region: spot.region, name, color: '#aa3333', flag, motto: 'My motto', roomId })).nation.id;
  };
  return { g, db, call, found, advance: (ms: number) => { now += ms; }, saves: () => saves };
}
/** A private world hosted by Bo, with Cy (and Ada) in it. */
async function room(s: ReturnType<typeof setup>, ada = false) {
  const { id: roomId } = await s.call(BO, 'createWorld', { name: 'Den' });
  const { invite, db } = s.db.rooms!.find((r) => r.id === roomId)!;
  await s.call(CY, 'joinWorld', { invite });
  if (ada) await s.call(ADA, 'joinWorld', { invite });
  db.settings.autoResolve = false;
  return { roomId, invite, db };
}

describe('muting', () => {
  it('hides a player everywhere for the one who muted them, and nobody else', async () => {
    const s = setup();
    const [a, b] = [await s.found(ADA, 'Adaland'), await s.found(BO, 'Boland')];
    await s.found(CY, 'Cyland');
    await s.call(BO, 'send', { to: a, body: 'psst' });
    await s.call(BO, 'send', { channel: 'world', body: 'loud' });
    expect((await s.call(ADA, 'myState')).unread).toBe(1);
    await s.call(ADA, 'mute', { nation: b });
    const seen = async (who: any) => (await s.call(who, 'messages', { channel: 'world' })).map((m: any) => m.body);
    expect(await seen(ADA)).not.toContain('loud');
    expect(await seen(CY)).toContain('loud');
    expect(await s.call(ADA, 'myState')).toMatchObject({ unread: 0, muted: [b] });
    expect((await s.call(ADA, 'channels')).some((c: any) => c.kind === 'dm')).toBe(false);
    await expect(s.call(ADA, 'send', { to: b, body: 'hi' })).rejects.toThrow(/muted/);
    await s.call(BO, 'send', { to: a, body: 'still allowed, never told' });
    expect(await s.call(ADA, 'myMutes')).toEqual([{ id: BO.uid, username: 'Bo' }]);
    await s.call(ADA, 'unmute', { user: BO.uid });
    expect(await seen(ADA)).toContain('loud');
  });

  it('follows the player into private worlds', async () => {
    const s = setup();
    const { roomId } = await room(s);
    const b = await s.found(BO, 'Boden', roomId);
    await s.found(CY, 'Cyden', roomId);
    await s.found(CY, 'Cyland');
    const terra = await s.found(BO, 'Boland');
    await s.call(CY, 'mute', { nation: terra });
    await s.call(BO, 'send', { channel: 'world', body: 'loud', roomId });
    expect((await s.call(CY, 'messages', { channel: 'world', roomId })).some((m: any) => m.from === b)).toBe(false);
    await expect(s.call(CY, 'mute', { nation: 999, roomId })).rejects.toThrow(/No such/);
  });

  it('refuses yourself and computer nations', async () => {
    const s = setup();
    s.g.seedBots(1);
    const a = await s.found(ADA, 'Adaland');
    await expect(s.call(ADA, 'mute', { nation: a })).rejects.toThrow(/you/);
    await expect(s.call(ADA, 'mute', { nation: 1 })).rejects.toThrow(/computer/);
  });
});

describe('reporting', () => {
  it('sends a copy of the message to the admins, and lets them close it', async () => {
    const s = setup();
    await s.found(ADA, 'Adaland'); await s.found(BO, 'Boland');
    const c = await s.found(CY, 'Cyland');
    await s.call(BO, 'send', { to: c, body: 'nasty' });
    const id = s.db.messages.at(-1)!.id;
    await expect(s.call(ADA, 'report', { message: id, reason: 'abuse' })).rejects.toThrow(/no longer/); // not her thread
    await expect(s.call(CY, 'report', { message: id, reason: 'constructor' })).rejects.toThrow(/reason/);
    await s.call(CY, 'report', { message: id, reason: 'abuse', note: 'again' });
    await expect(s.call(CY, 'report', { message: id, reason: 'abuse' })).rejects.toThrow(/already/);
    await expect(s.call(CY, 'adminReports')).rejects.toThrow(/admin/);
    expect((await s.call(ADA, 'myState')).openReports).toBe(1);
    const [r] = await s.call(ADA, 'adminReports');
    expect(r).toMatchObject({ byName: 'Cy', againstName: 'Bo', reason: 'abuse', note: 'again', shown: true, earlier: 0, message: { body: 'nasty' } });
    await s.call(ADA, 'adminRemoveMessage', { id });
    expect(s.db.messages.some((m) => m.id === id)).toBe(false);
    await s.call(ADA, 'adminCloseReport', { id: r.id });
    expect(await s.call(ADA, 'adminReports')).toEqual([]);
    s.advance(91 * 86400000); s.db.world.nextTickAt = Infinity;
    await s.call(CY, 'report', { nation: s.db.users[1].nationId, reason: 'name' });
    expect(s.db.reported!.map((x) => x.reason)).toEqual(['name']); // the old one was erased
  });

  it('takes a report about a private world’s host to the public world’s admins', async () => {
    const s = setup();
    const { roomId, db } = await room(s, true);
    const b = await s.found(BO, 'Boden', roomId);
    const c = await s.found(CY, 'Cyden', roomId);
    await s.call(CY, 'report', { nation: b, reason: 'abuse', roomId });
    expect(db.reported ?? []).toEqual([]);
    expect((await s.call(ADA, 'adminReports'))[0]).toMatchObject({ world: 'Den', againstName: 'Bo' });
    await s.call(ADA, 'report', { nation: c, reason: 'spam', roomId });
    expect((await s.call(BO, 'adminReports', { roomId }))[0]).toMatchObject({ byName: 'Ada', againstName: 'Cy' });
  });

  it('never hands an admin a report about themselves, and caps reports per day', async () => {
    const s = setup();
    const a = await s.found(ADA, 'Adaland');
    await s.found(BO, 'Boland');
    await s.call(BO, 'report', { nation: a, reason: 'abuse' });
    expect(await s.call(ADA, 'adminReports')).toEqual([]);
    for (let i = 0; i < 19; i++) s.db.reported!.push({ ...s.db.reported![0], id: 50 + i, message: { id: 900 + i, channel: 'world', body: '', at: 0 } });
    await expect(s.call(BO, 'report', { nation: a, reason: 'spam' })).rejects.toThrow(/already/);
    s.db.reported![0].closedAt = 1; s.db.reported![0].closedAt = s.g.deps.now();
    await expect(s.call(BO, 'report', { nation: a, reason: 'spam' })).rejects.toThrow(/20 reports/);
  });
});

describe('admin actions', () => {
  it('blocks a player from every way of writing, for a while', async () => {
    const s = setup();
    const a = await s.found(ADA, 'Adaland');
    await s.found(BO, 'Boland');
    await expect(s.call(BO, 'adminSilence', { user: ADA.uid, hours: 1 })).rejects.toThrow(/admin/);
    await s.call(ADA, 'adminSilence', { user: BO.uid, hours: 24 });
    for (const [m, args] of [['send', { channel: 'world', body: 'x' }], ['createCoalition', { name: 'Rude' }], ['inviteToCoalition', { nation: a }]] as const) {
      await expect(s.call(BO, m, args)).rejects.toThrow(/blocked you from chat/);
    }
    await s.call(BO, 'setReady', { ready: true }); // still plays
    s.db.world.nextTickAt = Infinity; s.advance(25 * 3600000);
    await s.call(BO, 'send', { channel: 'world', body: 'back' });
  });

  it('kicks from a private world for good, keeping the nation on the map', async () => {
    const s = setup();
    const { roomId, invite, db } = await room(s, true);
    const c = await s.found(CY, 'Rude Name', roomId);
    await s.call(CY, 'createCoalition', { name: 'Pact', roomId });
    const land = db.world.owner.filter((o) => o === c).length;
    await expect(s.call(ADA, 'adminKick', { user: CY.uid, roomId })).rejects.toThrow(/admin/);
    await expect(s.call(BO, 'adminKick', { user: BO.uid, roomId })).rejects.toThrow(/yourself/);
    await s.call(BO, 'adminKick', { user: CY.uid, rename: true, roomId });
    const n = db.world.nations.find((x) => x.id === c)!;
    expect(n).toMatchObject({ owner: null, bot: true, status: 'active', motto: '' });
    expect(n.name).not.toBe('Rude Name');
    expect(db.coalitions).toEqual([]);
    expect(db.world.owner.filter((o) => o === c).length).toBe(land);
    await expect(s.call(CY, 'me', { roomId })).rejects.toThrow('Select a world you belong to.'); // the page then leaves the world
    await expect(s.call(CY, 'joinWorld', { invite })).rejects.toThrow(/removed you/);
    expect(await s.call(CY, 'listWorlds')).toEqual([]);
    await s.call(BO, 'resolveNow', { roomId }); // the computer can lead it
    expect((await s.call(BO, 'adminPlayers', { roomId })).removed).toMatchObject([{ id: CY.uid, username: 'Cy' }]);
    await s.call(BO, 'adminLetBack', { user: CY.uid, roomId });
    await s.call(CY, 'joinWorld', { invite });
    await s.found(CY, 'Fresh Start', roomId);
  });

  it('protects the host and other admins', async () => {
    const s = setup();
    const { roomId } = await room(s);
    await s.call(BO, 'adminSetAdmin', { user: CY.uid, admin: true, roomId });
    await expect(s.call(CY, 'adminSetAdmin', { user: BO.uid, admin: false, roomId })).rejects.toThrow(/host/);
    await expect(s.call(CY, 'adminKick', { user: BO.uid, roomId })).rejects.toThrow(/host/);
    await expect(s.call(BO, 'adminKick', { user: CY.uid, roomId })).rejects.toThrow(/admin rights/);
  });

  it('lets a host without admin tools moderate, and passes on no more than that', async () => {
    const s = setup();
    const { roomId, invite, db } = await room(s, true);
    db.users[0].isAdmin = false;
    const b = await s.found(BO, 'Boden', roomId); await s.found(CY, 'Cyden', roomId);
    expect(await s.call(BO, 'me', { roomId })).toMatchObject({ isAdmin: false, moderates: true });
    expect((await s.call(CY, 'me', { roomId })).moderates).toBe(false);
    await expect(s.call(BO, 'adminAdvance', { roomId })).rejects.toThrow(/admin/);
    await s.call(CY, 'report', { nation: b, reason: 'abuse', roomId });
    expect(s.db.reported).toHaveLength(1); // not to the host themselves
    await s.call(BO, 'adminSilence', { user: CY.uid, hours: 1, roomId });
    await s.call(BO, 'adminKick', { user: CY.uid, roomId });
    await s.call(BO, 'adminLetBack', { user: CY.uid, roomId });
    await s.call(CY, 'joinWorld', { invite });
    await s.call(BO, 'deleteAccount', { confirm: 'delete' });
    expect(db.users[0]).toMatchObject({ isAdmin: false });
  });

  it('suspends the account when removed from the public world', async () => {
    const s = setup();
    const { roomId } = await room(s);
    await s.found(BO, 'Boland');
    await s.call(ADA, 'adminKick', { user: BO.uid });
    expect(await s.call(BO, 'me')).toMatchObject({ suspended: true, nationId: null });
    for (const [m, args] of [['createWorld', { name: 'x' }], ['found', {}], ['mute', { nation: 1 }]] as const) await expect(s.call(BO, m, args)).rejects.toThrow(/suspended/);
    await expect(s.call(BO, 'world', { roomId })).rejects.toThrow(/Select a world/);
    await s.call(ADA, 'adminLetBack', { user: BO.uid });
    expect(await s.call(BO, 'me')).toMatchObject({ suspended: false });
    await s.call(BO, 'world', { roomId });
  });
});

describe('deleting an account', () => {
  it('erases the person everywhere, and leaves their nations to the computer', async () => {
    const s = setup();
    const { roomId, db } = await room(s);
    const b = await s.found(BO, 'Boland'), b2 = await s.found(BO, 'Boden', roomId);
    const c = await s.found(CY, 'Cyland'); await s.found(CY, 'Cyden', roomId);
    await s.call(BO, 'send', { to: c, body: 'secret-1' });
    await s.call(BO, 'send', { channel: 'world', body: 'secret-2', roomId });
    await s.call(CY, 'mute', { nation: b });
    await s.call(CY, 'report', { nation: b, reason: 'abuse' });
    await expect(s.call(BO, 'deleteAccount', {})).rejects.toThrow(/confirm/);
    await s.call(BO, 'deleteAccount', { confirm: 'Delete', roomId });
    const left = JSON.stringify({ ...s.db, gone: 0, purge: 0 });
    for (const trace of [BO.uid, 'bo@x.io', '"Bo"', 'secret-']) expect(left).not.toContain(trace);
    expect(s.db.world.nations.find((n) => n.id === b)).toMatchObject({ name: 'Boland', bot: true, owner: null, status: 'active' });
    expect(db.world.nations.find((n) => n.id === b2)).toMatchObject({ bot: true, owner: null });
    expect(db.users[0]).toMatchObject({ id: CY.uid, isAdmin: true }); // the world Bo hosted passes on
    expect(s.db.purge).toEqual({ users: [BO.uid], senders: [b], messages: [] });
    await s.call(CY, 'world', { roomId });
  });

  it('also erases someone an admin had removed', async () => {
    const s = setup();
    const { roomId, db } = await room(s);
    await s.found(CY, 'Cyden', roomId);
    await s.call(CY, 'send', { channel: 'world', body: 'secret', roomId });
    await s.call(BO, 'adminKick', { user: CY.uid, roomId });
    await s.call(ADA, 'adminKick', { user: CY.uid });
    await s.call(CY, 'deleteAccount', { confirm: 'delete' });
    expect(JSON.stringify(db)).not.toContain(CY.uid);
    expect(JSON.stringify(db)).not.toContain('secret');
  });

  it('deletes a world with nobody left, and keeps an admin on the public one', async () => {
    const s = setup();
    await s.call(BO, 'createWorld', { name: 'Alone' });
    await expect(s.call(ADA, 'deleteAccount', { confirm: 'delete' })).rejects.toThrow(/only admin/);
    await s.call(BO, 'deleteAccount', { confirm: 'delete' });
    expect(s.db.rooms).toEqual([]);
    await s.call(ADA, 'adminSetAdmin', { user: CY.uid, admin: true });
    await s.call(ADA, 'deleteAccount', { confirm: 'delete' });
    expect(s.db.users.map((u) => u.username)).toEqual(['Cy']);
  });

  it('is not undone by an open tab or a restored backup', async () => {
    const s = setup();
    await room(s);
    const backup = structuredClone(s.db);
    const who = { uid: BO.uid, email: 'bo@x.io', username: 'Bo' };
    await supabaseRpc(s.g, 'deleteAccount', { confirm: 'delete' }, who);
    expect(await supabaseRpc(s.g, 'me', {}, who)).toBeNull();
    expect(s.db.users.some((u) => u.id === BO.uid)).toBe(false);
    const again = setup({ ...backup, gone: s.db.gone });
    await again.call(CY, 'me');
    expect(JSON.stringify({ ...again.db, gone: 0, purge: 0 })).not.toContain(BO.uid);
    expect(again.saves()).toBeGreaterThan(0);
    again.db.world.nextTickAt = Infinity; again.advance(31 * 86400000);
    await again.call(CY, 'me');
    expect(again.db.gone).toEqual({});
  });

  it('works before a name was picked', async () => {
    const s = setup();
    const who = { uid: uid(4), email: 'new@x.io' };
    await expect(supabaseRpc(s.g, 'deleteAccount', {}, who)).rejects.toThrow(/confirm/);
    await supabaseRpc(s.g, 'deleteAccount', { confirm: 'delete' }, who);
    expect(s.db.purge!.users).toEqual([who.uid]);
  });
});

it('nothing that changes the world skips the lock', () => {
  for (const m of ['mute', 'unmute', 'report', 'deleteAccount', 'adminKick', 'adminSilence', 'adminRemoveMessage', 'adminCloseReport', 'adminLetBack']) expect(READ_ONLY.has(m)).toBe(false);
});

const URL = process.env.TEST_DATABASE_URL;
describe.skipIf(!URL)('Postgres', () => {
  const sql = URL ? connect(URL) : (null as any);
  const W = 'test-safety-' + Date.now();
  afterAll(async () => { await sql`delete from oathbound.worlds where id = ${W}`; await sql`delete from oathbound.backups where world_id = ${W}`; await sql.end(); });

  it('deletes the rows and the login, backs up, and restores without bringing the person back', async () => {
    const s = setup();
    for (const p of [ADA, BO, CY]) await sql`insert into auth.users (id) values (${p.uid}) on conflict do nothing`;
    const a = await s.found(ADA, 'Adaland'), b = await s.found(BO, 'Boland');
    await s.call(BO, 'send', { channel: 'world', body: 'old secret' });
    await s.call(BO, 'send', { channel: 'world', body: 'secret' });
    await s.call(ADA, 'send', { to: b, body: 'mine' });
    await sql.begin(async (tx: any) => saveDb(tx, W, s.db, (await loadDb(tx, W)).marks));
    await sql`select oathbound.take_backup('test')`;
    const [{ id: backup }] = await sql`select id from oathbound.backups where world_id = ${W}`;

    const edge = (fn: (s: ReturnType<typeof setup>) => Promise<unknown>) => sql.begin(async (tx: any) => {
      const { db, marks } = await loadDb(tx, W, { lock: true, messages: 1 }); // older chat isn't loaded
      await fn(setup(db!));
      await saveDb(tx, W, db!, marks);
    });
    await edge((x) => x.call(BO, 'deleteAccount', { confirm: 'delete' }));
    const senders = async () => (await sql`select distinct sender from oathbound.messages where world_id = ${W} order by 1`).map((r: any) => r.sender);
    const players = async () => (await sql`select username from oathbound.players where world_id = ${W} order by 1`).map((r: any) => r.username);
    expect(await senders()).toEqual([0, a]);
    expect(await players()).toEqual(['Ada', 'Cy']);
    expect((await sql`select 1 from auth.users where id = ${BO.uid}`).length).toBe(0);
    expect((await sql`select state ? 'purge' as p from oathbound.worlds where id = ${W}`)[0].p).toBe(false);

    await sql`select oathbound.restore_backup(${backup})`;
    expect(await players()).toEqual(['Ada', 'Bo', 'Cy']);
    await edge((x) => x.call(ADA, 'me'));
    expect(await players()).toEqual(['Ada', 'Cy']);
    expect(await senders()).toEqual([0, a]);
    expect((await sql`select count(*)::int as n from oathbound.backups where world_id = ${W}`)[0].n).toBe(2);
    await edge((x) => x.call(ADA, 'send', { channel: 'world', body: 'life goes on' }));
  });
});
