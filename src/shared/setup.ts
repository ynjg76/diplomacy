import { goals } from './campaign.ts';
// How a world is set up when it is created: its era, map, size, complexity, hazards and pace.
// Worlds without a setup (the shared world Terra, and worlds made before this existed) play as
// Medieval, Standard, on Terra.
import { adjacentFor, generateMap, LAND_SHAPES, SEA_LEVELS, type GameMap, type LandShape, type MapOptions, type SeaLevel } from './mapgen.ts';
import type { Unit, UnitRules } from './engine.ts';
import { activeRules, eraById, ERAS, specOf, type Complexity, type EraId } from './eras.ts';
import { bfs } from './rules.ts';
import { normalizeQuick, type QuickRules } from './quick.ts';

export type WorldSize = 'skirmish' | 'regional' | 'continental' | 'world';
export type Hazards = 'off' | 'rare' | 'normal' | 'frequent';
export type Pace = 'daily' | 'twice' | 'manual';
export type ComputerNations = 'none' | 'few' | 'fill';

export interface WorldSetup {
  /** Present only in quick games: a chosen turn length, a lobby and an end condition (quick.ts). */
  quick?: QuickRules;
  victory?: keyof typeof goals;
  duration?: number;
  era: EraId; complexity: Complexity;
  /** terra = the shared hand-checked map; random = generated from seed, size, land and sea. */
  map: 'terra' | 'random'; seed: number; size: WorldSize; land: LandShape; sea: SeaLevel;
  hazards: Hazards; pace: Pace; bots: ComputerNations;
}

export const SIZES: Record<WorldSize, { label: string; regions: number; players: string; length: string; bots: number }> = {
  skirmish: { label: 'Skirmish', regions: 260, players: '3 to 7', length: '2 to 3 weeks', bots: 4 },
  regional: { label: 'Regional', regions: 600, players: '8 to 20', length: '1 to 2 months', bots: 10 },
  continental: { label: 'Continental', regions: 1200, players: '20 to 60', length: '2 to 3 months', bots: 24 },
  world: { label: 'World', regions: 2200, players: '60 to 150', length: 'open-ended', bots: 40 },
};
export const LAND_LABELS: Record<LandShape, string> = { continents: 'Continents', pangaea: 'Pangaea', archipelago: 'Archipelago', inland: 'Inland sea' };
export const SEA_LABELS: Record<SeaLevel, string> = { low: 'Low (more land)', normal: 'Normal', high: 'High (less land)' };
export const COMPLEXITY: Record<Complexity, { label: string; text: string }> = {
  simple: { label: 'Simple', text: 'Two basic units, no convoys, no era rules. Good for a first game.' },
  standard: { label: 'Standard', text: 'Basic units and convoys, plus any Standard units and rules for this era.' },
  advanced: { label: 'Advanced', text: 'Every unit and rule of the era.' },
};
export const HAZARD_LABELS: Record<Hazards, string> = { off: 'Off', rare: 'Rare', normal: 'Normal', frequent: 'Frequent' };
export const PACE_LABELS: Record<Pace, string> = { daily: 'Once a day', twice: 'Every 12 hours', manual: 'When the host resolves' };
export const BOT_LABELS: Record<ComputerNations, string> = { none: 'None', few: 'A few', fill: 'Fill the map' };

export const TERRA_SETUP: WorldSetup = {
  era: 'medieval', complexity: 'standard', map: 'terra', seed: 7031, size: 'world', land: 'continents', sea: 'normal',
  hazards: 'normal', pace: 'daily', bots: 'none',
};
export const DEFAULT_SETUP: WorldSetup = { ...TERRA_SETUP, map: 'random', seed: 1, size: 'regional' };

const oneOf = <T extends string | number>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
/** Cleans a setup sent by a browser: anything unknown falls back to the default. */
export function normalizeSetup(raw: any, randomSeed = () => Math.floor(Math.random() * 1e9)): WorldSetup {
  const r = raw && typeof raw === 'object' ? raw : {};
  const map = r.map === 'terra' ? 'terra' : 'random';
  const seed = Number.isInteger(r.seed) && r.seed > 0 && r.seed < 2 ** 31 ? r.seed : randomSeed();
  if (r.quick) {
    const size = r.size === 'regional' ? 'regional' : 'skirmish';
    return {
      ...normalizeSetup({ era: r.era, complexity: r.complexity, bots: r.bots, seed, size, hazards: 'off' }),
      quick: normalizeQuick(r.quick, size),
    };
  }
  return {
    victory: oneOf(r.victory, Object.keys(goals) as (keyof typeof goals)[], 'sandbox'),
    duration: oneOf(r.duration, [30, 60, 100], 60),
    era: oneOf(r.era, ERAS.map((e) => e.id), DEFAULT_SETUP.era),
    complexity: oneOf(r.complexity, ['simple', 'standard', 'advanced'] as const, 'standard'),
    map,
    seed: map === 'terra' ? TERRA_SETUP.seed : seed,
    size: map === 'terra' ? 'world' : oneOf(r.size, Object.keys(SIZES) as WorldSize[], DEFAULT_SETUP.size),
    land: oneOf(r.land, LAND_SHAPES, 'continents'),
    sea: oneOf(r.sea, SEA_LEVELS, 'normal'),
    hazards: oneOf(r.hazards, ['off', 'rare', 'normal', 'frequent'] as const, 'normal'),
    pace: oneOf(r.pace, ['daily', 'twice', 'manual'] as const, 'daily'),
    bots: oneOf(r.bots, ['none', 'few', 'fill'] as const, 'none'),
  };
}
export const setupOf = (db: { setup?: WorldSetup }): WorldSetup => db.setup ?? TERRA_SETUP;

export function mapOptions(s: WorldSetup): MapOptions | null {
  return s.map === 'terra' ? null : { regions: SIZES[s.size].regions, land: s.land, sea: s.sea };
}

// Generated maps take a fraction of a second; keep the recent ones so each is built once per process.
const cache = new Map<string, GameMap>();
export function mapKey(s: WorldSetup) { const o = mapOptions(s); return o ? `${s.seed}:${o.regions}:${o.land}:${o.sea}` : 'terra'; }
/** The map of a world. terra: the shared map, passed in by the caller. */
export function mapFor(s: WorldSetup, terra: GameMap): GameMap {
  const o = mapOptions(s);
  if (!o) return terra;
  const key = mapKey(s);
  let m = cache.get(key);
  if (!m) {
    m = generateMap(s.seed, o).map;
    cache.set(key, m);
    if (cache.size > 16) cache.delete(cache.keys().next().value!);
  } else { cache.delete(key); cache.set(key, m); }
  return m;
}

/** Days between hazards: the first is the soonest, the second the spread. */
export function hazardGap(h: Hazards): [number, number] | null {
  return h === 'off' ? null : h === 'rare' ? [15, 15] : h === 'frequent' ? [2, 5] : [5, 10];
}

const OPEN = new Set(['plains', 'steppe', 'desert', 'tundra']);
export interface RulesWorld { units: Unit[]; owner: number[]; nations: { id: number; home: number[] }[] }
/** True when the era tracks how long units stay put (trenches). */
export function tracksHeld(s: WorldSetup) { return activeRules(eraById(s.era), s.complexity).some((r) => r.id === 'trenches'); }

/** The era's abilities as hooks for the adjudicator and the order checks. */
export function rulesFor(s: WorldSetup, map: GameMap, w: RulesWorld): UnitRules {
  const era = eraById(s.era);
  const on = new Set(activeRules(era, s.complexity).map((r) => r.id));
  const spec = (u: Unit) => specOf(era, u);
  const at = new Map(w.units.map((u) => [u.region, u]));
  const isLand = (r: number) => map.regions[r].type === 'land';
  const homes = new Map(w.nations.map((n) => [n.id, new Set(n.home)]));
  const within = (from: number, steps: number, pass: (r: number) => boolean) => {
    const d = bfs(map, [from], pass);
    const out: number[] = [];
    d.forEach((v, r) => { if (v > 0 && v <= steps) out.push(r); });
    return out;
  };
  const rules: UnitRules = {
    convoys: s.complexity !== 'simple',
    canEnter(u, r) {
      const sp = spec(u);
      if (sp.coastal && map.regions[r].terrain === 'deep') return false;
      if (sp.air) return isLand(r) && w.owner[r] === u.nation;
      return true;
    },
    canBeConvoyed: (u) => !spec(u).air,
    extraMoves(u) {
      const sp = spec(u);
      if (u.type !== 'legion' || sp.air || u.nation <= 0) return [];
      const out = new Set<number>();
      const empty = (r: number) => !at.has(r);
      const twoSteps = (mid: (r: number) => boolean) => {
        for (const m of map.regions[u.region].adj) {
          if (!isLand(m) || !empty(m) || !mid(m)) continue;
          for (const t of map.regions[m].adj) if (t !== u.region && isLand(t) && !map.regions[u.region].adj.includes(t)) out.add(t);
        }
      };
      if (sp.blitz) twoSteps((m) => w.owner[m] === 0 || w.owner[m] === u.nation);
      else if (on.has('roads') && sp.icon === 'foot') twoSteps((m) => w.owner[m] === u.nation);
      if (on.has('railways') && sp.icon === 'foot') {
        // through empty regions of your own, to any region of your own
        const d = bfs(map, [u.region], (r) => isLand(r) && w.owner[r] === u.nation && (empty(r) || r === u.region));
        const reach = new Set<number>();
        d.forEach((v, r) => { if (v > 0) reach.add(r); });
        for (const r of reach) for (const t of map.regions[r].adj) if (isLand(t) && w.owner[t] === u.nation) out.add(t);
        for (const r of reach) out.add(r);
      }
      out.delete(u.region);
      for (const a of map.regions[u.region].adj) out.delete(a);
      return [...out];
    },
    supportRange(u) {
      const sp = spec(u);
      if (!sp.range || sp.range < 2) return undefined;
      if (sp.air) return within(u.region, sp.range, (r) => map.regions[r].type !== 'ice');
      if (u.type === 'legion') return within(u.region, sp.range, isLand);
      // ships: over water into seas and coasts, never across a strip of land to the sea beyond it
      const seen = new Set([u.region]);
      let edge = [u.region];
      for (let step = 0; step < sp.range; step++) {
        const next: number[] = [];
        for (const from of edge) {
          if (step > 0 && map.regions[from].type !== 'sea') continue;
          for (const to of map.regions[from].adj) if (!seen.has(to) && adjacentFor(map, from, to, 'fleet')) { seen.add(to); next.push(to); }
        }
        edge = next;
      }
      seen.delete(u.region);
      return [...seen];
    },
    attackBonus(u, to) {
      const sp = spec(u);
      const t = map.regions[to];
      return (sp.attack ?? 0) + (sp.attackOpen && OPEN.has(t.terrain) ? sp.attackOpen : 0) + (sp.attackSea && t.type === 'sea' ? sp.attackSea : 0);
    },
    holdBonus(u) {
      if (u.nation <= 0) return 0; // free-city garrisons never get era bonuses
      const sp = spec(u);
      let b = sp.defend ?? 0;
      const r = map.regions[u.region];
      if (on.has('castles') && r.holding && homes.get(u.nation)?.has(u.region)) b += 1;
      else if (on.has('forts') && r.holding) b += 1;
      if (on.has('trenches') && (u.held ?? 0) >= 1 && r.type === 'land') b += 1;
      return b;
    },
    supportWeight: (su, to, attacking) => (attacking && spec(su).siege && map.regions[to]?.holding ? 2 : 1),
  };
  return rules;
}
