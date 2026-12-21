// Cuts one real corner of Terra out of the map as vector shapes, for the lessons on the landing page.
// Run: npx tsx scripts/build-lesson-map.ts   (writes src/client/lessonmap.json)
import fs from 'node:fs';
import { makeLocator } from '../src/shared/mapgen.ts';
import { latLonToVec } from '../src/shared/rng.ts';

const map = JSON.parse(fs.readFileSync(new URL('../src/client/public/map.json', import.meta.url), 'utf8'));
const W = 640, H = 420;
/** The regions the lessons use: a free city, the attacker's home, the sea beside it, a coast across that sea, an ally and a rival. */
const CAST = (process.argv[2] ?? '1834,1813,1868,1889,1855,1910').split(',').map(Number);
const FIT = Number(process.argv[3] ?? 0.66);

const rad = Math.PI / 180;
const cast = CAST.map((i) => map.regions[i]);
const lon0 = cast[0].lon, cos = Math.cos(cast[0].lat * rad);
const flat = (r: any): [number, number] => [(((r.lon - lon0 + 540) % 360) - 180) * cos, -r.lat];
const pts = cast.map(flat);
const min = [0, 1].map((k) => Math.min(...pts.map((p) => p[k]))), max = [0, 1].map((k) => Math.max(...pts.map((p) => p[k])));
const scale = Math.min((W * FIT) / (max[0] - min[0]), (H * FIT) / (max[1] - min[1]));
const mid = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
const locate = makeLocator(map.seeds, map.seed);

// label every cell of the window, with one empty cell all round so each region closes
const PAD = 14, GW = W + PAD * 2, GH = H + PAD * 2;
const id = new Int32Array((GW + 2) * (GH + 2)).fill(-1);
const at = (x: number, y: number) => id[(y + 1) * (GW + 2) + x + 1];
for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
  const lon = lon0 + ((x + 0.5 - PAD - W / 2) / scale + mid[0]) / cos, lat = -((y + 0.5 - PAD - H / 2) / scale + mid[1]);
  const v = latLonToVec(lat, lon);
  id[(y + 1) * (GW + 2) + x + 1] = locate(v[0], v[1], v[2]);
}

// Borders as a graph: cell corners are nodes, and an edge runs wherever two cells differ. Chains between
// junctions are smoothed once and shared by the regions on both sides, so neighbours meet exactly.
const key = (x: number, y: number) => y * (GW + 1) + x;
const links = new Map<number, number[]>();
const link = (a: number, b: number) => { (links.get(a) ?? links.set(a, []).get(a)!).push(b); (links.get(b) ?? links.set(b, []).get(b)!).push(a); };
for (let y = 0; y <= GH; y++) for (let x = 0; x <= GW; x++) {
  if (x < GW && at(x, y - 1) !== at(x, y)) link(key(x, y), key(x + 1, y));
  if (y < GH && at(x - 1, y) !== at(x, y)) link(key(x, y), key(x, y + 1));
}
const xy = (k: number): [number, number] => [k % (GW + 1), Math.floor(k / (GW + 1))];
const sides = (a: number, b: number): [number, number] => {
  const [ax, ay] = xy(a), [bx, by] = xy(b);
  return ay === by ? [at(Math.min(ax, bx), ay - 1), at(Math.min(ax, bx), ay)] : [at(ax - 1, Math.min(ay, by)), at(ax, Math.min(ay, by))];
};
type P = [number, number];
const smooth = (p: P[]): P[] => {
  let q = p;
  for (let n = 0; n < 5; n++) q = q.map((c, i) => (i === 0 || i === q.length - 1 ? c : [(q[i - 1][0] + 2 * c[0] + q[i + 1][0]) / 4, (q[i - 1][1] + 2 * c[1] + q[i + 1][1]) / 4]));
  return q;
};
const thin = (p: P[], tol = 0.35): P[] => {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p[p.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let far = 0, k = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / l; if (d > far) { far = d; k = i; } }
  return far <= tol ? [a, b] : [...thin(p.slice(0, k + 1), tol).slice(0, -1), ...thin(p.slice(k), tol)];
};
interface Arc { a: number; b: number; line: P[]; regions: [number, number] }
const arcs: Arc[] = [];
const used = new Set<string>();
const step = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
for (const [start, next] of links) {
  if (next.length === 2) continue;
  for (const n of next) {
    if (used.has(step(start, n))) continue;
    const chain = [start]; let prev = start, cur = n;
    used.add(step(prev, cur));
    while (links.get(cur)!.length === 2) { chain.push(cur); const [p, q] = links.get(cur)!; const to = p === prev ? q : p; used.add(step(cur, to)); prev = cur; cur = to; }
    chain.push(cur);
    arcs.push({ a: start, b: cur, line: thin(smooth(chain.map(xy))), regions: sides(start, n) });
  }
}
const num = (v: number) => +(v - PAD).toFixed(1);
const text = (l: P[]) => l.map((p) => `${num(p[0])} ${num(p[1])}`).join('L');
const ids = [...new Set(arcs.flatMap((a) => a.regions))].filter((i) => i >= 0);
const regions = ids.map((i) => {
  const mine = arcs.filter((a) => a.regions.includes(i)), left = new Set(mine);
  let d = '';
  while (left.size) {
    const first = [...left][0]; left.delete(first);
    let line = [...first.line], end = first.b;
    while (end !== first.a) {
      const n = [...left].find((a) => a.a === end || a.b === end); if (!n) break;
      left.delete(n);
      const fwd = n.a === end; line.push(...(fwd ? n.line : [...n.line].reverse()).slice(1)); end = fwd ? n.b : n.a;
    }
    d += `M${text(line)}z`;
  }
  const r = map.regions[i], f = flat(r);
  return { id: i, name: r.name, terrain: r.terrain, sea: r.type === 'sea', x: Math.round((f[0] - mid[0]) * scale + W / 2), y: Math.round((f[1] - mid[1]) * scale + H / 2), d };
});
const sea = (i: number) => i >= 0 && map.regions[i].type === 'sea';
const inside = arcs.filter((a) => a.regions.every((r) => r >= 0));
const lines = (pick: (a: Arc) => boolean) => inside.filter(pick).map((a) => `M${text(a.line)}`).join('');
const out = {
  w: W, h: H, cast: CAST, regions,
  coast: lines((a) => sea(a.regions[0]) !== sea(a.regions[1])),
  borders: lines((a) => !sea(a.regions[0]) && !sea(a.regions[1])),
  seaBorders: lines((a) => sea(a.regions[0]) && sea(a.regions[1])),
};
const file = process.argv[4] ?? new URL('../src/client/lessonmap.json', import.meta.url);
fs.writeFileSync(file, JSON.stringify(out));
console.log(regions.length, 'regions', JSON.stringify(out).length, 'bytes');
