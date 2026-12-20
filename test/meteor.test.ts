import { describe, it, expect, beforeAll } from 'vitest';
import { generateMap, type GameMap } from '../src/shared/mapgen.ts';
import { Game, newDb, forecast, hazards } from '../src/shared/game.ts';

let map: GameMap;
beforeAll(() => { map = generateMap(7031).map; });

function makeGame() {
  const now = Date.UTC(2026, 11, 17, 10);
  const db = newDb(map, now);
  const g = new Game(db, map, { now: () => now, hash: async (p) => p, verify: async () => true, token: () => 'tok'.padEnd(20, 'x'), save: () => {} });
  return { g, db };
}

describe('regional disasters', () => {
  it.each(hazards)('%s gives warning, affects at most three regions and leaves land intact', kind => {
    const {g,db} = makeGame();
    const event = db.weather = forecast(map, 1, () => (hazards.indexOf(kind)+0.5)/5);
    expect(event.kind).toBe(kind);
    expect(event.regions.length).toBeLessThanOrEqual(3);
    expect(event.day).toBeGreaterThan(3);
    db.world.day = event.day - 2;
    expect(g.world().weather).toEqual(event);
    const owner = [...db.world.owner];
    g.tick(); g.tick();
    const report = g.tick();
    expect(report.impact).toMatchObject({ kind, destroyed: [], ruined: [] });
    expect(db.world.owner).toEqual(owner);
    expect(db.weather.day).toBeGreaterThan(event.day);
    expect(g.tick().impact).toBeUndefined();
  });
});
