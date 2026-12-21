import { describe, it, expect, beforeAll } from 'vitest';
import { adjudicate, type Unit, type Order } from '../src/shared/engine.ts';
import { generateMap, buildRaster, type GameMap, type Region } from '../src/shared/mapgen.ts';
import { rulesFor, normalizeSetup, TERRA_SETUP, type WorldSetup } from '../src/shared/setup.ts';
import { orderWarnings, plannedStrength, checkOrder, moveTargets, supportReach } from '../src/shared/rules.ts';
import { ERAS, roster } from '../src/shared/eras.ts';
import { Game, newDb } from '../src/shared/game.ts';

// Test board (all land plains unless noted):
//  L0 - L1 - L2 - L3 - L4
//  |                   |
//  S0(deep) ~ S1(shallows)
const names = ['L0', 'L1', 'L2', 'L3', 'L4', 'S0', 'S1'];
const id = (n: string) => names.indexOf(n);
const edges: [string, string][] = [['L0', 'L1'], ['L1', 'L2'], ['L2', 'L3'], ['L3', 'L4'], ['L0', 'S0'], ['S0', 'S1'], ['S1', 'L4']];
const regions: Region[] = names.map((n, i) => ({
  id: i, name: n, type: n[0] === 'S' ? 'sea' : 'land', terrain: n === 'S0' ? 'deep' : n === 'S1' ? 'shallows' : 'plains', coastal: false, holding: n === 'L2',
  lat: 0, lon: 0, continent: '', culture: null, lore: '', adj: [],
}));
for (const [a, b] of edges) { regions[id(a)].adj.push(id(b)); regions[id(b)].adj.push(id(a)); }
for (const r of regions) r.coastal = r.type === 'land' && r.adj.some((j) => regions[j].type === 'sea');
const board: GameMap = { seed: 0, version: 't', seeds: [], regions };

const U = (r: string, nation: number, kind?: string, type: 'legion' | 'fleet' = 'legion'): Unit => ({ region: id(r), nation, type, ...(kind ? { kind } : {}) });
const mv = (a: string, b: string): Order => ({ kind: 'move', unit: id(a), to: id(b) });
const sup = (a: string, t: string, to?: string): Order => ({ kind: 'support', unit: id(a), target: id(t), to: to ? id(to) : undefined });
const setup = (era: WorldSetup['era'], complexity: WorldSetup['complexity'] = 'advanced'): WorldSetup => ({ ...TERRA_SETUP, era, complexity });
const owner = (o: Partial<Record<string, number>>) => names.map((n) => o[n] ?? 0);
const ok = (res: ReturnType<typeof adjudicate>, unit: string) => res.results.find((r) => r.order.unit === id(unit))!.success;

describe('generated maps', () => {
  it('are deterministic and match the raster the browser rebuilds', () => {
    const a = generateMap(99, { regions: 260, land: 'pangaea', sea: 'normal' });
    const b = generateMap(99, { regions: 260, land: 'pangaea', sea: 'normal' });
    expect(a.map.regions.length).toBe(260);
    expect(JSON.stringify(a.map)).toBe(JSON.stringify(b.map));
    const again = buildRaster(a.map);
    expect(again.every((v, i) => v === a.raster[i])).toBe(true);
    expect(a.map.regions.filter((r) => r.holding).length).toBeGreaterThan(15);
  });
  it('size, land shape and sea level change the board', () => {
    const land = (sea: 'low' | 'high') => generateMap(5, { regions: 600, land: 'continents', sea }).map.regions.filter((r) => r.type === 'land').length;
    expect(land('low')).toBeGreaterThan(land('high'));
    expect(generateMap(5, { regions: 1200, land: 'archipelago', sea: 'normal' }).map.regions.length).toBe(1200);
  });
});

describe('setup', () => {
  it('cleans what the browser sends', () => {
    const s = normalizeSetup({ era: 'ww2', complexity: 'bogus', map: 'random', seed: 42, size: 'skirmish', land: 'nope' });
    expect(s).toMatchObject({ era: 'ww2', complexity: 'standard', map: 'random', seed: 42, size: 'skirmish', land: 'continents' });
    expect(normalizeSetup({ map: 'terra', size: 'skirmish' })).toMatchObject({ map: 'terra', seed: 7031, size: 'world' });
  });
  it('every era has a basic land unit and ship, and Simple keeps only those', () => {
    for (const e of ERAS) {
      const basic = roster(e, 'simple');
      expect(basic.map((u) => u.base).sort()).toEqual(['fleet', 'legion']);
      expect(roster(e, 'advanced').length).toBeGreaterThan(basic.length);
    }
  });
});

describe('era order advice', () => {
  it('includes attack bonuses and double siege support in the planned strength', () => {
    const units = [U('L1', 1, 'cavalry'), U('L2', 0), U('L3', 1, 'siege')];
    const rules = rulesFor(setup('classical'), board, { units, owner: owner({}), nations: [] });
    const move = mv('L1', 'L2');
    const plan = [move, sup('L3', 'L1', 'L2')];
    expect(plannedStrength(units[0], id('L2'), units, plan, rules)).toBe(4);
    expect(plannedStrength(units[0], id('L2'), units, [move], rules)).toBe(2);
    expect(orderWarnings(board, 1, units, new Map([[move.unit, move]]), rules).size).toBe(0);
    expect(ok(adjudicate(board, units, [move], rules), 'L1')).toBe(true);
  });

  it('still warns when a defence bonus matches the attack bonus', () => {
    const units = [U('L1', 1, 'tank'), { ...U('L2', 2), held: 1 }];
    const rules = rulesFor(setup('ww1'), board, { units, owner: owner({}), nations: [] });
    const move = mv('L1', 'L2');
    expect(orderWarnings(board, 1, units, new Map([[move.unit, move]]), rules).get(move.unit)).toMatch(/occupied/);
    expect(ok(adjudicate(board, units, [move], rules), 'L1')).toBe(false);
  });
});

describe('era abilities', () => {
  it('Medieval Standard plays exactly like the classic rules', () => {
    const units = [U('L1', 1), U('L2', 2), U('L3', 1)];
    const orders = [mv('L1', 'L2'), sup('L3', 'L1', 'L2')];
    const w = { units, owner: owner({}), nations: [] };
    expect(adjudicate(board, units, orders, rulesFor(setup('medieval', 'standard'), board, w))).toEqual(adjudicate(board, units, orders));
  });
  it('artillery supports from two regions away', () => {
    const units = [U('L1', 1), U('L2', 2), U('L4', 1, 'artillery')];
    const orders = [mv('L1', 'L2'), sup('L4', 'L1', 'L2')];
    const w = { units, owner: owner({ L1: 1, L4: 1, L2: 2 }), nations: [] };
    const rules = rulesFor(setup('ww1', 'standard'), board, w);
    expect(supportReach(board, units[2], rules)).toContain(id('L2'));
    expect(ok(adjudicate(board, units, orders, rules), 'L1')).toBe(true);
    // without the era the same support is out of reach
    expect(ok(adjudicate(board, units, orders), 'L1')).toBe(false);
  });
  it('armour blitzes through an empty region', () => {
    const units = [U('L0', 1, 'armour')];
    const w = { units, owner: owner({ L0: 1 }), nations: [] };
    const rules = rulesFor(setup('ww2', 'standard'), board, w);
    expect(moveTargets(board, units[0], units, rules)).toContain(id('L2'));
    const res = adjudicate(board, units, [mv('L0', 'L2')], rules);
    expect(res.moved).toEqual([{ from: id('L0'), to: id('L2') }]);
    // a rival's land in between blocks the blitz
    const blocked = rulesFor(setup('ww2', 'standard'), board, { units, owner: owner({ L0: 1, L1: 2 }), nations: [] });
    expect(moveTargets(board, units[0], units, blocked)).not.toContain(id('L2'));
  });
  it('dug-in units hold off a supported-less attack and need two supports to break', () => {
    const defender = { ...U('L2', 2), held: 1 };
    const units = [U('L1', 1), defender, U('L3', 1)];
    const w = { units, owner: owner({}), nations: [] };
    const rules = rulesFor(setup('ww1', 'standard'), board, w);
    expect(ok(adjudicate(board, units, [mv('L1', 'L2'), sup('L3', 'L1', 'L2')], rules), 'L1')).toBe(false);
    expect(ok(adjudicate(board, units, [mv('L1', 'L2'), sup('L3', 'L1', 'L2')]), 'L1')).toBe(true);
  });
  it('siege engines count double against cities', () => {
    const units = [U('L1', 1), { ...U('L2', 2), held: 0 }, U('L3', 1, 'siege'), U('L0', 2)];
    const orders = [mv('L1', 'L2'), sup('L3', 'L1', 'L2'), sup('L0', 'L1')];
    const w = { units, owner: owner({}), nations: [] };
    // defender 1 + support from L0? L0 supports L1 holding; that unit moves, so it is void. Attack 1 + 2 = 3 vs 1.
    expect(ok(adjudicate(board, units, orders, rulesFor(setup('classical'), board, w)), 'L1')).toBe(true);
    const units2 = [U('L1', 1), U('L2', 2), U('L3', 1, 'siege'), U('L0', 2)];
    // a defender supported once: 2 vs 1 + 2 = 3
    const orders2 = [mv('L1', 'L2'), sup('L3', 'L1', 'L2')];
    expect(ok(adjudicate(board, units2, orders2, rulesFor(setup('classical'), board, { units: units2, owner: owner({}), nations: [] })), 'L1')).toBe(true);
  });
  it('triremes stay out of the deep ocean', () => {
    const units = [U('S1', 1, undefined, 'fleet')];
    const rules = rulesFor(setup('classical', 'simple'), board, { units, owner: owner({}), nations: [] });
    expect(moveTargets(board, units[0], units, rules)).not.toContain(id('S0'));
    expect(checkOrder({ map: board, units, owner: owner({}), shielded: () => false, rules }, 1, mv('S1', 'S0'))).toBe('That unit cannot go there.');
  });
  it('aircraft only move over their own land and support over sea', () => {
    const units = [U('L3', 1, 'bomber')];
    const rules = rulesFor(setup('ww2'), board, { units, owner: owner({ L3: 1, L4: 1 }), nations: [] });
    expect(moveTargets(board, units[0], units, rules)).toEqual([id('L4')]);
    expect(supportReach(board, units[0], rules)).toContain(id('S1'));
  });
  it('Simple worlds have no convoys', () => {
    const units = [U('S0', 1, undefined, 'fleet'), U('L0', 1)];
    const rules = rulesFor(setup('medieval', 'simple'), board, { units, owner: owner({}), nations: [] });
    const err = checkOrder({ map: board, units, owner: owner({}), shielded: () => false, rules }, 1, { kind: 'convoy', unit: id('S0'), target: id('L0'), to: id('L4') });
    expect(err).toMatch(/Simple/);
  });
});

describe('private worlds with a setup', () => {
  let terra: GameMap;
  beforeAll(() => { terra = generateMap(7031).map; });
  it('creates a random Skirmish World War II world with computer nations and plays a few days', async () => {
    let now = Date.UTC(2026, 11, 21, 10);
    let c = 0;
    const db = newDb(terra, now);
    const g = new Game(db, terra, { now: () => now, hash: async (p) => 'h:' + p, verify: async (p, h) => h === 'h:' + p, token: () => `tok${c++}`.padEnd(20, 'x'), save: () => {} });
    const { token } = await g.signup(undefined, { username: 'Ada', email: 'ada@x.io', password: 'password1' });
    const { id: roomId } = await g.call('createWorld', token, { name: 'Blitz', setup: { era: 'ww2', complexity: 'advanced', map: 'random', seed: 77, size: 'skirmish', bots: 'fill', hazards: 'off', pace: 'twice' } });
    const room = db.rooms![0];
    expect(room.db.setup).toMatchObject({ era: 'ww2', size: 'skirmish', seed: 77 });
    expect(room.db.world.owner.length).toBe(260);
    expect(room.db.settings.tickEveryMinutes).toBe(720);
    expect(room.db.world.nations.length).toBeGreaterThan(1);
    const view = await g.call('world', token, { roomId });
    expect(view.setup.era).toBe('ww2');
    expect(view.owner.length).toBe(260);
    for (let d = 0; d < 9; d++) { now = room.db.world.nextTickAt + 1; g.maybeTick(); }
    expect(room.db.world.day).toBe(10);
    expect(room.db.weather).toBeUndefined();
  });
});
