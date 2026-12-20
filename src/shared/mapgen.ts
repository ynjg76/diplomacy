// Procedural generator for the planet Terra. Deterministic for a given seed, so the
// server, the browser and the offline demo all build exactly the same board.
import { mulberry32, makeNoise3, fbm, shuffle, latLonToVec, vecToLatLon } from './rng.ts';
import { places } from './places.ts';
import { CULTURES, loreLine } from './names.ts';

export type RegionType = 'land' | 'sea' | 'ice';
export interface Region {
  id: number;
  name: string;
  type: RegionType;
  terrain: string;
  coastal: boolean;
  holding: boolean;
  lat: number; // label point
  lon: number;
  continent: string; // continent or ocean name; used for regional channels
  culture: string | null;
  lore: string;
  adj: number[]; // every touching region (any type)
}
export interface GameMap {
  seed: number;
  version: string;
  seeds: number[]; // flattened xyz of Voronoi seeds, used to rebuild the raster
  regions: Region[];
}

export const RASTER_W = 2048;
export const RASTER_H = 1024;
const N_SEEDS = 2200;
const LAND_SHARE = 0.31;
const ICE_LAT = 71;

// ---------- Voronoi lookup with domain warp (wiggly, natural borders) ----------
export function makeLocator(seeds: number[], seed: number) {
  const n = seeds.length / 3;
  const G = 20; // grid cells per axis over the cube [-1.1, 1.1]
  const cell = 2.2 / G;
  const buckets: number[][] = Array.from({ length: G * G * G }, () => []);
  const ci = (v: number) => Math.max(0, Math.min(G - 1, Math.floor((v + 1.1) / cell)));
  for (let i = 0; i < n; i++) buckets[ci(seeds[i * 3]) * G * G + ci(seeds[i * 3 + 1]) * G + ci(seeds[i * 3 + 2])].push(i);
  const nx = makeNoise3(seed + 11), ny = makeNoise3(seed + 12), nz = makeNoise3(seed + 13);
  const W1 = 0.055, F1 = 3.2, W2 = 0.018, F2 = 11;
  return (x: number, y: number, z: number): number => {
    // domain warp
    const wx = x + W1 * nx(x * F1, y * F1, z * F1) + W2 * nx(x * F2 + 7, y * F2, z * F2);
    const wy = y + W1 * ny(x * F1, y * F1, z * F1) + W2 * ny(x * F2, y * F2 + 7, z * F2);
    const wz = z + W1 * nz(x * F1, y * F1, z * F1) + W2 * nz(x * F2, y * F2, z * F2 + 7);
    const l = Math.hypot(wx, wy, wz);
    const px = wx / l, py = wy / l, pz = wz / l;
    const cx = ci(px), cy = ci(py), cz = ci(pz);
    let best = -1, bd = Infinity;
    for (let r = 1; r <= 3 && (best < 0 || r === 2); r++) {
      for (let a = cx - r; a <= cx + r; a++) for (let b = cy - r; b <= cy + r; b++) for (let c = cz - r; c <= cz + r; c++) {
        if (a < 0 || b < 0 || c < 0 || a >= G || b >= G || c >= G) continue;
        for (const i of buckets[a * G * G + b * G + c]) {
          const dx = seeds[i * 3] - px, dy = seeds[i * 3 + 1] - py, dz = seeds[i * 3 + 2] - pz;
          const d = dx * dx + dy * dy + dz * dz;
          if (d < bd) { bd = d; best = i; }
        }
      }
      if (best >= 0 && Math.sqrt(bd) < cell * r) break;
    }
    return best;
  };
}

export function pixelLatLon(x: number, y: number, w = RASTER_W, h = RASTER_H): [number, number] {
  return [90 - ((y + 0.5) / h) * 180, ((x + 0.5) / w) * 360 - 180];
}

/** Region id for every pixel of an equirectangular raster (row 0 = north pole). */
export function buildRaster(map: Pick<GameMap, 'seeds' | 'seed'>, w = RASTER_W, h = RASTER_H): Uint16Array {
  const loc = makeLocator(map.seeds, map.seed);
  const out = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [lat, lon] = pixelLatLon(x, y, w, h);
      const v = latLonToVec(lat, lon);
      out[y * w + x] = loc(v[0], v[1], v[2]);
    }
  }
  return out;
}

export function generateMap(seed = 7031): { map: GameMap; raster: Uint16Array } {
  const rng = mulberry32(seed);
  // Fibonacci sphere with jitter
  const seeds: number[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N_SEEDS; i++) {
    const y = 1 - ((i + 0.5) / N_SEEDS) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    let x = Math.cos(th) * r + (rng() - 0.5) * 0.045;
    let yy = y + (rng() - 0.5) * 0.045;
    let z = Math.sin(th) * r + (rng() - 0.5) * 0.045;
    const l = Math.hypot(x, yy, z);
    seeds.push(+(x / l).toFixed(6), +(yy / l).toFixed(6), +(z / l).toFixed(6));
  }
  const raster = buildRaster({ seeds, seed });
  const n = N_SEEDS;

  // adjacency + centroids from the raster (so borders on screen = borders in the rules)
  const touch = new Map<number, number>();
  const cx = new Float64Array(n), cy = new Float64Array(n), cz = new Float64Array(n), area = new Float64Array(n);
  for (let y = 0; y < RASTER_H; y++) {
    const [lat] = pixelLatLon(0, y);
    const wgt = Math.cos((lat * Math.PI) / 180);
    for (let x = 0; x < RASTER_W; x++) {
      const id = raster[y * RASTER_W + x];
      const [la, lo] = pixelLatLon(x, y);
      const v = latLonToVec(la, lo);
      cx[id] += v[0] * wgt; cy[id] += v[1] * wgt; cz[id] += v[2] * wgt; area[id] += wgt;
      const right = raster[y * RASTER_W + ((x + 1) % RASTER_W)];
      if (right !== id) { const k = Math.min(id, right) * 65536 + Math.max(id, right); touch.set(k, (touch.get(k) || 0) + 1); }
      if (y + 1 < RASTER_H) {
        const down = raster[(y + 1) * RASTER_W + x];
        if (down !== id) { const k = Math.min(id, down) * 65536 + Math.max(id, down); touch.set(k, (touch.get(k) || 0) + 1); }
      }
    }
  }
  const adj: Set<number>[] = Array.from({ length: n }, () => new Set());
  for (const [k, c] of touch) {
    if (c < 3) continue; // ignore single-corner contacts
    const a = Math.floor(k / 65536), b = k % 65536;
    adj[a].add(b); adj[b].add(a);
  }

  // elevation per seed -> land / sea / ice
  const en = makeNoise3(seed + 101), mn = makeNoise3(seed + 202);
  const elev = new Float64Array(n), moist = new Float64Array(n), lat = new Float64Array(n), lon = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = cx[i], y = cy[i], z = cz[i];
    [lat[i], lon[i]] = vecToLatLon(x, y, z);
    const l = Math.hypot(x, y, z);
    const px = x / l, py = y / l, pz = z / l;
    elev[i] = fbm(en, px * 1.35 + 3, py * 1.35, pz * 1.35, 5) + 0.18 * en(px * 0.6, py * 0.6 + 9, pz * 0.6);
    moist[i] = fbm(mn, px * 2 + 1, py * 2, pz * 2, 3);
  }
  const type: RegionType[] = new Array(n);
  const candidates: number[] = [];
  for (let i = 0; i < n; i++) {
    if (Math.abs(lat[i]) > ICE_LAT) type[i] = 'ice';
    else candidates.push(i);
  }
  const sorted = [...candidates].sort((a, b) => elev[b] - elev[a]);
  const landCut = elev[sorted[Math.floor(sorted.length * LAND_SHARE)]];
  for (const i of candidates) type[i] = elev[i] > landCut ? 'land' : 'sea';
  // ice never touches the board: drop adjacency with ice
  for (let i = 0; i < n; i++) if (type[i] === 'ice') { for (const j of adj[i]) adj[j].delete(i); }
  // land that touches no sea and no land? impossible; lone sea pockets inside land become lakes = keep as sea

  // continents: connected land components
  const comp = new Int32Array(n).fill(-1);
  const comps: number[][] = [];
  for (let i = 0; i < n; i++) {
    if (type[i] !== 'land' || comp[i] >= 0) continue;
    const c: number[] = [];
    const st = [i]; comp[i] = comps.length;
    while (st.length) {
      const k = st.pop()!; c.push(k);
      for (const j of adj[k]) if (type[j] === 'land' && comp[j] < 0) { comp[j] = comps.length; st.push(j); }
    }
    comps.push(c);
  }
  const order = comps.map((c, i) => i).sort((a, b) => comps[b].length - comps[a].length);
  const contNames = ['Pacifica', 'Atlantica', 'Meridian', 'Solana', 'Oceania', 'Altura'];
  const contName = new Map<number, string>();
  order.forEach((ci, rank) => contName.set(ci, comps[ci].length >= 14 && rank < contNames.length ? contNames[rank] : 'Outer Islands'));

  // seas grouped into oceans by longitude/latitude bands for channels
  const oceanName = (la: number, lo: number) => {
    if (la > 35) return 'North Ocean';
    if (la < -35) return 'Southern Ocean';
    if (lo < -60) return 'West Pacific';
    if (lo < 60) return 'Central Ocean';
    return 'East Pacific';
  };

  // holdings: no two adjacent, about 1 in 3 land regions
  const land = candidates.filter((i) => type[i] === 'land');
  const holding = new Uint8Array(n);
  const target = Math.round(land.length / 3);
  let count = 0;
  for (const i of shuffle(rng, [...land])) {
    if (count >= target) break;
    if ([...adj[i]].some((j) => holding[j])) continue;
    holding[i] = 1; count++;
  }

  // cultures: 7 homeland centres by farthest-point sampling on big continents
  const bigLand = land.filter((i) => comps[comp[i]].length >= 14);
  const centres: number[] = [bigLand[Math.floor(rng() * bigLand.length)]];
  const dist2 = (a: number, b: number) => (cx[a] / area[a] - cx[b] / area[b]) ** 2 + (cy[a] / area[a] - cy[b] / area[b]) ** 2 + (cz[a] / area[a] - cz[b] / area[b]) ** 2;
  while (centres.length < CULTURES.length) {
    let best = -1, bd = -1;
    for (const i of bigLand) { const d = Math.min(...centres.map((c) => dist2(i, c))); if (d > bd) { bd = d; best = i; } }
    centres.push(best);
  }
  const culture: (string | null)[] = new Array(n).fill(null);
  for (const i of land) {
    let best = 0, bd = Infinity;
    centres.forEach((c, k) => { const d = dist2(i, c); if (d < bd) { bd = d; best = k; } });
    culture[i] = CULTURES[best].id;
  }

  const coastal = (i: number) => type[i] === 'land' && [...adj[i]].some((j) => type[j] === 'sea');
  const terrainOf = (i: number): string => {
    if (type[i] === 'ice') return 'ice';
    if (type[i] === 'sea') {
      const nearLand = [...adj[i]].some((j) => type[j] === 'land');
      return nearLand ? 'shallows' : 'deep';
    }
    const h = elev[i] - landCut, m = moist[i], al = Math.abs(lat[i]);
    if (h > 0.2) return 'mountains';
    if (al > 55) return 'tundra';
    if (h > 0.12) return 'hills';
    if (al < 30 && m < -0.08) return 'desert';
    if (m > 0.1) return al < 25 ? 'jungle' : 'forest';
    if (m < -0.02) return 'steppe';
    if (coastal(i) && m > 0.04) return 'marsh';
    return 'plains';
  };

  // Keep naming independent of the random stream that determines geography.
  const labels = mulberry32(seed ^ 0x7e21);
  const pools = new Map<string, string[]>();
  for (const c of CULTURES) pools.set(c.id, shuffle(labels, [...places[c.id]]));
  function marineNames(roots: string[], forms: string[]) {
    return shuffle(labels, roots.flatMap(root => forms.map(form => root + ' ' + form)));
  }
  pools.set('deep', marineNames(places.ocean, ['Basin','Rise','Trench','Ridge','Passage','Deep']));
  pools.set('shallows', marineNames(places.ocean, ['Bay','Sound','Strait','Banks','Channel']));
  pools.set('ice', marineNames(places.polar, ['Ice Shelf','Glacier','Ice Field','Ice Cap']));
  const counts = new Map<string, number>();
  const regions: Region[] = [];
  for (let i = 0; i < n; i++) {
    const t = type[i];
    const terrain = terrainOf(i);
    const key = t === 'land' ? culture[i]! : t === 'sea' ? terrain : 'ice';
    const list = pools.get(key)!;
    const index = counts.get(key) ?? 0;
    counts.set(key, index + 1);
    const base = list[index % list.length];
    const name = index < list.length ? base : base + ' District ' + Math.floor(index / list.length);
    const r = mulberry32(seed * 7919 + i);
    regions.push({
      id: i,
      name,
      type: t,
      terrain,
      coastal: coastal(i),
      holding: !!holding[i],
      lat: +lat[i].toFixed(3),
      lon: +lon[i].toFixed(3),
      continent: t === 'land' ? contName.get(comp[i])! : t === 'sea' ? oceanName(lat[i], lon[i]) : 'Polar Zone',
      culture: culture[i],
      lore: t === 'ice' ? 'Permanent ice prevents troop movements.' : loreLine(r, terrain, !!holding[i]),
      adj: [...adj[i]].sort((a, b) => a - b),
    });
  }
  return { map: { seed, version: `terra-${seed}-2`, seeds, regions }, raster };
}

// ---------- movement graph helpers used by the rules ----------
export type UnitType = 'legion' | 'fleet';
export function canOccupy(r: Region, t: UnitType) {
  if (r.type === 'ice') return false;
  if (t === 'legion') return r.type === 'land';
  return r.type === 'sea' || r.coastal;
}
/** Can a unit of type t move directly from a to b? */
export function adjacentFor(map: GameMap, a: number, b: number, t: UnitType): boolean {
  const A = map.regions[a], B = map.regions[b];
  if (!A || !B || !A.adj.includes(b)) return false;
  if (!canOccupy(A, t) || !canOccupy(B, t)) return false;
  if (t === 'fleet' && A.type === 'land' && B.type === 'land') {
    // coast to coast only along a shared sea
    return A.adj.some((s) => map.regions[s].type === 'sea' && B.adj.includes(s));
  }
  return true;
}
