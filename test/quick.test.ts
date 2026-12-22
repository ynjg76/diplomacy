// Quick games: the lobby, the turn clock and the end conditions.
import { describe, expect, it, beforeAll } from 'vitest';
import { generateMap, type GameMap } from '../src/shared/mapgen.ts';
import { Game, newDb } from '../src/shared/game.ts';
import { duration, finishQuick, idleTurns, normalizeQuick, type QuickRules } from '../src/shared/quick.ts';
import { normalizeSetup } from '../src/shared/setup.ts';
import { objective } from '../src/shared/campaign.ts';

let map: GameMap;
beforeAll(() => { map = generateMap(77, { regions: 260, land: 'continents', sea: 'normal' }).map; });
const flag = { field: '#aa3333', division: 'plain', second: '#ffffff', charge: 'none', chargeColor: '#ffffff' };
const people = ['Ada', 'Bo', 'Cy', 'Di', 'Ed'];
const MIN = 60000;

async function host(quick: Partial<QuickRules> = {}, setup: object = {}) {
  const clock = { now: Date.UTC(2026, 11, 22, 18, 2, 30) };
  let n = 0;
  const db = newDb(map, clock.now);
  const g = new Game(db, map, { now: () => clock.now, hash: async () => '', verify: async () => false, token: () => `t${++n}`, save() {} });
  people.forEach((p) => g.addExternalUser(p, `${p}@x.io`, p));
  const { id } = await g.call('createWorld', { uid: 'Ada' }, { name: 'Lunch', setup: { seed: 5, quick, ...setup } });
  const room = db.rooms![0];
  const as = (who: string, method: string, args: object = {}) => g.call(method, { uid: who }, { ...args, roomId: id });
  const join = (who: string) => g.call('joinWorld', { uid: who }, { invite: room.invite });
  const found = async (who: string) => {
    const [spot] = await as(who, 'startSpots', { culture: 'keshi' });
    return as(who, 'found', { culture: 'keshi', region: spot.region, name: `${who}land`, color: '#aa3333', flag });
  };
  return { g, db, room, clock, as, join, found };
}
async function started(quick: Partial<QuickRules> = {}, setup: object = {}) {
  const t = await host(quick, setup);
  await t.join('Bo');
  await t.found('Ada'); await t.found('Bo');
  await t.as('Ada', 'startGame');
  return t;
}

describe('the lobby', () => {
  it('starts only for the host, once enough players have a nation', async () => {
    const { g, room, clock, as, join, found } = await host({ players: 3 });
    await join('Bo'); await join('Cy');
    await found('Ada'); await found('Bo');
    await expect(as('Ada', 'startGame')).rejects.toThrow(/1 more player/);
    // no clock runs and nothing can be ordered while it waits
    clock.now += 90 * MIN;
    expect(g.maybeTick()).toBe(false);
    expect(room.db.world.day).toBe(1);
    await expect(as('Ada', 'setReady', { ready: true })).rejects.toThrow(/not started/);
    expect((await as('Bo', 'world')).lobby.players.map((p: any) => [p.username, !!p.nationId])).toEqual([['Ada', true], ['Bo', true], ['Cy', false]]);
    await found('Cy');
    await expect(as('Bo', 'startGame')).rejects.toThrow(/host/);
    await as('Ada', 'startGame');
    const world = await as('Bo', 'world');
    expect(world.lobby).toBeUndefined();
    expect(world.nextTickAt).toBe(clock.now + 5 * MIN);
    await expect(as('Ada', 'startGame')).rejects.toThrow(/already started/);
  });

  it('closes to newcomers when it is full or under way, and hides its code', async () => {
    const { g, room, as, join, found } = await host();
    for (const p of ['Bo', 'Cy', 'Di']) await join(p);
    await expect(join('Ed')).rejects.toThrow(/full/);
    const code = async (who: string) => (await g.call('listWorlds', { uid: who }, {}))[0].invite;
    expect(await code('Ada')).toBe(room.invite);
    expect(await code('Bo')).toBeUndefined();
    await as('Di', 'leaveLobby');
    await found('Ada'); await found('Bo');
    await as('Ada', 'startGame');
    await expect(join('Ed')).rejects.toThrow(/already started/);
    await expect(found('Cy')).rejects.toThrow(/already started/);
    expect(await code('Ada')).toBeUndefined();
  });

  it('gives back the land of a player who leaves', async () => {
    const { room, as, join, found } = await host();
    const before = JSON.stringify([...room.db.world.units].sort((a, b) => a.region - b.region));
    await join('Bo'); await found('Bo');
    await as('Bo', 'leaveLobby');
    expect(room.db.world.owner.every((o) => o === 0)).toBe(true);
    expect(JSON.stringify([...room.db.world.units].sort((a, b) => a.region - b.region))).toBe(before);
    expect(room.db.users.map((u) => u.id)).toEqual(['Ada']);
    await expect(as('Ada', 'leaveLobby')).rejects.toThrow(/host/);
  });

  it('lets the host remove a player, freeing their land, and clears nations left by deleted accounts', async () => {
    const { g, room, as, join, found } = await host();
    for (const p of ['Bo', 'Cy', 'Di']) { await join(p); await found(p); }
    await found('Ada');
    await expect(as('Cy', 'adminKick', { user: 'Bo' })).rejects.toThrow(/admin/);
    const bo = room.db.world.nations.find((n) => n.name === 'Boland')!;
    await as('Ada', 'adminKick', { user: 'Bo' });
    expect(room.db.world.nations).not.toContain(bo);
    expect(room.db.world.owner).not.toContain(bo.id);
    await expect(join('Bo')).rejects.toThrow(/removed you/);
    await g.call('deleteAccount', { uid: 'Di' }, { confirm: 'delete' });
    await as('Ada', 'startGame');
    expect(room.db.world.nations.map((n) => n.name).sort()).toEqual(['Adaland', 'Cyland']);
  });

  it('finds everyone a start on cramped maps, then seats the computer nations', async () => {
    for (const seed of [1, 2, 3, 4]) {
      const { room, as, join, found } = await host({ players: 4 }, { seed, bots: 'few' });
      for (const p of ['Bo', 'Cy', 'Di']) await join(p);
      for (const p of ['Ada', 'Bo', 'Cy', 'Di']) await found(p);
      expect(room.db.world.nations.some((n) => n.bot)).toBe(false);
      await as('Ada', 'startGame');
      expect(room.db.world.nations.filter((n) => !n.bot)).toHaveLength(4);
      expect(room.db.world.nations.filter((n) => n.bot)).toHaveLength(2);
    }
  });
});

describe('the turn clock', () => {
  it('gives each turn the full time the host chose, and ends it early when all seal', async () => {
    const { g, room, clock, as } = await started({ minutes: 7 });
    clock.now += 7 * MIN - 1;
    expect(g.maybeTick()).toBe(false);
    clock.now += 1;
    expect(g.maybeTick()).toBe(true);
    expect(room.db.world.nextTickAt).toBe(clock.now + 7 * MIN);
    clock.now += 2 * MIN;
    await as('Ada', 'setReady', { ready: true });
    expect((await as('Bo', 'setReady', { ready: true })).resolved).toBe(2);
    expect(room.db.world.nextTickAt).toBe(clock.now + 7 * MIN);
  });

  it('accepts any whole number of minutes from one to a week', () => {
    const minutes = (m: unknown) => normalizeQuick({ minutes: m }, 'skirmish').minutes;
    expect([1, 3, 90, 10080].map(minutes)).toEqual([1, 3, 90, 10080]);
    expect([0, -4, 1e9, 2.4, NaN, '3', undefined].map(minutes)).toEqual([1, 1, 10080, 2, 5, 5, 5]);
    expect([1, 5, 90, 1440, 4500].map(duration)).toEqual(['1 minute', '5 minutes', '1 hour 30 minutes', '1 day', '3 days 3 hours']);
  });

  it('musters every third turn, without newcomer protection or host powers', async () => {
    const { room, as } = await started();
    const w = await as('Ada', 'world');
    expect(w.daysToMuster).toBe(2);
    expect(w.nations.every((n: any) => n.protectedUntil <= w.day)).toBe(true);
    expect((await as('Ada', 'me')).isAdmin).toBe(false);
    for (const [m, a] of [['resolveNow', {}], ['setTickSchedule', { everyMinutes: 1 }], ['adminPlaceUnit', { region: 1, type: 'legion', nation: 1 }]] as const) {
      await expect(as('Ada', m, a)).rejects.toThrow(/admin/);
    }
    expect(room.db.settings.tickEveryMinutes).toBe(5);
  });
});

describe('end conditions', () => {
  const nation = (id: number, bot = false) => ({ id, name: `N${id}`, bot });
  const q = (r: Partial<QuickRules>) => normalizeQuick(r, 'skirmish');

  it('most cities wins when the turns run out, and the game then stops', async () => {
    const { g, room, clock, as } = await started({ goal: 'cities', turns: 6 });
    for (let turn = 1; turn <= 6; turn++) {
      expect(room.db.world.outcome).toBeUndefined();
      await as('Ada', 'setOrders', { orders: [] });
      clock.now += 5 * MIN;
      g.maybeTick();
    }
    expect(room.db.world.outcome).toMatchObject({ day: 6, winners: [1, 2] });
    clock.now += 60 * MIN;
    expect(g.maybeTick()).toBe(false);
    await expect(as('Ada', 'setOrders', { orders: [] })).rejects.toThrow(/finished/);
  });

  it('an abandoned game ends itself, counting from the last orders', async () => {
    const { g, room, clock, as } = await started({ goal: 'last', turns: 0 });
    const turn = () => { clock.now += 5 * MIN; g.maybeTick(); };
    turn(); turn();
    await as('Bo', 'setOrders', { orders: [] });
    for (let i = 0; i < 6; i++) { expect(room.db.world.outcome).toBeUndefined(); turn(); }
    expect(room.db.world.outcome).toBeUndefined();
    turn();
    expect(room.db.world.outcome?.day).toBe(9);
  });

  it('a share of the cities wins at once', () => {
    const rules = q({ goal: 'share', share: 50, turns: 0 });
    expect(finishQuick(rules, 5, 20, { 1: 9, 2: 3 }, [nation(1), nation(2)])).toBeUndefined();
    expect(finishQuick(rules, 5, 20, { 1: 10, 2: 3 }, [nation(1), nation(2)])).toMatchObject({ winners: [1], headline: 'N1 wins with 10 cities.' });
  });

  it('last nation standing runs until one is left, or to its turn limit', () => {
    const rules = q({ goal: 'last', turns: 0 });
    expect(finishQuick(rules, 500, 20, { 1: 19, 2: 1 }, [nation(1), nation(2)])).toBeUndefined();
    expect(finishQuick(rules, 5, 20, { 1: 19 }, [nation(1), nation(2)])?.headline).toBe('N1 is the last nation standing.');
    expect(finishQuick(q({ goal: 'last', turns: 12 }), 12, 20, { 1: 4, 2: 3 }, [nation(1), nation(2)])?.winners).toEqual([1]);
  });

  it('ends when no player is left or every player has gone quiet', () => {
    const rules = q({ goal: 'last', turns: 0, minutes: 5 });
    expect(finishQuick(rules, 5, 20, { 2: 4, 3: 6 }, [nation(1), nation(2, true), nation(3, true)])?.winners).toEqual([3]);
    const both = [nation(1), nation(2)];
    expect(finishQuick(rules, 9, 20, { 1: 3, 2: 4 }, both, 4)).toBeUndefined();
    expect(finishQuick(rules, 10, 20, { 1: 3, 2: 4 }, both, 4)?.winners).toEqual([2]);
    expect([1, 5, 60].map(idleTurns)).toEqual([30, 6, 6]);
  });

  it('always has an end condition and describes it', () => {
    expect(q({ goal: 'cities', turns: 0 }).turns).toBe(12);
    expect(q({ goal: 'toString' as any }).goal).toBe('cities');
    const text = (quick: object) => objective(normalizeSetup({ quick }));
    expect(text({ goal: 'cities', turns: 6 })).toBe('Most cities after 6 turns');
    expect(text({ goal: 'share', share: 60, turns: 24 })).toBe('First to 60% of cities, or most cities after 24 turns');
    expect(text({ goal: 'last', turns: 0 })).toBe('Last nation standing');
    expect(normalizeSetup({})).not.toHaveProperty('quick');
  });
});
