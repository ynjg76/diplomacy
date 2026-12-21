// Every order the match screen offers, for every unit of every era, checked three ways: the server
// accepts it, the adjudicator carries it out as given, and support really changes who wins.
import { describe, it, expect } from 'vitest';
import { adjudicate, type Order, type Unit, type UnitRules } from '../src/shared/engine.ts';
import { ERAS, roster, type Complexity, type Era, type UnitSpec } from '../src/shared/eras.ts';
import { adjacentFor, canOccupy, generateMap } from '../src/shared/mapgen.ts';
import { carriable, checkOrder, landings, moveTargets, plannedStrength, supportable, supportInto } from '../src/shared/rules.ts';
import { rulesFor, TERRA_SETUP } from '../src/shared/setup.ts';
import { artFor, hasArt } from '../src/client/unitart.ts';

const { map } = generateMap(42, { regions: 260, land: 'continents', sea: 'normal' });
const LEVELS: Complexity[] = ['simple', 'standard', 'advanced'];
const make = (s: UnitSpec, region: number, nation: number): Unit => ({ region, nation, type: s.base, ...(s.tier === 'basic' ? {} : { kind: s.id }) });
const canStand = (s: UnitSpec, r: number) => canOccupy(map.regions[r], s.base) && map.regions[r].type !== 'ice' && !(s.coastal && map.regions[r].terrain === 'deep') && !(s.air && map.regions[r].type !== 'land');

/** A crowded corner of the map: this era's units dealt out to two nations over neighbouring regions. */
function crowd(era: Era, level: Complexity, start: number) {
  const specs = roster(era, level);
  const seen = new Set([start]), q = [start], units: Unit[] = [], owner = map.regions.map(() => 0);
  for (let i = 0; q.length && units.length < specs.length * 4; i++) {
    const r = q.shift()!;
    for (const a of map.regions[r].adj) if (!seen.has(a)) { seen.add(a); q.push(a); }
    const nation = 1 + (Math.floor(i / 3) % 2);
    if (map.regions[r].type === 'land') owner[r] = nation;
    if (i % 3 === 2) continue; // leave gaps, so roads, railways and blitzes have somewhere to go
    const spec = specs.map((_, k) => specs[(units.length + k) % specs.length]).find((s) => canStand(s, r));
    if (spec) units.push(make(spec, r, nation));
  }
  const nations = [1, 2].map((id) => ({ id, home: owner.flatMap((o, r) => (o === id && map.regions[r].holding ? [r] : [])) }));
  const rules = rulesFor({ ...TERRA_SETUP, era: era.id, complexity: level }, map, { units, owner, nations });
  return { units, owner, rules, ctx: { map, units, owner, shielded: () => false, rules } };
}
const starts = map.regions.filter((r) => r.type === 'land' && r.coastal && r.holding).filter((_, i) => i % 6 === 0).map((r) => r.id);
const refused = (units: Unit[], o: Order, rules: UnitRules) =>
  ['cannot move to own region', 'not adjacent', 'no unit to support', 'cannot reach', 'convoys are off', 'only fleets at sea convoy', 'no legion to convoy']
    .includes(adjudicate(map, units, [o], rules).results.find((r) => r.order.unit === o.unit)!.note ?? '');

describe.each(ERAS.flatMap((e) => LEVELS.map((l) => [e.name, l, e] as const)))('%s, %s', (_n, level, era) => {
  it('accepts and carries out every move, support and convoy it offers', () => {
    const used = new Map<string, Set<string>>();
    for (const start of starts) {
      const { units, rules, ctx } = crowd(era, level, start);
      const at = new Map(units.map((u) => [u.region, u]));
      for (const u of units) {
        const offered: Order[] = moveTargets(map, u, units, rules).map((to) => ({ kind: 'move', unit: u.region, to }));
        for (const t of supportable(map, u, units, rules)) for (const to of supportInto(map, u, at.get(t)!, units, rules)) {
          offered.push(to === t ? { kind: 'support', unit: u.region, target: t } : { kind: 'support', unit: u.region, target: t, to });
        }
        if (rules.convoys !== false) for (const t of carriable(map, u, units, rules)) for (const to of landings(map, u, at.get(t)!, units, rules)) offered.push({ kind: 'convoy', unit: u.region, target: t, to });
        for (const o of offered) {
          const say = `${u.kind ?? u.type} ${JSON.stringify(o)}`;
          expect(checkOrder(ctx, u.nation, o), say).toBeNull();
          expect(refused(units, o, rules), say).toBe(false);
          const k = u.kind ?? era.units.find((s) => s.tier === 'basic' && s.base === u.type)!.id;
          used.set(k, (used.get(k) ?? new Set()).add(o.kind));
        }
      }
    }
    // no unit is left without a working move and support
    for (const s of roster(era, level)) expect([...(used.get(s.id) ?? [])], s.name).toEqual(expect.arrayContaining(['move', 'support']));
  });
  if (level === 'simple') return;

  it.each(roster(era, level).map((s) => [s.name, s] as const))('%s: its support turns a bounce into a win, at every distance it reaches', (_s, spec) => {
    const foot = era.units[0];
    const steps = new Set<number>();
    for (const target of map.regions) {
      // a plain defender on land, out of the way of terrain and city bonuses; a second basic unit attacks it
      if (target.type !== 'land' || target.holding) continue;
      const from = target.adj.find((a) => map.regions[a].type === 'land' && !map.regions[a].holding);
      if (from === undefined) continue;
      const units = [make(foot, from, 1), make(foot, target.id, 2)];
      const near = target.adj.concat(target.adj.flatMap((a) => map.regions[a].adj)).filter((r) => r !== from && r !== target.id && canStand(spec, r));
      for (const r of new Set(near.slice(0, 40))) {
        const helper = make(spec, r, 1), all = [...units, helper];
        const owner = map.regions.map((_, i) => (i === target.id ? 2 : i === from || i === r ? 1 : 0));
        const rules = rulesFor({ ...TERRA_SETUP, era: era.id, complexity: level }, map, { units: all, owner, nations: [] });
        if (!supportInto(map, helper, units[0], all, rules).includes(target.id)) continue;
        const move: Order = { kind: 'move', unit: from, to: target.id };
        const support: Order = { kind: 'support', unit: r, target: from, to: target.id };
        const won = (orders: Order[]) => adjudicate(map, all, orders, rules).moved.some((m) => m.to === target.id);
        expect(won([move])).toBe(false);
        expect(won([move, support]), `${spec.name} from ${map.regions[r].name}`).toBe(true);
        expect(plannedStrength(units[0], target.id, all, [move, support], rules)).toBe(2);
        steps.add(target.adj.includes(r) ? 1 : 2);
      }
      if (steps.has(1) && (steps.has(2) || !spec.range)) break;
    }
    expect([...steps].sort()).toEqual(spec.range ? [1, 2] : [1]);
  });
});

describe('support details', () => {
  const rulesOf = (era: Era['id'], units: Unit[], owner = map.regions.map(() => 0)) => rulesFor({ ...TERRA_SETUP, era, complexity: 'advanced' }, map, { units, owner, nations: [] });
  it('siege guns count double only when attacking a city, not when propping up its defender', () => {
    const city = map.regions.find((r) => r.type === 'land' && r.holding && r.adj.filter((a) => map.regions[a].type === 'land').length >= 2)!;
    const [a] = city.adj.filter((x) => map.regions[x].type === 'land');
    for (const [era, kind] of [['classical', 'siege'], ['medieval', 'trebuchet'], ['gunpowder', 'cannon']] as const) {
      const gun: Unit = { region: a, nation: 1, type: 'legion', kind };
      const rules = rulesOf(era, [gun]);
      expect(rules.supportWeight!(gun, city.id, true)).toBe(2);
      expect(rules.supportWeight!(gun, city.id, false)).toBe(1);
    }
  });
  it('ships with range reach over water, never across land into the next sea', () => {
    for (const [era, kind] of [['ww2', 'carrier'], ['coldwar', undefined]] as const) for (const sea of map.regions.filter((r) => canOccupy(r, 'fleet'))) {
      const ship: Unit = { region: sea.id, nation: 1, type: 'fleet', ...(kind ? { kind } : {}) };
      const reach = rulesOf(era, [ship]).supportRange!(ship)!;
      for (const a of sea.adj) if (adjacentFor(map, sea.id, a, 'fleet')) expect(reach).toContain(a);
      for (const r of reach) if (!adjacentFor(map, sea.id, r, 'fleet')) {
        expect(sea.adj.some((m) => map.regions[m].type === 'sea' && adjacentFor(map, m, r, 'fleet')), `${sea.name} to ${map.regions[r].name}`).toBe(true);
      }
    }
  });
  it('an attack on the supporter cuts long-range support too', () => {
    const target = map.regions.find((t) => t.type === 'land' && !t.holding && t.adj.some((m) => map.regions[m].type === 'land' && map.regions[m].adj.some((g) => map.regions[g].type === 'land' && g !== t.id && !t.adj.includes(g) && map.regions[g].adj.some((x) => map.regions[x].type === 'land' && x !== m && !t.adj.includes(x) && x !== t.id))))!;
    const land = (r: number) => map.regions[r].adj.filter((x) => map.regions[x].type === 'land');
    const mid = land(target.id).find((m) => land(m).some((g) => g !== target.id && !target.adj.includes(g) && land(g).some((x) => x !== m && !target.adj.includes(x) && x !== target.id)))!;
    const gun = land(mid).find((g) => g !== target.id && !target.adj.includes(g) && land(g).some((x) => x !== mid && !target.adj.includes(x) && x !== target.id))!;
    const raider = land(gun).find((x) => x !== mid && !target.adj.includes(x) && x !== target.id)!;
    const units: Unit[] = [{ region: mid, nation: 1, type: 'legion' }, { region: target.id, nation: 2, type: 'legion' }, { region: gun, nation: 1, type: 'legion', kind: 'artillery' }, { region: raider, nation: 2, type: 'legion' }];
    const rules = rulesOf('ww2', units);
    const plan: Order[] = [{ kind: 'move', unit: mid, to: target.id }, { kind: 'support', unit: gun, target: mid, to: target.id }];
    expect(adjudicate(map, units, plan, rules).moved).toHaveLength(1);
    expect(adjudicate(map, units, [...plan, { kind: 'move', unit: raider, to: gun }], rules).moved).toHaveLength(0);
  });
});

describe('unit drawings', () => {
  it('every unit of every era has a drawing of its own', () => {
    const all = ERAS.flatMap((e) => e.units.map((u) => { expect(hasArt(e.id, u.id), `${e.name} ${u.name}`).toBe(true); return JSON.stringify(artFor(e.id, u.id)); }));
    expect(new Set(all).size).toBe(all.length);
  });
});
