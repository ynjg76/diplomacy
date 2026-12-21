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
  /** Set on generated worlds (not Terra): how the map was made. Its raster uses the fast border warp. */
  gen?: MapOptions;
}

export type LandShape = 'continents' | 'pangaea' | 'archipelago' | 'inland';
export type SeaLevel = 'low' | 'normal' | 'high';
export interface MapOptions { regions: number; land: LandShape; sea: SeaLevel }
export const LAND_SHAPES: LandShape[] = ['continents', 'pangaea', 'archipelago', 'inland'];
export const SEA_LEVELS: SeaLevel[] = ['low', 'normal', 'high'];
/** Share of the non-polar regions that are land, by sea level (Terra uses normal). */
const LAND_BY_SEA: Record<SeaLevel, number> = { low: 0.4, normal: 0.31, high: 0.23 };

export const RASTER_W = 2048;
export const RASTER_H = 1024;
const N_SEEDS = 2200;
const LAND_SHARE = 0.31;
const ICE_LAT = 71;

// ---------- Voronoi lookup with domain warp (wiggly, natural borders) ----------
export function makeLocator(seeds: number[], seed: number, gen?: MapOptions) {
  const n = seeds.length / 3;
  // grid cells per axis over the cube [-1.1, 1.1]; generated maps scale it so each cell holds about as many seeds as Terra's
  const G = gen ? Math.max(6, Math.round(20 * Math.sqrt(n / N_SEEDS))) : 20;
  const cell = 2.2 / G;
  const buckets: number[][] = Array.from({ length: G * G * G }, () => []);
  const ci = (v: number) => Math.max(0, Math.min(G - 1, Math.floor((v + 1.1) / cell)));
  for (let i = 0; i < n; i++) buckets[ci(seeds[i * 3]) * G * G + ci(seeds[i * 3 + 1]) * G + ci(seeds[i * 3 + 2])].push(i);
  const nx = makeNoise3(seed + 11), ny = makeNoise3(seed + 12), nz = makeNoise3(seed + 13);
  const W1 = 0.055, F1 = 3.2, W2 = 0.018, F2 = 11;
  const warp = (x: number, y: number, z: number, out: number[]) => {
    out[0] = W1 * nx(x * F1, y * F1, z * F1) + W2 * nx(x * F2 + 7, y * F2, z * F2);
    out[1] = W1 * ny(x * F1, y * F1, z * F1) + W2 * ny(x * F2, y * F2 + 7, z * F2);
    out[2] = W1 * nz(x * F1, y * F1, z * F1) + W2 * nz(x * F2, y * F2, z * F2 + 7);
  };
  // Generated maps sample the (smooth) warp on a coarse lat/lon grid and interpolate, which is
  // several times faster than evaluating noise per pixel. Terra keeps the exact per-point warp.
  let field: Float32Array | null = null;
  const FW = 384, FH = 192;
  if (gen) {
    field = new Float32Array((FW + 1) * (FH + 1) * 3);
    const o = [0, 0, 0];
    for (let j = 0; j <= FH; j++) for (let i = 0; i <= FW; i++) {
      const v = latLonToVec(90 - (j / FH) * 180, (i / FW) * 360 - 180);
      warp(v[0], v[1], v[2], o);
      const k = (j * (FW + 1) + i) * 3;
      field[k] = o[0]; field[k + 1] = o[1]; field[k + 2] = o[2];
    }
  }
  const w = [0, 0, 0];
  // generated maps: each grid cell keeps the seeds of its 3x3x3 neighbourhood in one flat list
  let near: Int32Array[] | null = null;
  if (gen) {
    near = buckets.map((_, k) => {
      const a0 = Math.floor(k / (G * G)), b0 = Math.floor(k / G) % G, c0 = k % G;
      const list: number[] = [];
      for (let a = a0 - 1; a <= a0 + 1; a++) for (let b = b0 - 1; b <= b0 + 1; b++) for (let c = c0 - 1; c <= c0 + 1; c++) {
        if (a < 0 || b < 0 || c < 0 || a >= G || b >= G || c >= G) continue;
        list.push(...buckets[a * G * G + b * G + c]);
      }
      return Int32Array.from(list);
    });
  }
  const nearest = (wx: number, wy: number, wz: number) => {
    const l = Math.hypot(wx, wy, wz);
    const px = wx / l, py = wy / l, pz = wz / l;
    const cx = ci(px), cy = ci(py), cz = ci(pz);
    let best = -1, bd = Infinity;
    if (near) {
      const list = near[cx * G * G + cy * G + cz];
      for (let j = 0; j < list.length; j++) {
        const i = list[j];
        const dx = seeds[i * 3] - px, dy = seeds[i * 3 + 1] - py, dz = seeds[i * 3 + 2] - pz;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bd) { bd = d; best = i; }
      }
      if (best >= 0 && Math.sqrt(bd) < cell) return best;
      best = -1; bd = Infinity;
    }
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
  const sample = (lat: number, lon: number) => {
    const fx = ((lon + 180) / 360) * FW, fy = ((90 - lat) / 180) * FH;
    const i0 = Math.max(0, Math.min(FW - 1, Math.floor(fx))), j0 = Math.max(0, Math.min(FH - 1, Math.floor(fy)));
    const tx = fx - i0, ty = fy - j0;
    const k00 = (j0 * (FW + 1) + i0) * 3, k10 = k00 + 3, k01 = k00 + (FW + 1) * 3, k11 = k01 + 3;
    const f = field!;
    for (let c = 0; c < 3; c++) w[c] = (f[k00 + c] * (1 - tx) + f[k10 + c] * tx) * (1 - ty) + (f[k01 + c] * (1 - tx) + f[k11 + c] * tx) * ty;
  };
  const locate = (x: number, y: number, z: number): number => {
    if (field) {
      const [lat, lon] = vecToLatLon(x, y, z);
      sample(lat, lon);
    } else warp(x, y, z, w);
    return nearest(x + w[0], y + w[1], z + w[2]);
  };
  /** Same as locate, for a point whose lat/lon is already known (raster building). */
  locate.ll = (lat: number, lon: number, x: number, y: number, z: number): number => {
    if (field) sample(lat, lon); else warp(x, y, z, w);
    return nearest(x + w[0], y + w[1], z + w[2]);
  };
  return locate;
}

export function pixelLatLon(x: number, y: number, w = RASTER_W, h = RASTER_H): [number, number] {
  return [90 - ((y + 0.5) / h) * 180, ((x + 0.5) / w) * 360 - 180];
}

/** Region id for every pixel of an equirectangular raster (row 0 = north pole). */
export function buildRaster(map: Pick<GameMap, 'seeds' | 'seed' | 'gen'>, w = RASTER_W, h = RASTER_H): Uint16Array {
  const loc = makeLocator(map.seeds, map.seed, map.gen);
  const out = new Uint16Array(w * h);
  const { cosLon, sinLon } = lonTables(w, h);
  const rowLat = new Float64Array(h), rowCos = new Float64Array(h), rowSin = new Float64Array(h);
  for (let y = 0; y < h; y++) {
    const [lat] = pixelLatLon(0, y, w, h);
    const la = (lat * Math.PI) / 180;
    rowLat[y] = lat; rowCos[y] = Math.cos(la); rowSin[y] = Math.sin(la);
  }
  if (!map.gen) {
    for (let y = 0; y < h; y++) {
      const cl = rowCos[y], sl = rowSin[y];
      // same arithmetic as latLonToVec, with the per-column trig looked up
      for (let x = 0; x < w; x++) out[y * w + x] = loc(cl * cosLon[x], sl, -cl * sinLon[x]);
    }
    return out;
  }
  // Generated maps: regions are large blobs, so test the corners and centre of each block and
  // fill it whole when they agree, splitting it otherwise (about five times fewer lookups).
  const done = new Uint8Array(w * h);
  const at = (x: number, y: number) => {
    const k = y * w + x;
    if (!done[k]) {
      const cl = rowCos[y];
      out[k] = loc.ll(rowLat[y], ((x + 0.5) / w) * 360 - 180, cl * cosLon[x], rowSin[y], -cl * sinLon[x]);
      done[k] = 1;
    }
    return out[k];
  };
  const block = (x0: number, y0: number, s: number) => {
    if (s === 1) { at(x0, y0); return; }
    const x1 = x0 + s - 1, y1 = y0 + s - 1, m = s >> 1;
    const id = at(x0, y0);
    if (s <= 8 && at(x1, y0) === id && at(x0, y1) === id && at(x1, y1) === id && at(x0 + m, y0 + m) === id
      && at(x0 + m, y0) === id && at(x0, y0 + m) === id && at(x1, y0 + m) === id && at(x0 + m, y1) === id) {
      for (let y = y0; y <= y1; y++) { out.fill(id, y * w + x0, y * w + x1 + 1); done.fill(1, y * w + x0, y * w + x1 + 1); }
      return;
    }
    block(x0, y0, m); block(x0 + m, y0, m); block(x0, y0 + m, m); block(x0 + m, y0 + m, m);
  };
  const S = 16;
  for (let y = 0; y < h; y += S) for (let x = 0; x < w; x += S) block(x, y, S);
  return out;
}
function lonTables(w: number, h: number) {
  const cosLon = new Float64Array(w), sinLon = new Float64Array(w);
  for (let x = 0; x < w; x++) {
    const [, lon] = pixelLatLon(x, 0, w, h);
    const lo = (lon * Math.PI) / 180;
    cosLon[x] = Math.cos(lo); sinLon[x] = Math.sin(lo);
  }
  return { cosLon, sinLon };
}

export function generateMap(seed = 7031, gen?: MapOptions): { map: GameMap; raster: Uint16Array } {
  const rng = mulberry32(seed);
  const n = gen ? Math.max(60, Math.min(4000, Math.round(gen.regions))) : N_SEEDS;
  // Fibonacci sphere with jitter (scaled with the spacing on generated maps)
  const seeds: number[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  const jit = gen ? 0.045 * Math.sqrt(N_SEEDS / n) : 0.045;
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    let x = Math.cos(th) * r + (rng() - 0.5) * jit;
    let yy = y + (rng() - 0.5) * jit;
    let z = Math.sin(th) * r + (rng() - 0.5) * jit;
    const l = Math.hypot(x, yy, z);
    seeds.push(+(x / l).toFixed(6), +(yy / l).toFixed(6), +(z / l).toFixed(6));
  }
  const raster = buildRaster({ seeds, seed, gen });

  // adjacency + centroids from the raster (so borders on screen = borders in the rules)
  const touch = new Map<number, number>();
  const cx = new Float64Array(n), cy = new Float64Array(n), cz = new Float64Array(n), area = new Float64Array(n);
  const { cosLon, sinLon } = lonTables(RASTER_W, RASTER_H);
  for (let y = 0; y < RASTER_H; y++) {
    const [lat] = pixelLatLon(0, y);
    const wgt = Math.cos((lat * Math.PI) / 180);
    const la = (lat * Math.PI) / 180, cl = Math.cos(la), sl = Math.sin(la);
    for (let x = 0; x < RASTER_W; x++) {
      const id = raster[y * RASTER_W + x];
      cx[id] += cl * cosLon[x] * wgt; cy[id] += sl * wgt; cz[id] += -cl * sinLon[x] * wgt; area[id] += wgt;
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
  // generated land shapes: a random "pole" direction that pangaea gathers land around and an inland sea hollows out
  const shape = mulberry32(seed ^ 0x51a9e);
  const pole = latLonToVec((shape() - 0.5) * 100, shape() * 360 - 180);
  for (let i = 0; i < n; i++) {
    const x = cx[i], y = cy[i], z = cz[i];
    [lat[i], lon[i]] = vecToLatLon(x, y, z);
    const l = Math.hypot(x, y, z);
    const px = x / l, py = y / l, pz = z / l;
    if (!gen || gen.land === 'continents') {
      elev[i] = fbm(en, px * 1.35 + 3, py * 1.35, pz * 1.35, 5) + 0.18 * en(px * 0.6, py * 0.6 + 9, pz * 0.6);
    } else {
      const dot = px * pole[0] + py * pole[1] + pz * pole[2];
      if (gen.land === 'pangaea') elev[i] = 0.55 * fbm(en, px * 1.35 + 3, py * 1.35, pz * 1.35, 5) + 0.6 * dot;
      else if (gen.land === 'archipelago') elev[i] = fbm(en, px * 3.4 + 3, py * 3.4, pz * 3.4, 4);
      else elev[i] = 0.6 * fbm(en, px * 1.6 + 3, py * 1.6, pz * 1.6, 5) - 1.1 * Math.max(0, dot - 0.55) + 0.35 * Math.max(0, dot);
    }
    moist[i] = fbm(mn, px * 2 + 1, py * 2, pz * 2, 3);
  }
  const type: RegionType[] = new Array(n);
  const candidates: number[] = [];
  for (let i = 0; i < n; i++) {
    if (Math.abs(lat[i]) > ICE_LAT) type[i] = 'ice';
    else candidates.push(i);
  }
  const sorted = [...candidates].sort((a, b) => elev[b] - elev[a]);
  const landShare = gen ? (LAND_BY_SEA[gen.sea] ?? LAND_SHARE) * (gen.land === 'archipelago' ? 0.8 : gen.land === 'inland' ? 1.25 : 1) : LAND_SHARE;
  const landCut = elev[sorted[Math.floor(sorted.length * landShare)]];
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
  const bigComp = gen ? Math.max(4, Math.round((14 * n) / N_SEEDS)) : 14;
  order.forEach((ci, rank) => contName.set(ci, comps[ci].length >= bigComp && rank < contNames.length ? contNames[rank] : 'Outer Islands'));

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
  let bigLand = land.filter((i) => comps[comp[i]].length >= bigComp);
  if (!bigLand.length) bigLand = land; // all islands: every land region can be a homeland centre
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
  const map: GameMap = gen
    ? { seed, version: `gen-${seed}-${n}-${gen.land}-${gen.sea}-1`, seeds, regions, gen: { regions: n, land: gen.land, sea: gen.sea } }
    : { seed, version: `terra-${seed}-2`, seeds, regions };
  return { map, raster };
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
