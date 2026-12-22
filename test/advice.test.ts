import { describe, it, expect, beforeAll } from 'vitest';
import { generateMap, type GameMap } from '../src/shared/mapgen.ts';
import { Game, newDb } from '../src/shared/game.ts';
import { orderWarnings, neighbours } from '../src/shared/rules.ts';
import type { Order, Unit } from '../src/shared/engine.ts';

let map: GameMap;
beforeAll(() => { map = generateMap(7031).map; });

// a free city with two empty land neighbours that both touch it
function scene() {
  const db = newDb(map, Date.UTC(2026, 11, 17, 10));
  for (const city of map.regions.filter((r) => r.holding)) {
    const ns = neighbours(map, { region: city.id, nation: 0, type: 'legion' })
      .filter((r) => map.regions[r].type === 'land' && !db.world.units.some((u) => u.region === r));
    if (ns.length >= 2) return { db, city: city.id, a: ns[0], b: ns[1] };
  }
  throw new Error('no scene');
}

describe('order advice', () => {
  it('warns before the tick and explains after it', () => {
    const { db, city, a, b } = scene();
    const g = new Game(db, map, { now: () => Date.UTC(2026, 11, 17, 10), hash: async () => '', verify: async () => false, token: () => 't', save: () => {} });
    db.users.push({ id: 'u', username: 'Ada', email: '', hash: '', isAdmin: true, createdAt: 0, nationId: 1 });
    db.world.nations.push({ id: 1, name: 'Testland', motto: '', color: '#aa3333', flag: { field: '#aa3333', division: 'plain', second: '#fff', charge: 'none', chargeColor: '#fff' }, culture: 'keshi', owner: 'u', bot: false, foundedDay: 1, status: 'active', protectedUntil: 1, home: [a] });
    db.world.nextNationId = 2;
    // a far-away holding so the test nation does not fall for owning none
    db.world.owner[map.regions.find((r) => r.holding && r.id !== city)!.id] = 1;
    const mine: Unit[] = [{ region: a, nation: 1, type: 'legion' }, { region: b, nation: 1, type: 'legion' }];
    db.world.units.push(...mine);

    // both move into the city: blocked by each other
    const both = new Map<number, Order>([[a, { kind: 'move', unit: a, to: city }], [b, { kind: 'move', unit: b, to: city }]]);
    expect(orderWarnings(map, 1, db.world.units, both).get(a)).toMatch(/block each other/);
    // lone attack on the garrison
    const lone = new Map<number, Order>([[a, { kind: 'move', unit: a, to: city }], [b, { kind: 'hold', unit: b }]]);
    expect(orderWarnings(map, 1, db.world.units, lone).get(a)).toMatch(/garrison/);
    // support for a move that is not ordered
    const voidSup = new Map<number, Order>([[a, { kind: 'hold', unit: a }], [b, { kind: 'support', unit: b, target: a, to: city }]]);
    expect(orderWarnings(map, 1, db.world.units, voidSup).get(b)).toMatch(/do nothing/);
    // move + support: no warnings
    const good = new Map<number, Order>([[a, { kind: 'move', unit: a, to: city }], [b, { kind: 'support', unit: b, target: a, to: city }]]);
    expect(orderWarnings(map, 1, db.world.units, good).size).toBe(0);

    // after the tick: both-move explanation, then the supported attack takes the city
    db.orders[1] = [...both.values()];
    const r1 = g.tick();
    expect(r1.results.find((x) => x.order.unit === a)!.why).toMatch(/blocked each other/);
    db.orders[1] = [...good.values()];
    const r2 = g.tick();
    expect(r2.captures.some((c) => c.region === city && c.to === 1)).toBe(true);
  });
});
