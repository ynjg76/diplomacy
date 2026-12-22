// Draws flags. Patterns are flat shapes on a 60 x 40 field, emblems are drawn on a 24 x 24 grid
// and placed on top. The names and rules are in src/shared/flags.ts.
import type { Count, Flag as FlagSpec, Place, Size, Slot } from '../shared/flags.ts';
import { emblemHidden } from '../shared/flags.ts';

const INK = '#16202b';
const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const round = (n: number) => Math.round(n * 100) / 100;
/** The point at `deg` clockwise from the top, `r` away from the centre. */
const at = (cx: number, cy: number, r: number, deg: number) => `${round(cx + r * Math.sin((deg * Math.PI) / 180))} ${round(cy - r * Math.cos((deg * Math.PI) / 180))}`;
const star = (points: number, outer: number, inner: number, cx = 12, cy = 12) =>
  'M' + Array.from({ length: points * 2 }, (_, i) => at(cx, cy, i % 2 ? inner : outer, (i * 180) / points)).join('L') + 'z';
const around = (n: number, f: (deg: number) => string) => Array.from({ length: n }, (_, i) => f((i * 360) / n)).join('');

type Shape = [Slot, string];
const wave = (y: number) => `M0 ${y}q5-5 10 0t10 0 10 0 10 0 10 0 10 0V40H0z`;
const PATTERN_ART: Record<string, Shape[]> = {
  plain: [],
  'per-pale': [['second', box(30, 0, 30, 40)]],
  'per-fess': [['second', box(0, 20, 60, 20)]],
  'per-bend': [['second', 'M0 0L60 40H0z']],
  quarterly: [['second', box(30, 0, 30, 20) + box(0, 20, 30, 20)]],
  'three-pale': [['second', box(20, 0, 20, 40)], ['third', box(40, 0, 20, 40)]],
  'three-fess': [['second', box(0, 13.33, 60, 13.34)], ['third', box(0, 26.67, 60, 13.33)]],
  pale: [['second', box(20, 0, 20, 40)]],
  fess: [['second', box(0, 11, 60, 18)]],
  'edged-fess': [['third', box(0, 8, 60, 24)], ['second', box(0, 11.5, 60, 17)]],
  bend: [['second', 'M0 40V27L40.5 0H60v13L19.5 40z']],
  stripes: [['second', [1, 3, 5].map((i) => box(0, (i * 40) / 7, 60, 40 / 7)).join('')]],
  nordic: [['second', box(17, 0, 9, 40) + box(0, 15.5, 60, 9)]],
  'edged-nordic': [['second', box(15, 0, 12, 40) + box(0, 14, 60, 12)], ['third', box(18, 0, 6, 40) + box(0, 17, 60, 6)]],
  cross: [['second', box(24.5, 0, 11, 40) + box(0, 14.5, 60, 11)]],
  saltire: [['second', 'M0 0h9L60 34v6h-9L0 6z M60 0v6L9 40H0v-6L51 0z']],
  pall: [['third', 'M0 0L27 20 0 40z'], ['second', 'M0 0h10L32 14.5h28v11H32L10 40H0v-7L18 20 0 7z']],
  chevron: [['second', 'M0 40V29L30 7l30 22v11L30 18z']],
  hoist: [['second', 'M0 0L30 20 0 40z']],
  'hoist-halves': [['second', box(0, 20, 60, 20)], ['third', 'M0 0L30 20 0 40z']],
  canton: [['second', box(0, 0, 26, 20)]],
  'canton-stripes': [['second', [1, 3, 5].map((i) => box(0, (i * 40) / 7, 60, 40 / 7)).join('')], ['third', box(0, 0, 27, (4 * 40) / 7)]],
  border: [['second', 'M0 0H60V40H0zM6 6V34H54V6z']],
  lozenge: [['second', 'M30 2L57 20 30 38 3 20z']],
  disc: [['second', dot(30, 20, 13)]],
  rays: [['second', around(8, (d) => `M30 20L${at(30, 20, 60, d)}L${at(30, 20, 60, d + 22.5)}z`)]],
  sawtooth: [['second', 'M0 0h14l7 4-7 4 7 4-7 4 7 4-7 4 7 4-7 4 7 4-7 4H0z']],
  waves: [['second', wave(25)], ['third', wave(30)], ['second', wave(35)]],
  checks: [['second', Array.from({ length: 24 }, (_, i) => i).filter((i) => (i % 6 + Math.floor(i / 6)) % 2).map((i) => box((i % 6) * 10, Math.floor(i / 6) * 10, 10, 10)).join('')]],
};

/** A filled path, or a line of the given width. Holes use the even-odd rule. */
type Layer = [d: string, line?: number];
const EMBLEM_ART: Record<string, Layer[]> = {
  star: [[star(5, 11.5, 4.5, 12, 12.8)]],
  compass: [[star(4, 12, 2.6) + 'M' + [45, 135, 225, 315].map((d) => `${at(12, 12, 2.2, d - 45)}L${at(12, 12, 7, d)}L${at(12, 12, 2.2, d + 45)}`).join('L') + 'z']],
  sun: [[dot(12, 12, 5.4) + around(12, (d) => `M${at(12, 12, 6.8, d - 11)}L${at(12, 12, 11.8, d)}L${at(12, 12, 6.8, d + 11)}z`)]],
  moon: [['M16.5 2.2A10.4 10.4 0 1 0 16.5 21.8 11.6 11.6 0 0 1 16.5 2.2z']],
  crescent: [['M13.5 2.4A9.9 9.9 0 1 0 13.5 21.6 8.2 8.2 0 1 1 13.5 2.4z'], [star(5, 5, 2, 17.6, 12.2)]],
  crown: [['M2.5 6.5L7.2 11 12 3.5 16.8 11l4.7-4.5L19.6 17H4.4zM4.4 18.4h15.2V21H4.4z'], [dot(2.5, 5.4, 1.5) + dot(12, 2.6, 1.5) + dot(21.5, 5.4, 1.5)]],
  tower: [['M5 2h3.4v2.6h2V2h3.2v2.6h2V2H19v7l-2 2v8h2v3H5v-3h2v-8L5 9zM10 22v-5a2 2 0 0 1 4 0v5zM11 10.5v3h2v-3z']],
  shield: [['M3 2.5h18V11c0 5.6-3.8 9.4-9 11.5C6.8 20.4 3 16.6 3 11zM5.4 5v6c0 4.1 2.6 7 6.6 8.900V5z']],
  swords: [['M3.5 3.500L18 18M20.5 3.500L6 18', 2.4], ['M13.5 19.500l6-6M10.5 19.500l-6-6M18 18l3.2 3.200M6 18l-3.2 3.2', 2.2]],
  key: [['M12 1.500a5 5 0 0 1 1.5 9.800V22.500h-6v-3h3v-2h-2v-3h2v-3.200A5 5 0 0 1 12 1.500zM12 4.300a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.400z']],
  torch: [['M12 1c.8 3 4.8 4.2 4.8 8.200A4.8 4.8 0 0 1 12 13.5 4.8 4.8 0 0 1 7.2 9.200C7.2 6.8 9.2 6 9.6 3.600c1 .5 1.6 1.3 1.7 2.200C12.2 4.6 12.5 3 12 1zM6.8 14.500h10.400l-1 2.500h-2L13 23.500h-2L9.8 17h-2z']],
  bolt: [['M14.5 1L4.5 13.500h6L8.5 23l11-13.500h-6.500z']],
  ship: [['M2 16.500h20L18.5 22h-13z'], ['M11.2 1.500h1.600V16h-1.600z'], ['M13.5 3c5 2.6 6.5 7 6.2 12h-6.200zM10.5 5C6.5 7.5 4.6 11 4.3 15h6.200z']],
  anchor: [['M12 7v14M7.5 9.800h9', 2.4], [dot(12, 4.3, 3.1) + dot(12, 4.3, 1.2)], ['M2 13.500l5 1.2-1.7 1.300c1.6 2.4 3.9 3.7 6.7 4 2.8-.3 5.1-1.6 6.7-4L17 14.700l5-1.2-.6 5-1-1c-2 3-4.9 4.9-8.4 5.5-3.5-.6-6.4-2.5-8.4-5.500l-1 1z']],
  trident: [['M12 5v18', 2.2], ['M12 0l2.6 4.500H9.400zM3 2.500l3.4 3.700H5.300V9c0 2 1.5 3.3 6.7 3.300S18.7 11 18.7 9V6.200h-1.100L21 2.500V9c0 4.3-3.3 6-9 6S3 13.3 3 9zM8.5 17.500h7v2h-7z']],
  fish: [['M1.5 12C5 6.5 12 5 17 10.500L22.5 6.500C21.3 10 21.3 14 22.5 17.500L17 13.500C12 19 5 17.5 1.5 12zM6.5 9.700a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.600z']],
  eagle: [['M12.5 1.500c1.6 0 2.6 1 2.7 2.300l1.6.9-1.8.6c0 1 .2 1.8.6 2.4 2.7-.4 5.4-2 7.9-4.7 0 6.5-2.5 10.8-7.5 12.300l1.2 1.7-2.2-.2 2.5 5.2-3-1-2.5 2.500L9.5 21l-3 1L9 16.800l-2.2.2L8 15.300C3 13.8.5 9.5.5 3c2.5 2.7 5.2 4.3 7.9 4.7.9-1.4.9-3 1.3-4.4.4-1.1 1.4-1.8 2.8-1.800z']],
  horse: [['M9.5 1.500l3 2.200c4.5.6 6.5 4.2 8.8 9 .5 1.2-.3 2.8-1.6 3.200l-1.5.2-4-2.300c-1.5-.2-2.2.6-1.7 2 .7 2 3 3.2 3.5 6.700H4C3 14 4.3 7.5 9.3 5zM13.6 7a1 1 0 1 0 0 2 1 1 0 0 0 0-2z']],
  mountain: [['M0.5 21L9 5l4 7 2.5-3.500L23.5 21zM9 8.800L6.6 13.200l1.5 1 1.2-1.4 1.4 1.6.9-1z']],
  tree: [['M12 .5l5 6.500h-2.300l4 5h-2.600l4.9 6H13.300v5.500h-2.600V18H3l4.9-6H5.300l4-5H7z']],
  leaf: [['M12 1l2.3 4.3 2.7-1.5-.9 5.7 3-3 .7 2.1 3.7-.5-1.5 3.4 1.7 1.2-5.7 4.7.6 2.1-5.6-.8V23.500h-2v-4.800l-5.6.8.6-2.100L.3 12.7 2 11.5.5 8.100l3.7.5.7-2.1 3 3L7 3.800l2.7 1.500z']],
  wheat: [['M12 23.500V9', 1.8], ['M12 .5c2 2 2 5 0 7-2-2-2-5 0-7z' + [7, 12, 17].map((y) => `M12.3 ${y + 3.5}c.2-3 2.5-5 5.7-5 0 3.2-2.3 5.2-5.7 5zM11.7 ${y + 3.5}c-.2-3-2.5-5-5.7-5 0 3.2 2.3 5.2 5.7 5z`).join('')]],
  flower: [[around(5, (d) => { const [x, y] = at(12, 12, 6.7, d).split(' ').map(Number); return dot(x, y, 4.3); })]],
  wheel: [[dot(12, 12, 11.3) + dot(12, 12, 8.6)], [around(4, (d) => `M${at(12, 12, 9.5, d / 2)}L${at(12, 12, 9.5, d / 2 + 180)}`), 1.7], [dot(12, 12, 2.8)]],
  gear: [['M' + Array.from({ length: 8 }, (_, i) => [[-15, 8.3], [-10, 11.6], [10, 11.6], [15, 8.3]].map(([o, r]) => at(12, 12, r, i * 45 + o)).join('L')).join('L') + 'z' + dot(12, 12, 4)]],
};
export const hasArt = (pattern: string, emblem: string) => !!PATTERN_ART[pattern] && (emblem === 'none' || !!EMBLEM_ART[emblem]);

function Drawing({ id, color, edge }: { id: string; color: string; edge: boolean }) {
  const art = EMBLEM_ART[id];
  if (!art) return null;
  return <>
    {edge && art.map(([d, line], i) => <path key={'e' + i} d={d} fill={line ? 'none' : INK} fillRule="evenodd" stroke={INK} strokeWidth={(line ?? 0) + 1.6} strokeLinejoin="round" />)}
    {art.map(([d, line], i) => <path key={i} d={d} fill={line ? 'none' : color} fillRule="evenodd" stroke={line ? color : 'none'} strokeWidth={line} />)}
  </>;
}
/** One emblem by itself, for pickers. */
export function Emblem({ id, size = 24, color = 'currentColor' }: { id: string; size?: number; color?: string }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden><Drawing id={id} color={color} edge={false} /></svg>;
}

const SPOT: Record<Place, [x: number, y: number, scale: number]> = { centre: [30, 20, 1], left: [11, 20, 0.72], corner: [13, 10.5, 0.62] };
/** Patterns whose shapes need an emblem moved or shrunk to sit inside them. */
const POCKET: Record<string, Partial<Record<Place, [number, number, number]>>> = {
  nordic: { corner: [8.5, 7.8, 0.5] }, 'edged-nordic': { corner: [7.5, 7, 0.45] }, cross: { corner: [12.2, 7.3, 0.5] },
  canton: { corner: [13, 10, 0.66] }, 'canton-stripes': { corner: [13.5, 11.4, 0.72] }, pall: { left: [6.4, 20, 0.42] }, 'three-pale': { left: [10, 20, 0.72], centre: [30, 20, 0.8] },
  pale: { centre: [30, 20, 0.8] }, fess: { centre: [30, 20, 0.72] }, 'edged-fess': { centre: [30, 20, 0.68] }, 'three-fess': { centre: [30, 20, 0.54] },
  disc: { centre: [30, 20, 0.85] },
};
const SCALE: Record<Size, number> = { small: 0.65, medium: 0.92, large: 1.25 };
/** Where each copy goes, as offsets in emblem widths, and how big it is. */
const LAYOUT: Record<Count, { size: number; at: [number, number][] }> = {
  one: { size: 1, at: [[0, 0]] },
  pair: { size: 0.62, at: [[-0.38, 0], [0.38, 0]] },
  row: { size: 0.46, at: [[-0.55, 0], [0, 0], [0.55, 0]] },
  triangle: { size: 0.5, at: [[0, -0.3], [-0.34, 0.27], [0.34, 0.27]] },
  ring: { size: 0.27, at: Array.from({ length: 8 }, (_, i) => [0.46 * Math.sin(i * Math.PI / 4), -0.46 * Math.cos(i * Math.PI / 4)] as [number, number]) },
};

export function Flag({ flag: f, width = 36, className, onPart }: { flag: FlagSpec; width?: number | string; className?: string; onPart?: (slot: Slot) => void }) {
  const place = f.place ?? 'centre';
  const [px, py, base] = POCKET[f.division]?.[place] ?? SPOT[place];
  const layout = LAYOUT[f.count ?? 'one'];
  const whole = base * SCALE[f.size ?? 'medium'];
  const scale = whole * layout.size;
  // groups near the edge move in until they fit
  const reach = (axis: 0 | 1) => 24 * whole * Math.max(...layout.at.map((o) => Math.abs(o[axis]))) + 12 * scale + 1.2;
  const x = Math.max(px, reach(0)), y = Math.max(py, reach(1));
  const edge = emblemHidden(f);
  const part = (slot: Slot) => (onPart ? { onClick: () => onPart(slot), style: { cursor: 'pointer' } } : {});
  return (
    <svg className={className} width={width} height={typeof width === 'number' ? (width * 2) / 3 : undefined} viewBox="0 0 60 40" style={{ display: 'block', flex: 'none' }} aria-hidden>
      <rect width="60" height="40" fill={f.field} {...part('field')} />
      {PATTERN_ART[f.division]?.map(([slot, d], i) => <path key={i} d={d} fill={f[slot] ?? '#ffffff'} fillRule={f.division === 'border' ? 'evenodd' : 'nonzero'} {...part(slot)} />)}
      {f.charge !== 'none' && <g {...part('chargeColor')}>
        {layout.at.map(([dx, dy], i) => <g key={i} transform={`translate(${round(x + dx * 24 * whole - 12 * scale)} ${round(y + dy * 24 * whole - 12 * scale)}) scale(${round(scale)})`}>
          <Drawing id={f.charge} color={f.chargeColor} edge={edge} />
        </g>)}
      </g>}
      <rect width="60" height="40" fill="none" stroke={INK} strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none" />
    </svg>
  );
}
