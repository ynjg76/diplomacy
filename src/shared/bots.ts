// Simple computer-run nations that keep the world moving while it fills with players.
// They expand toward free cities, pair up for supported attacks and keep home guarded.
import type { Game, Nation } from './game.ts';
import type { Order, Unit } from './engine.ts';
import { bfs, checkOrder, moveTargets, supportReach } from './rules.ts';
import { canOccupy } from './mapgen.ts';
import { mulberry32, shuffle } from './rng.ts';

export function botOrders(game: Game, n: Nation): Order[] {
  const map = game.map, w = game.db.world;
  const r = mulberry32(w.day * 7919 + n.id * 31);
  const ctx = game.ctx();
  const mine = shuffle(r, w.units.filter((u) => u.nation === n.id));
  const at = new Map(w.units.map((u) => [u.region, u]));
  const targets = map.regions.filter((x) => x.holding && w.owner[x.id] !== n.id).map((x) => x.id)
    .filter((t) => { const u = at.get(t); const victim = u && u.nation > 0 ? u.nation : w.owner[t]; return !(victim > 0 && ctx.shielded(n.id, victim)); });
  const dist = {
    legion: bfs(map, targets, (x) => map.regions[x].type === 'land'),
    fleet: bfs(map, targets, (x) => canOccupy(map.regions[x], 'fleet')),
  };
  const orders = new Map<number, Order>();
  const claimed = new Set<number>();
  const enemyNear = (reg: number) => map.regions[reg].adj.some((a) => { const u = at.get(a); return u && u.nation > 0 && u.nation !== n.id; });

  for (const u of mine) {
    if (orders.has(u.region)) continue;
    // guard a home holding if an enemy is next door, now and then
    if (n.home.includes(u.region) && enemyNear(u.region) && r() < 0.6) { orders.set(u.region, { kind: 'hold', unit: u.region }); continue; }
    const d = dist[u.type];
    const opts = moveTargets(map, u, w.units, ctx.rules).filter((t) => !claimed.has(t) && d[t] >= 0 && !(at.get(t)?.nation === n.id));
    if (!opts.length) continue;
    opts.sort((a, b) => d[a] - d[b] || r() - 0.5);
    let dest = opts[0];
    if (d[dest] >= (d[u.region] < 0 ? 999 : d[u.region]) && r() < 0.5) continue; // nothing better: hold
    const occ = at.get(dest);
    const o: Order = { kind: 'move', unit: u.region, to: dest };
    if (checkOrder(ctx, n.id, o)) continue;
    if (occ && occ.nation !== n.id) {
      // find a helper
      const helper = mine.find((h) => h !== u && !orders.has(h.region) && supportReach(map, h, ctx.rules).includes(dest));
      if (!helper) continue; // wait for a partner
      orders.set(helper.region, { kind: 'support', unit: helper.region, target: u.region, to: dest });
    }
    orders.set(u.region, o);
    claimed.add(dest);
  }
  return [...orders.values()];
}
export type { Unit };
