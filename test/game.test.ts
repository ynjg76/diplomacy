import { describe, it, expect, beforeAll } from 'vitest';
import { generateMap, type GameMap } from '../src/shared/mapgen.ts';
import { Game, newDb, MUSTER_EVERY } from '../src/shared/game.ts';
import { checkOrder, moveTargets, supportReach } from '../src/shared/rules.ts';

let map: GameMap;
beforeAll(() => { map = generateMap(7031).map; });

function makeGame() {
  let now = Date.UTC(2026, 11, 17, 10);
  let c = 0;
  const db = newDb(map, now);
  const g = new Game(db, map, { now: () => now, hash: async (p) => 'h:' + p, verify: async (p, h) => h === 'h:' + p, token: () => `tok${c++}`.padEnd(20, 'x'), save: () => {} });
  return { g, db, advance: (ms: number) => { now += ms; } };
}
const flag = { field: '#aa3333', division: 'plain', second: '#ffffff', charge: 'none', chargeColor: '#ffffff' };

describe('game service', () => {
  it('gives every location a unique name on the standard map', () => {
    expect(new Set(map.regions.map(r => r.name)).size).toBe(2200);
  });

  it('shows the new continent label while keeping the original regional chat', async () => {
    const { g, db } = makeGame();
    const { token } = await g.signup(undefined, { username: 'Ada', email: 'ada@x.io', password: 'password1' });
    const spot = g.startSpots(token, { culture: 'keshi' })[0];
    const { nation } = g.found(token, { culture: 'keshi', region: spot.region, name: 'Testland', color: '#aa3333', flag });
    const region = map.regions.find(r => r.continent === 'Pacifica' && r.type === 'land')!;
    db.world.owner[region.id] = nation.id;
    expect(g.channels(token)).toContainEqual(expect.objectContaining({ label: 'Pacifica', id: 'region:Aurath' }));
  });

  it('signs up, makes the first user admin and logs in', async () => {
    const { g } = makeGame();
    const a = await g.signup(undefined, { username: 'Ada', email: 'ada@x.io', password: 'password1' });
    const b = await g.signup(undefined, { username: 'Bo', email: 'bo@x.io', password: 'password2' });
    expect(a.me!.isAdmin).toBe(true);
    expect(b.me!.isAdmin).toBe(false);
    await expect(g.login(undefined, { login: 'ada@x.io', password: 'nope' })).rejects.toThrow();
    const l = await g.login(undefined, { login: 'ADA', password: 'password1' });
    expect(l.me!.username).toBe('Ada');
  });

  it('founds a nation with three holdings, two legions and protection', async () => {
    const { g, db } = makeGame();
    const { token } = await g.signup(undefined, { username: 'Ada', email: 'ada@x.io', password: 'password1' });
    const spot = g.startSpots(token, { culture: 'keshi' })[0];
    const { nation } = g.found(token, { culture: 'keshi', region: spot.region, name: 'Testland', color: '#aa3333', flag });
    expect(nation.holdings).toBe(3);
    const units = db.world.units.filter((u) => u.nation === nation.id);
    expect(units.length).toBe(3);
    expect(units.filter((u) => u.type === 'legion').length).toBeGreaterThanOrEqual(2);
    expect(g.isProtected(g.nation(nation.id))).toBe(true);
    expect(() => g.found(token, { culture: 'keshi', region: spot.region, name: 'Again', color: '#aa3333', flag })).toThrow();
    // the leader can fly another flag later; the colour on the map stays
    await g.call('setFlag', token, { flag: { ...flag, field: '#2f5fae', division: 'nordic' } });
    expect(g.world().nations.find((n) => n.name === 'Testland')).toMatchObject({ color: '#aa3333', flag: { field: '#2f5fae', division: 'nordic' } });
    await expect(g.call('setFlag', undefined, { flag })).rejects.toThrow();
  });

  it('protection blocks attacks between players but not on free cities', async () => {
    const { g, db } = makeGame();
    const a = await g.signup(undefined, { username: 'Ada', email: 'ada@x.io', password: 'password1' });
    const na = g.found(a.token, { culture: 'keshi', region: g.startSpots(a.token, { culture: 'keshi' })[0].region, name: 'Aland', color: '#aa3333', flag }).nation;
    // put an enemy player unit next to one of ours
    const mine = db.world.units.find((u) => u.nation === na.id && u.type === 'legion')!;
    const target = moveTargets(map, mine, db.world.units).find((r) => !db.world.units.some((u) => u.region === r))!;
    const b = await g.signup(undefined, { username: 'Bo', email: 'bo@x.io', password: 'password2' });
    const nb = g.found(b.token, { culture: 'orrin', region: g.startSpots(b.token, { culture: 'orrin' })[0].region, name: 'Bland', color: '#3333aa', flag }).nation;
    db.world.units.push({ region: target, nation: nb.id, type: 'legion' });
    expect(checkOrder(g.ctx(), na.id, { kind: 'move', unit: mine.region, to: target })).toMatch(/protection/i);
    // free city next door is fine
    const free = map.regions.find((r) => r.holding && db.world.owner[r.id] === 0 && moveTargets(map, mine, db.world.units).includes(r.id));
    if (free) expect(checkOrder(g.ctx(), na.id, { kind: 'move', unit: mine.region, to: free.id })).toBeNull();
  });

  it('a supported attack takes a free city at the tick', async () => {
    const { g, db } = makeGame();
    const { token } = await g.signup(undefined, { username: 'Ada', email: 'ada@x.io', password: 'password1' });
    const n = g.found(token, { culture: 'keshi', region: g.startSpots(token, { culture: 'keshi' })[0].region, name: 'Aland', color: '#aa3333', flag }).nation;
    // set up: find a free city and place two of our legions next to it
    const city = map.regions.find((r) => r.holding && db.world.owner[r.id] === 0 && r.adj.filter((x) => map.regions[x].type === 'land' && !db.world.units.some((u) => u.region === x)).length >= 2)!;
    const [a, b] = city.adj.filter((x) => map.regions[x].type === 'land' && !db.world.units.some((u) => u.region === x));
    db.world.units = db.world.units.filter((u) => u.nation !== n.id);
    db.world.units.push({ region: a, nation: n.id, type: 'legion' }, { region: b, nation: n.id, type: 'legion' });
    expect(supportReach(map, { region: b, nation: n.id, type: 'legion' })).toContain(city.id);
    const r = g.setOrders(token, { orders: [{ kind: 'move', unit: a, to: city.id }, { kind: 'support', unit: b, target: a, to: city.id }] });
    expect(r.errors).toEqual([]);
    const report = g.tick();
    expect(db.world.owner[city.id]).toBe(n.id);
    expect(report.captures.some((c) => c.region === city.id && c.to === n.id)).toBe(true);
    expect(db.world.units.some((u) => u.region === city.id && u.nation === 0)).toBe(false);
  });

  it('musters new units every 7th day', async () => {
    const { g, db } = makeGame();
    db.settings.autoResolve = false; // this test drives the ticks itself
    const { token } = await g.signup(undefined, { username: 'Ada', email: 'ada@x.io', password: 'password1' });
    const n = g.found(token, { culture: 'keshi', region: g.startSpots(token, { culture: 'keshi' })[0].region, name: 'Aland', color: '#aa3333', flag }).nation;
    // lose one unit, then reach muster day
    const lost = db.world.units.find((u) => u.nation === n.id && u.region !== n.home[0])!;
    db.world.units = db.world.units.filter((u) => u !== lost);
    while (db.world.day % MUSTER_EVERY !== 0) { g.setReady(token, { ready: true }); g.tick(); }
    const before = db.world.units.filter((u) => u.nation === n.id).length;
    g.setReady(token, { ready: true });
    const rep = g.tick();
    expect(rep.muster).toBe(true);
    expect(db.world.units.filter((u) => u.nation === n.id).length).toBe(Math.min(3, g.holdingsOf(n.id)));
    expect(before).toBeLessThanOrEqual(3);
  });

  it('keeps an absent player\'s nation, cities and units however long they are away', async () => {
    const { g, db } = makeGame();
    const { token } = await g.signup(undefined, { username: 'Ada', email: 'ada@x.io', password: 'password1' });
    const n = g.found(token, { culture: 'keshi', region: g.startSpots(token, { culture: 'keshi' })[0].region, name: 'Aland', color: '#aa3333', flag }).nation;
    for (let i = 0; i < 60; i++) g.tick();
    expect(g.nation(n.id)!.status).toBe('active');
    expect(g.holdingsOf(n.id)).toBe(3);
    expect(db.world.units.filter((u) => u.nation === n.id).length).toBe(3);
    expect(g.myState(token)?.nation?.name).toBe('Aland');
  });

  it('runs a month of bot play without errors', () => {
    const { g, db } = makeGame();
    g.seedBots(16);
    for (let i = 0; i < 30; i++) g.tick();
    expect(db.world.day).toBe(31);
    // no two units share a region
    expect(new Set(db.world.units.map((u) => u.region)).size).toBe(db.world.units.length);
  });

  it('chat: direct messages are private', async () => {
    const { g } = makeGame();
    const a = await g.signup(undefined, { username: 'Ada', email: 'ada@x.io', password: 'password1' });
    const b = await g.signup(undefined, { username: 'Bo', email: 'bo@x.io', password: 'password2' });
    const c = await g.signup(undefined, { username: 'Cy', email: 'cy@x.io', password: 'password3' });
    const na = g.found(a.token, { culture: 'keshi', region: g.startSpots(a.token, { culture: 'keshi' })[0].region, name: 'Aland', color: '#aa3333', flag }).nation;
    const nb = g.found(b.token, { culture: 'orrin', region: g.startSpots(b.token, { culture: 'orrin' })[0].region, name: 'Bland', color: '#3333aa', flag }).nation;
    g.found(c.token, { culture: 'tarnish', region: g.startSpots(c.token, { culture: 'tarnish' })[0].region, name: 'Cland', color: '#33aa33', flag });
    const { channel } = g.send(a.token, { to: nb.id, body: 'Shall we?' });
    expect(g.messages(b.token, { channel }).map((m) => m.body)).toEqual(['Shall we?']);
    expect(() => g.messages(c.token, { channel })).toThrow();
    expect(na.id).not.toBe(nb.id);
  });
});

it('keeps membership, invitation rights and clocks separate across worlds', async () => {
  const {g, db} = makeGame();
  const a = await g.signup(undefined,{username:'Ada',email:'ada@x.io',password:'password1'});
  const b = await g.signup(undefined,{username:'Bob',email:'bob@x.io',password:'password2'});
  const {id:roomId} = await g.call('createWorld',a.token,{name:'East'});
  const [{invite}] = await g.call('listWorlds',a.token,{});
  expect(invite).toBeTruthy();
  await expect(g.call('world',b.token,{roomId})).rejects.toThrow();
  await expect(g.call('joinWorld',b.token,{invite:'no'})).rejects.toThrow();
  await g.call('joinWorld',b.token,{invite});
  await g.call('joinWorld',b.token,{invite});
  expect((await g.call('listWorlds',b.token,{}))[0]).toMatchObject({members:2,invite:undefined});
  await expect(g.call('resolveNow',b.token,{roomId})).rejects.toThrow();
  await g.call('resolveNow',a.token,{roomId});
  expect((await g.call('world',b.token,{roomId})).day).toBe(2);
  expect(db.world.day).toBe(1);
});

it('lets only the host delete a private world, and never Terra', async () => {
  const {g, db} = makeGame();
  const a = await g.signup(undefined,{username:'Ada',email:'ada@x.io',password:'password1'});
  const b = await g.signup(undefined,{username:'Bob',email:'bob@x.io',password:'password2'});
  const {id:east} = await g.call('createWorld',b.token,{name:'East'});
  const {id:west} = await g.call('createWorld',b.token,{name:'West'});
  const invite = db.rooms![0].invite;
  await g.call('joinWorld',a.token,{invite});
  expect((await g.call('listWorlds',b.token,{}))[0].host).toBe(true);
  expect((await g.call('listWorlds',a.token,{}))[0].host).toBe(false);
  await expect(g.call('deleteWorld',undefined,{world:east})).rejects.toThrow(/log in/);
  // Ada runs Terra and is made an admin of East, but Bob is still its host
  await g.call('adminSetAdmin',b.token,{roomId:east,user:a.me!.id,admin:true});
  await expect(g.call('deleteWorld',a.token,{world:east})).rejects.toThrow(/host/);
  await expect(g.call('deleteWorld',a.token,{world:west})).rejects.toThrow(/belong/);
  for (const world of ['', undefined]) await expect(g.call('deleteWorld',a.token,{world})).rejects.toThrow(/belong/);
  // the client adds the world being played to every call: it must not decide what is deleted
  await expect(g.call('deleteWorld',b.token,{roomId:west})).rejects.toThrow(/belong/);
  expect(db.rooms).toHaveLength(2);
  await g.call('deleteWorld',b.token,{roomId:west,world:east});
  expect(db.rooms!.map(r => r.id)).toEqual([west]);
  expect(await g.call('listWorlds',a.token,{})).toEqual([]);
  await expect(g.call('world',a.token,{roomId:east})).rejects.toThrow(/belong/);
  await expect(g.call('joinWorld',a.token,{invite})).rejects.toThrow(/Invalid/);
  expect(db.users).toHaveLength(2);
});

it('frees a hosting place when a world is deleted', async () => {
  const {g} = makeGame();
  const {token} = await g.signup(undefined,{username:'Ada',email:'ada@x.io',password:'password1'});
  let last = '';
  for (let i = 0; i < 10; i++) last = (await g.call('createWorld',token,{name:'W'+i})).id;
  await expect(g.call('createWorld',token,{name:'More'})).rejects.toThrow(/ten worlds/);
  await g.call('deleteWorld',token,{world:last});
  await expect(g.call('createWorld',token,{name:'More'})).resolves.toHaveProperty('id');
});

it('uses edits submitted at seal time, respects weather and rejects stale saves', async () => {
  const {g, db} = makeGame();
  const {token} = await g.signup(undefined,{username:'Ada',email:'ada@x.io',password:'password1'});
  const spot = g.startSpots(token,{culture:'keshi'})[0];
  const {nation} = g.found(token,{culture:'keshi',region:spot.region,name:'Testland',color:'#aa3333',flag});
  const units = db.world.units.filter(u => u.nation === nation.id);
  const orders = units.map(u=>({kind:'move' as const,unit:u.region,to:moveTargets(map,u,db.world.units)[0]}));
  db.weather = {day:1,kind:'Meteor',center:orders[0].unit,regions:[orders[0].unit]};
  expect(g.setReady(token,{day:1,ready:true,orders}).resolved).toBe(1);
  const results = db.reports[0].results;
  expect(results.find(r=>r.order.unit===orders[0].unit)?.order.kind).toBe('hold');
  expect(results.find(r=>r.order.unit===orders[1].unit)?.order.kind).toBe('move');
  expect(()=>g.setOrders(token,{day:1,orders})).toThrow(/day has changed/);
});
