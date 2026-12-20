// Paints the atlas-style base texture: pigment washes by terrain, hatching on high
// ground, tree stipple in forests, and contour lines echoing each coast.
import type { GameMap } from '../../shared/mapgen.ts';
import { makeNoise3, latLonToVec } from '../../shared/rng.ts';

const T: Record<string, [number, number, number]> = {
  plains: [208, 227, 183], forest: [125, 190, 140], jungle: [91, 151, 125], steppe: [219, 214, 176],
  desert: [226, 206, 152], hills: [190, 199, 151], mountains: [173, 169, 161], tundra: [206, 203, 184],
  marsh: [168, 174, 134], ice: [233, 236, 232],
};
const SEA_NEAR: [number, number, number] = [111, 196, 226];
const SEA_FAR: [number, number, number] = [32, 88, 170];
const INK: [number, number, number] = [43, 36, 32];

function hash(x: number, y: number) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function paintBase(map: GameMap, raster: Uint16Array, W: number, H: number): { rgba: Uint8Array; dist: Float32Array } {
  const out = new Uint8Array(W * H * 4);
  const kind = new Uint8Array(map.regions.length); // 0 sea, 1 land, 2 ice
  map.regions.forEach((r, i) => (kind[i] = r.type === 'land' ? 1 : r.type === 'ice' ? 2 : 0));
  // distance to land, in pixels (chamfer, wraps horizontally)
  const INF = 1e9;
  const dist = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) dist[i] = kind[raster[i]] === 0 ? INF : 0;
  const D1 = 1, D2 = 1.414;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; let d = dist[i]; if (d === 0) continue;
    const xl = (x - 1 + W) % W, xr = (x + 1) % W;
    d = Math.min(d, dist[y * W + xl] + D1);
    if (y > 0) d = Math.min(d, dist[(y - 1) * W + x] + D1, dist[(y - 1) * W + xl] + D2, dist[(y - 1) * W + xr] + D2);
    dist[i] = d;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x; let d = dist[i]; if (d === 0) continue;
    const xl = (x - 1 + W) % W, xr = (x + 1) % W;
    d = Math.min(d, dist[y * W + xr] + D1);
    if (y < H - 1) d = Math.min(d, dist[(y + 1) * W + x] + D1, dist[(y + 1) * W + xl] + D2, dist[(y + 1) * W + xr] + D2);
    dist[i] = d;
  }
  const noise = makeNoise3(map.seed + 555);
  for (let y = 0; y < H; y++) {
    const lat = 90 - ((y + 0.5) / H) * 180;
    const stretch = 1 / Math.max(0.15, Math.cos((lat * Math.PI) / 180)); // keep marks square-ish on the globe
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const id = raster[i];
      const r = map.regions[id];
      const lon = ((x + 0.5) / W) * 360 - 180;
      const v = latLonToVec(lat, lon);
      const n = noise(v[0] * 9, v[1] * 9, v[2] * 9) * 0.6 + noise(v[0] * 31, v[1] * 31, v[2] * 31) * 0.4;
      let c: [number, number, number];
      if (kind[id] === 0) {
        const d = dist[i];
        const t = Math.min(1, d / 26);
        c = [SEA_NEAR[0] + (SEA_FAR[0] - SEA_NEAR[0]) * t, SEA_NEAR[1] + (SEA_FAR[1] - SEA_NEAR[1]) * t, SEA_NEAR[2] + (SEA_FAR[2] - SEA_NEAR[2]) * t];
        // contour lines echoing the coast are drawn by the globe shader from `dist`, so they stay smooth up close
        const m = 1 + n * 0.06;
        c = [c[0] * m, c[1] * m, c[2] * m];
      } else {
        c = [...(T[r.terrain] || T.plains)] as [number, number, number];
        const m = 1 + n * 0.045;
        c = [c[0] * m, c[1] * m, c[2] * m];
        const xs = Math.floor(x / stretch);
        if (r.terrain === 'mountains') {
          if ((xs + y) % 5 === 0) c = mix(c, INK, 0.35);
          if (n > 0.18 && (xs - y + 1000) % 5 === 0) c = mix(c, INK, 0.25);
        } else if (r.terrain === 'hills') {
          if ((xs + y) % 8 === 0 && n > -0.1) c = mix(c, INK, 0.22);
        } else if (r.terrain === 'forest' || r.terrain === 'jungle') {
          const cx = Math.floor(xs / 4), cy = Math.floor(y / 4);
          if (hash(cx, cy) < 0.5 && (xs % 4) === 1 && y % 4 === 1) c = mix(c, [70, 86, 52], 0.6);
        } else if (r.terrain === 'desert') {
          if (hash(xs, y) < 0.05) c = mix(c, [150, 120, 80], 0.4);
        } else if (r.terrain === 'marsh') {
          if (y % 4 === 0 && hash(xs >> 2, y) < 0.6) c = mix(c, [90, 110, 90], 0.3);
        } else if (r.terrain === 'steppe') {
          if (hash(xs, y) < 0.03) c = mix(c, [120, 110, 70], 0.35);
        }
        // the coastline itself is inked by the shader at the exact border
        if (kind[id] === 2) c = [233 + n * 10, 236 + n * 10, 232 + n * 8];
      }
      out[i * 4] = clamp(c[0]); out[i * 4 + 1] = clamp(c[1]); out[i * 4 + 2] = clamp(c[2]); out[i * 4 + 3] = 255;
    }
  }
  return { rgba: out, dist };
}
const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
