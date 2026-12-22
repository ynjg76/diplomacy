// What a flag can be made of, and the rules that keep one readable. The drawings live in
// src/client/flagart.tsx; the server only needs the names.
import { pick, shuffle, type Rng } from './rng.ts';

/** `third`, `place`, `size` and `count` are missing on flags made before they existed. */
export interface Flag {
  field: string; division: string; second: string; charge: string; chargeColor: string;
  third?: string; place?: Place; size?: Size; count?: Count;
}
export type Slot = 'field' | 'second' | 'third' | 'chargeColor';
export type Place = 'centre' | 'left' | 'corner';
export type Size = 'small' | 'medium' | 'large';
export type Count = 'one' | 'pair' | 'row' | 'triangle' | 'ring';

export const PLACES: Record<Place, string> = { centre: 'Centre', left: 'Left', corner: 'Corner' };
export const SIZES: Record<Size, string> = { small: 'Small', medium: 'Medium', large: 'Large' };
export const COUNTS: Record<Count, string> = { one: 'One', pair: 'Pair', row: 'Row', triangle: 'Triangle', ring: 'Ring' };

/** `under` lists the colours behind an emblem in each place (f, s, t). `home` is where one sits best. */
interface Pattern { name: string; third?: boolean; home?: Place; under: Record<Place, string> }
const on = (centre: string, left = centre, corner = left): Record<Place, string> => ({ centre, left, corner });
export const PATTERNS: Record<string, Pattern> = {
  plain: { name: 'Plain', under: on('f') },
  'per-pale': { name: 'Split upright', under: on('fs', 'f') },
  'per-fess': { name: 'Split level', under: on('fs', 'fs', 'f') },
  'per-bend': { name: 'Split diagonal', under: on('fs') },
  quarterly: { name: 'Quarters', under: on('fs', 'fs', 'f') },
  'three-pale': { name: 'Three upright', third: true, under: on('s', 'f') },
  'three-fess': { name: 'Three level', third: true, under: on('s', 's', 'f') },
  pale: { name: 'Upright band', under: on('s', 'f') },
  fess: { name: 'Level band', under: on('s', 's', 'f') },
  'edged-fess': { name: 'Edged band', third: true, under: on('s', 's', 'f') },
  bend: { name: 'Diagonal band', under: on('s', 'f') },
  stripes: { name: 'Stripes', under: on('fs') },
  nordic: { name: 'Nordic cross', home: 'corner', under: on('fs', 'fs', 'f') },
  'edged-nordic': { name: 'Edged Nordic cross', third: true, home: 'corner', under: on('fst', 'fst', 'f') },
  cross: { name: 'Cross', under: on('fs', 'fs', 'f') },
  saltire: { name: 'Diagonal cross', under: on('fs', 'f', 'fs') },
  pall: { name: 'Sideways Y', third: true, home: 'left', under: on('fs', 't', 'fs') },
  chevron: { name: 'Chevron', under: on('fs', 'fs', 'f') },
  hoist: { name: 'Triangle', home: 'left', under: on('fs', 's', 'fs') },
  'hoist-halves': { name: 'Triangle and halves', third: true, home: 'left', under: on('fs', 't', 'ft') },
  canton: { name: 'Corner', home: 'corner', under: on('fs', 'fs', 's') },
  'canton-stripes': { name: 'Corner and stripes', third: true, home: 'corner', under: on('fst', 'fst', 't') },
  border: { name: 'Border', under: on('f') },
  lozenge: { name: 'Diamond', under: on('s', 'fs', 'f') },
  disc: { name: 'Disc', under: on('s', 'f') },
  rays: { name: 'Rays', under: on('fs') },
  sawtooth: { name: 'Sawtooth', under: on('f', 's') },
  waves: { name: 'Waves', third: true, home: 'corner', under: on('fs', 'fs', 'f') },
  checks: { name: 'Checks', under: on('fs') },
};
export const EMBLEMS: Record<string, string> = {
  none: 'None', star: 'Star', compass: 'Compass star', sun: 'Sun', moon: 'Moon', crescent: 'Crescent and star',
  crown: 'Crown', tower: 'Tower', shield: 'Shield', swords: 'Swords', key: 'Key', torch: 'Torch', bolt: 'Lightning',
  ship: 'Ship', anchor: 'Anchor', trident: 'Trident', fish: 'Fish', eagle: 'Eagle', horse: 'Horse',
  mountain: 'Mountain', tree: 'Pine', leaf: 'Leaf', wheat: 'Wheat', flower: 'Flower', wheel: 'Wheel', gear: 'Gear',
};
export const FLAG_COLORS: Record<string, string> = {
  '#ffffff': 'White', '#efe6d2': 'Cream', '#f2c230': 'Yellow', '#d9b44a': 'Gold', '#dd7a2b': 'Orange', '#c8372d': 'Red',
  '#7a2e2a': 'Maroon', '#d9899b': 'Pink', '#6c5a86': 'Purple', '#1f3566': 'Navy', '#2f5fae': 'Blue', '#7db7dc': 'Sky',
  '#2b7a78': 'Teal', '#2f7d46': 'Green', '#1f4a33': 'Forest', '#7a5a3a': 'Brown', '#8b98a3': 'Grey', '#1c1c1c': 'Black',
};
const homeOf = (pattern: string) => PATTERNS[pattern]?.home ?? 'centre';

/** Which colours this flag shows, in the order the maker lists them. */
export function slotsOf(f: Flag): Slot[] {
  return ['field', ...(f.division !== 'plain' ? ['second' as const] : []), ...(PATTERNS[f.division]?.third ? ['third' as const] : []),
    ...(f.charge !== 'none' ? ['chargeColor' as const] : [])];
}
/** Changes the pattern. An emblem in the old pattern's usual place moves to the new one's. */
export function withPattern(f: Flag, division: string): Flag {
  const moved = (f.place ?? 'centre') === homeOf(f.division);
  return { ...f, division, third: f.third ?? '#ffffff', place: moved ? homeOf(division) : f.place };
}

/** How different two colours look, from 0 (same) to about 1 (black and white): distance in OKLab. */
export function colorDistance(a: string, b: string) {
  const lab = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0815 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
    return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
  };
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
const CLOSE = 0.2;
const behind = (f: Flag) => [...(PATTERNS[f.division]?.under[f.place ?? 'centre'] ?? 'fs')]
  .map((k) => (k === 'f' ? f.field : k === 's' ? f.second : f.third ?? '#ffffff'));
/** True when the emblem would get lost against a colour behind it. */
export const emblemHidden = (f: Flag) => f.charge !== 'none' && behind(f).some((c) => colorDistance(c, f.chargeColor) < CLOSE);

const oneOf = <T extends string>(v: unknown, all: Record<T, unknown>, fallback: T): T => (typeof v === 'string' && Object.hasOwn(all, v) ? v as T : fallback);
/** Cleans a flag sent by a browser. */
export function sanitizeFlag(f: Partial<Flag> | null | undefined, color: string): Flag {
  const hex = (c: unknown, fallback: string) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback);
  const division = oneOf(f?.division, PATTERNS, 'plain');
  return {
    field: hex(f?.field, color), division, second: hex(f?.second, '#efe6d2'), third: hex(f?.third, '#ffffff'),
    charge: oneOf(f?.charge, EMBLEMS, 'none'), chargeColor: hex(f?.chargeColor, '#efe6d2'),
    place: oneOf(f?.place, PLACES, 'centre'), size: oneOf(f?.size, SIZES, 'medium'), count: oneOf(f?.count, COUNTS, 'one'),
  };
}

/** Patterns and emblems that suit each culture's homeland. Keep rays off Pacific: in red and white they
 *  make the Japanese imperial war flag. */
const STYLES: Record<string, { patterns: string[]; emblems: string[] }> = {
  halvardi: { patterns: ['nordic', 'edged-nordic', 'per-fess', 'waves', 'fess', 'border'], emblems: ['ship', 'anchor', 'compass', 'tree'] },
  ishmerai: { patterns: ['three-fess', 'per-fess', 'hoist-halves', 'edged-fess', 'bend', 'rays'], emblems: ['sun', 'leaf', 'star', 'wheat'] },
  voskan: { patterns: ['disc', 'three-fess', 'waves', 'plain', 'canton', 'sawtooth'], emblems: ['trident', 'sun', 'fish', 'flower', 'crescent'] },
  tarnish: { patterns: ['cross', 'per-bend', 'quarterly', 'chevron', 'lozenge', 'per-pale'], emblems: ['mountain', 'eagle', 'tower', 'tree'] },
  orrin: { patterns: ['three-pale', 'stripes', 'saltire', 'pale', 'checks', 'per-pale'], emblems: ['ship', 'key', 'crown', 'anchor'] },
  keshi: { patterns: ['plain', 'pale', 'border', 'sawtooth', 'hoist', 'disc'], emblems: ['horse', 'eagle', 'sun', 'wheel', 'moon'] },
  velmoran: { patterns: ['canton-stripes', 'hoist', 'canton', 'three-pale', 'pall', 'bend'], emblems: ['leaf', 'star', 'tree', 'bolt', 'fish'] },
};
function compose(r: Rng, color: string, division: string, charge: string): Flag {
  const colors = Object.keys(FLAG_COLORS).filter((c) => !['Pink', 'Brown', 'Grey'].includes(FLAG_COLORS[c]));
  // each colour must stand apart from those before it; the light or dark ones always give a way out
  const apart = (from: string[], min: number) => {
    const fits = colors.filter((c) => from.every((o) => colorDistance(c, o) >= min));
    return fits.length ? pick(r, fits) : [...colors].sort((a, b) => Math.min(...from.map((o) => colorDistance(b, o))) - Math.min(...from.map((o) => colorDistance(a, o))))[0];
  };
  const light = ['#ffffff', '#efe6d2', '#f2c230'].filter((c) => colorDistance(c, color) > 0.25);
  const second = r() < 0.6 && light.length ? pick(r, light) : apart([color], 0.25);
  const third = apart([color, second], 0.22);
  const f: Flag = { field: color, division, second, third, charge, chargeColor: second, place: homeOf(division), size: 'medium', count: 'one' };
  f.chargeColor = f.charge !== 'none' && colorDistance(second, color) > 0.25 && !emblemHidden(f) ? second : apart(behind(f), 0.28);
  if (/^(star|compass|flower)$/.test(charge) && r() < 0.35) f.count = pick(r, ['row', 'triangle', 'ring'] as const);
  return f;
}
/** Ready-made flags around the nation's colour, each with a different pattern. */
export function suggestFlags(r: Rng, culture: string, color: string, n = 6): Flag[] {
  const style = STYLES[culture] ?? STYLES.halvardi;
  const emblems = shuffle(r, [...style.emblems]);
  return shuffle(r, [...style.patterns]).slice(0, n).map((p, i) =>
    compose(r, color, p, p === 'plain' || p === 'border' || i % 3 !== 2 ? emblems[i % emblems.length] : 'none'));
}
/** Any pattern with any emblem, still readable. */
export function randomFlag(r: Rng, color: string): Flag {
  const division = pick(r, Object.keys(PATTERNS));
  return compose(r, color, division, division !== 'plain' && r() < 0.3 ? 'none' : pick(r, Object.keys(EMBLEMS).filter((e) => e !== 'none')));
}
