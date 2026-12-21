import { expect, it } from 'vitest';
import { Game, newDb } from '../src/shared/game';
import { finish } from '../src/shared/campaign';
import { normalizeSetup, TERRA_SETUP } from '../src/shared/setup';
import { generateMap } from '../src/shared/mapgen';

const map = generateMap(77, { regions: 260, land: 'continents', sea: 'normal' }).map;
function match() {
  const db = newDb(map, 0);
  const game = new Game(db, map, { now: () => 0, hash: async () => '', verify: async () => false, token: () => 't', save() {} });
  for (const id of [1,2]) {
    const uid = String(id);
    db.users.push({ id: uid, username: uid, email: '', hash: '', isAdmin: true, createdAt: 0, nationId: id });
    const culture = 'keshi';
    const region = game.startSpots(undefined, {culture})[0].region;
    const n = game.createNation({ region, culture, name: 'Nation '+uid, color: '#abcdef',
      flag: {field:'#ffffff', division:'plain', second:'#000000', charge:'none', chargeColor:'#ffffff'} }, uid, false);
    n.protectedUntil = 0;
  }
  return { db, game, a:db.world.nations[0], b:db.world.nations[1] };
}
const player = { uid: '1' };
it('keeps pins private across saves and rejects invalid regions and pin types', async () => {
  const {game, a} = match();
  const region = a.home[0];
  await game.call('setPin',player,{region,pin:'Defend'});
  expect(game.myState(player)?.pins?.[region]).toBe('Defend');
  expect(game.myState({uid:'2'})?.pins).toEqual({});
  expect(game.world().nations[0]).not.toHaveProperty('pins');
  expect(game.nationPage(undefined,{id:1}).nation).not.toHaveProperty('pins');
  await expect(game.call('setPin',player,{region:-1,pin:'Attack'})).rejects.toThrow();
  await expect(game.call('setPin',player,{region,pin:'invalid'})).rejects.toThrow();
  expect(game.setPin(player,{region,pin:null})).toEqual({});
});

it('records captured capitals, new borders and relocation without moving home cities', () => {
  const {game,db,a,b} = match();
  const [city, other] = a.home;
  expect(a.capital).toBe(city);
  expect(() => game.relocate(player,{region:other})).toThrow();
  db.world.units.find(u => u.region === city)!.nation = b.id;
  const report = game.tick();
  expect(report.changes).toContainEqual({region:city,from:a.id,to:b.id});
  expect(report.headlines[0]).toContain('capital');
  expect(a.records?.lost).toBe(1);
  expect(b.records?.taken).toBe(1);
  expect(a.former).toEqual([city]);
  expect(() => game.relocate(player,{region:city})).toThrow();
  game.relocate(player,{region:other});
  expect(game.world().nations[0].capital).toBe(other);
  expect(a.home[0]).toBe(city);
});

it('repeats only legal orders and keeps old worlds open', () => {
  const {game,db,a} = match();
  const unit = a.home[0];
  db.orders[a.id] = [{kind:'hold',unit}];
  game.tick();
  expect(game.myState(player)?.repeat).toContainEqual({kind:'hold',unit});
  db.world.units = db.world.units.filter(u => u.region !== unit);
  expect(game.myState(player)?.repeat?.some(o => o.unit === unit)).toBe(false);
  expect(db.world.outcome).toBeUndefined();
});

it('uses all holdings as denominator and requires two active coalition members', () => {
  const {a,b} = match();
  const end = (victory: 'coalition' | 'domination', x:number,y:number) => finish({...TERRA_SETUP,victory},1,10,{1:x,2:y},[a,b],[
    {id:1,name:'Union',members:[1,2],founder:1,invites:[],color:'#bbb',foundedDay:1}
  ]);
  expect(end('domination',3,1)).toBeUndefined();
  expect(end('domination',4,1)?.winners).toEqual([1]);
  expect(end('coalition',6,0)).toBeUndefined();
  expect(end('coalition',3,2)).toBeUndefined();
  expect(end('coalition',3,3)?.winners).toEqual([1,2]);
});

it('stops on the timed deadline, shares ties and locks further play', async () => {
  const {game,db,a,b} = match();
  db.setup = normalizeSetup({victory:'timed',duration:30,hazards:'off'});
  db.world.day = 29;
  a.lastOrdersDay = b.lastOrdersDay = 29;
  expect(game.adminAdvance(player,{days:10}).resolved).toBe(2);
  expect(db.world.outcome).toMatchObject({day:30,winners:[1,2]});
  expect(game.maybeTick()).toBe(false);
  await expect(game.call('setOrders',player,{orders:[]})).rejects.toThrow(/finished/);
  expect(() => game.tick()).toThrow(/finished/);
  expect(normalizeSetup({victory:'unknown',duration:3})).toMatchObject({victory:'sandbox',duration:60});
});
