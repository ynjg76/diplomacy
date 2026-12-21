// Order legality helpers shared by the browser (to only offer legal orders) and the
// server (to re-check everything it receives).
import { adjacentFor, canOccupy, type GameMap } from './mapgen.ts';
import type { Order, Unit, UnitRules } from './engine.ts';

export function neighbours(map: GameMap, unit: Unit, rules?: UnitRules): number[] {
  return map.regions[unit.region].adj.filter((r) => adjacentFor(map, unit.region, r, unit.type) && (!rules?.canEnter || rules.canEnter(unit, r)));
}

/** Land regions a legion could reach by convoy through sea regions that hold fleets. */
export function convoyTargets(map: GameMap, unit: Unit, units: Unit[], rules?: UnitRules): number[] {
  if (unit.type !== 'legion') return [];
  if (rules && (rules.convoys === false || (rules.canBeConvoyed && !rules.canBeConvoyed(unit)))) return [];
  const fleetSeas = new Set(units.filter((u) => u.type === 'fleet' && map.regions[u.region].type === 'sea').map((u) => u.region));
  const start = map.regions[unit.region].adj.filter((s) => fleetSeas.has(s));
  const seen = new Set(start);
  const q = [...start];
  const out = new Set<number>();
  while (q.length) {
    const s = q.shift()!;
    for (const n of map.regions[s].adj) {
      const R = map.regions[n];
      if (fleetSeas.has(n) && !seen.has(n)) { seen.add(n); q.push(n); }
      if (R.type === 'land' && R.coastal && n !== unit.region && !adjacentFor(map, unit.region, n, 'legion') && (!rules?.canEnter || rules.canEnter(unit, n))) out.add(n);
    }
  }
  return [...out];
}

export function moveTargets(map: GameMap, unit: Unit, units: Unit[], rules?: UnitRules) {
  const near = neighbours(map, unit, rules);
  const extra = (rules?.extraMoves?.(unit) ?? []).filter((r) => !near.includes(r));
  const sea = convoyTargets(map, unit, units, rules).filter((r) => !extra.includes(r));
  return [...near, ...extra, ...sea];
}

/** Regions this unit can lend support into. */
export function supportReach(map: GameMap, unit: Unit, rules?: UnitRules) {
  return rules?.supportRange?.(unit) ?? neighbours(map, unit, rules);
}

// ---------------- what the two-step orders offer ----------------
// Support: pick a unit, then where it is going (or the unit again, to help it hold).

/** Where `unit` can help the unit in `helped`: its own region (hold) and every move of it within reach. */
export function supportInto(map: GameMap, unit: Unit, helped: Unit, units: Unit[], rules?: UnitRules): number[] {
  const reach = new Set(supportReach(map, unit, rules));
  return [helped.region, ...moveTargets(map, helped, units, rules)].filter((r) => reach.has(r));
}
/** Units that `unit` can help in some way. */
export function supportable(map: GameMap, unit: Unit, units: Unit[], rules?: UnitRules): number[] {
  return units.filter((u) => u !== unit && u.region !== unit.region && u.nation !== 0 && supportInto(map, unit, u, units, rules).length).map((u) => u.region);
}
/** Coasts along the seas joined to this fleet's sea through other fleets: a convoy can run along all of them. */
function convoyShore(map: GameMap, fleet: Unit, units: Unit[]): Set<number> {
  if (fleet.type !== 'fleet' || map.regions[fleet.region].type !== 'sea') return new Set();
  const seas = new Set(units.filter((u) => u.type === 'fleet' && map.regions[u.region].type === 'sea').map((u) => u.region));
  const seen = new Set([fleet.region]), q = [fleet.region];
  while (q.length) for (const n of map.regions[q.shift()!].adj) if (seas.has(n) && !seen.has(n)) { seen.add(n); q.push(n); }
  return new Set([...seen].flatMap((s) => map.regions[s].adj));
}
/** Where this fleet's convoy can land the unit in `carried`. */
export function landings(map: GameMap, fleet: Unit, carried: Unit, units: Unit[], rules?: UnitRules): number[] {
  const shore = convoyShore(map, fleet, units);
  return shore.has(carried.region) ? convoyTargets(map, carried, units, rules).filter((t) => shore.has(t)) : [];
}
/** Land units this fleet can carry somewhere. */
export function carriable(map: GameMap, fleet: Unit, units: Unit[], rules?: UnitRules): number[] {
  return units.filter((u) => u.type === 'legion' && u.nation !== 0 && landings(map, fleet, u, units, rules).length).map((u) => u.region);
}

/** Geodesic-ish graph distance on any passable region, used for bots and retreats. */
export function bfs(map: GameMap, from: number[], passable: (r: number) => boolean = (r) => map.regions[r].type !== 'ice'): Int32Array {
  const d = new Int32Array(map.regions.length).fill(-1);
  const q: number[] = [];
  for (const f of from) { d[f] = 0; q.push(f); }
  for (let i = 0; i < q.length; i++) {
    const r = q[i];
    for (const n of map.regions[r].adj) if (d[n] < 0 && passable(n)) { d[n] = d[r] + 1; q.push(n); }
  }
  return d;
}

export interface Ctx {
  map: GameMap;
  units: Unit[];
  owner: number[];
  /** true when the two nations may not fight (newcomer protection). */
  shielded: (a: number, b: number) => boolean;
  /** Era abilities (see eras.ts); missing = the classic rules. */
  rules?: UnitRules;
}

/** Returns null when legal, otherwise a plain-language reason. */
export function checkOrder(ctx: Ctx, nation: number, o: Order): string | null {
  const { map, units, rules } = ctx;
  const at = new Map(units.map((u) => [u.region, u]));
  const u = at.get(o.unit);
  if (!u || u.nation !== nation) return 'That is not your unit.';
  if (o.kind === 'hold') return null;
  if (o.kind === 'move') {
    if (!canOccupy(map.regions[o.to], u.type)) return 'That unit cannot go there.';
    if (!moveTargets(map, u, units, rules).includes(o.to)) return rules?.canEnter && !rules.canEnter(u, o.to) && map.regions[u.region].adj.includes(o.to) ? 'That unit cannot go there.' : 'That region is out of reach.';
    const occ = at.get(o.to);
    const victim = occ && occ.nation > 0 ? occ.nation : ctx.owner[o.to] > 0 ? ctx.owner[o.to] : 0;
    if (victim && victim !== nation && ctx.shielded(nation, victim)) return 'Newcomer protection: these nations cannot fight yet.';
    return null;
  }
  if (o.kind === 'support') {
    const t = at.get(o.target);
    if (!t) return 'There is no unit there to support.';
    if (o.target === o.unit) return 'A unit cannot support itself.';
    const reach = supportReach(map, u, rules);
    if (o.to === undefined) return reach.includes(o.target) ? null : 'Too far away to support that unit.';
    if (!reach.includes(o.to)) return 'Your unit cannot reach that region to support.';
    if (!moveTargets(map, t, units, rules).includes(o.to)) return 'That unit cannot move there.';
    return null;
  }
  if (o.kind === 'convoy') {
    if (rules?.convoys === false) return 'Convoys are not used in Simple worlds.';
    if (u.type !== 'fleet' || map.regions[u.region].type !== 'sea') return 'Only fleets at sea can convoy.';
    const t = at.get(o.target);
    if (!t || t.type !== 'legion') return 'Only land units can be convoyed.';
    if (map.regions[o.to].type !== 'land') return 'Convoys must land on a coast.';
    return null;
  }
  return 'Unknown order.';
}

export function describeOrder(map: GameMap, o: Order, type?: string): string {
  const n = (r: number) => map.regions[r]?.name ?? '?';
  const t = type ? `${type[0].toUpperCase()}${type.slice(1)} ` : '';
  switch (o.kind) {
    case 'hold': return `${t}${n(o.unit)} holds`;
    case 'move': return `${t}${n(o.unit)} → ${n(o.to)}`;
    case 'support': return o.to === undefined ? `${t}${n(o.unit)} supports ${n(o.target)} holding` : `${t}${n(o.unit)} supports ${n(o.target)} → ${n(o.to)}`;
    case 'convoy': return `${t}${n(o.unit)} convoys ${n(o.target)} → ${n(o.to)}`;
  }
}

// ---------------- plain-language advice ----------------
// Used to warn about orders that cannot succeed before the tick, and to explain failures after.

function supportsMove(o: Order | undefined, from: number, to: number) {
  return !!o && o.kind === 'support' && o.target === from && o.to === to;
}

/** Planned attack before cuts, competing moves and dislodgements. */
export function plannedStrength(unit: Unit, to: number, units: Unit[], plan: Order[], rules: UnitRules) {
  let strength = 1 + (rules.attackBonus?.(unit, to) ?? 0);
  for (const order of plan) {
    if (!supportsMove(order, unit.region, to)) continue;
    const supporter = units.find(u => u.region === order.unit);
    if (supporter) strength += rules.supportWeight?.(supporter, to, true) ?? 1;
  }
  return strength;
}

/** Warnings, keyed by unit region, for one nation's planned orders. units: everything on the board. */
export function orderWarnings(map: GameMap, nation: number, units: Unit[], orders: Map<number, Order>, rules?: UnitRules): Map<number, string> {
  const out = new Map<number, string>();
  const at = new Map(units.map((u) => [u.region, u]));
  const mine = units.filter((u) => u.nation === nation);
  const name = (r: number) => map.regions[r].name;
  for (const u of mine) {
    const o = orders.get(u.region);
    if (!o) continue;
    if (o.kind === 'move') {
      const twin = mine.find((v) => v !== u && orders.get(v.region)?.kind === 'move' && (orders.get(v.region) as any).to === o.to);
      if (twin) { out.set(u.region, `Your unit in ${name(twin.region)} is also moving to ${name(o.to)}. Equal attacks block each other. Consider changing the plan so you have one move and the other support it.`); continue; }
      const defender = at.get(o.to);
      const supported = mine.some((v) => v !== u && supportsMove(orders.get(v.region), u.region, o.to));
      if (defender && defender.nation !== nation && !supported && (rules?.attackBonus?.(u, o.to) ?? 0) <= (rules?.holdBonus?.(defender) ?? 0)) {
        out.set(u.region, defender.nation === 0
          ? `${name(o.to)} has a free-city garrison. One unit alone only bounces off it: give another unit a support order for this move.`
          : `${name(o.to)} is occupied. An attack without support only wins if the defender leaves: add a support order.`);
      }
    } else if (o.kind === 'support') {
      const target = at.get(o.target);
      if (target && target.nation === nation) {
        const theirs = orders.get(o.target);
        const moving = theirs?.kind === 'move' ? theirs.to : undefined;
        if (o.to !== undefined && moving !== o.to) out.set(u.region, `This supports ${name(o.target)} into ${name(o.to)}, but that unit is not ordered to move there, so the support will do nothing.`);
        else if (o.to === undefined && moving !== undefined) out.set(u.region, `This supports ${name(o.target)} holding, but that unit is moving away, so the support will do nothing.`);
      }
    }
  }
  return out;
}

/** Why a resolved order failed, in plain words. all: every order of the day; before: units at the start. */
export function explainFailure(map: GameMap, r: { order: Order; nation: number; success: boolean; note?: string }, all: Order[], before: Unit[]): string | undefined {
  if (r.success) return undefined;
  const o = r.order;
  const at = new Map(before.map((u) => [u.region, u]));
  const byUnit = new Map(all.map((x) => [x.unit, x]));
  const name = (x: number) => map.regions[x].name;
  if (o.kind === 'move') {
    const rivals = all.filter((x) => x.kind === 'move' && x.to === o.to && x.unit !== o.unit);
    const own = rivals.find((x) => at.get(x.unit)?.nation === r.nation);
    if (own) return `bounced: your unit from ${name(own.unit)} also moved into ${name(o.to)}, so they blocked each other. Have one move and the other support it.`;
    const supports = all.filter((x) => supportsMove(x, o.unit, o.to)).length;
    const def = at.get(o.to);
    const defStays = def && byUnit.get(def.region)?.kind !== 'move';
    if (def && def.nation === 0 && supports === 0) return 'bounced: free-city garrisons hold with strength 1, so a lone attack ties and fails. Attack with one unit and support it with another.';
    if (rivals.length) return `bounced: another nation also moved into ${name(o.to)} with at least equal strength.`;
    if (def && defStays) return `bounced: the defender in ${name(o.to)} was at least as strong${supports ? ' (your support may have been cut)' : ''}. Add more support.`;
    return 'bounced';
  }
  if (o.kind === 'support') {
    const t = byUnit.get(o.target);
    const matches = o.to === undefined ? t?.kind !== 'move' : t?.kind === 'move' && t.to === o.to;
    if (!matches) return 'void: the unit you supported was not ordered to make that move.';
    return 'cut: the supporting unit was attacked, which cancels its support.';
  }
  return r.note;
}
