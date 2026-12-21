import { BookOpen, ChevronLeft, ChevronRight, CircleHelp, Clock3, Compass as Dial, FlagTriangleRight, Globe2, History, House, Map, MessagesSquare, Minus, Plus, ScrollText, Settings, X, Stamp, type LucideIcon } from 'lucide-react';
import { Piece, type PieceName } from './Piece';
import type { Flag as FlagSpec } from '../../shared/game.ts';

const tools: Record<string,LucideIcon> = {
  book: BookOpen, 'chev-left': ChevronLeft, 'chev-right': ChevronRight, info: CircleHelp, clock:Clock3,
  flag:FlagTriangleRight, globe:Globe2, history:History, home:House, map:Map, chat:MessagesSquare,
  minus:Minus, plus:Plus, scroll:ScrollText, gear:Settings, x:X, seal:Stamp,
};
const tokens: Record<string,PieceName> = { legion:'legion', fleet:'fleet', holding:'holding', move:'move', hold:'hold', convoy:'fleet', support:'support',
  foot:'foot', ship:'ship', horse:'horse', gun:'gun', siege:'siege', bow:'bow', sub:'sub', carrier:'carrier', tank:'tank', plane:'plane', heli:'heli' };
export function Icon({name,size=18}:{name:string;size?:number}) {
  if(tokens[name]) return <Piece name={tokens[name]} size={size+5}/>;
  const Glyph = tools[name] ?? Dial;
  return <Glyph aria-hidden size={size} strokeWidth={1.8}/>;
}
export function Compass({className}:{className?:string}) {
  return <span className={className}><Piece name="globe" size={64}/></span>;
}
export function Seal({size=40}:{size?:number}) {
  return <Stamp size={size} aria-hidden/>;
}

const CHARGES: Record<string, string> = {
  star: 'M30 9l3.5 7.6 8.3.9-6.2 5.6 1.8 8.2L30 27l-7.4 4.3 1.8-8.2-6.2-5.6 8.3-.9z',
  tower: 'M22 32V16h3v3h3v-3h4v3h3v-3h3v16zM28 32v-6h4v6z',
  ship: 'M18 25h24l-4 6H22zM30 25V9l9 13h-9M30 13l-7 9h7',
  crown: 'M19 28l-2-14 7 6 6-10 6 10 7-6-2 14z',
  sun: 'M30 13a7 7 0 110 14 7 7 0 010-14zM30 5v5M30 30v5M17 20h5M38 20h5M21 11l3 3M36 26l3 3M21 29l3-3M36 14l3-3',
  key: 'M24 20a5 5 0 1110 0 5 5 0 01-10 0zM34 20h10v4M40 20v4',
  wheat: 'M30 33V10M30 14l-5-4M30 14l5-4M30 20l-5-4M30 20l5-4M30 26l-5-4M30 26l5-4',
  moon: 'M34 9a11 11 0 100 22 9 9 0 010-22z',
  mountain: 'M15 31l10-16 5 7 4-5 11 14z',
};

export function Flag({ flag, width = 36, className }: { flag: FlagSpec; width?: number; className?: string }) {
  const f = flag;
  const second = f.second;
  let div: React.ReactNode = null;
  switch (f.division) {
    case 'per-pale': div = <rect x="30" y="0" width="30" height="40" fill={second} />; break;
    case 'per-fess': div = <rect x="0" y="20" width="60" height="20" fill={second} />; break;
    case 'per-bend': div = <path d="M0 0L60 40H0z" fill={second} />; break;
    case 'quarterly': div = <><rect x="30" y="0" width="30" height="20" fill={second} /><rect x="0" y="20" width="30" height="20" fill={second} /></>; break;
    case 'chevron': div = <path d="M0 40L30 16 60 40V30L30 6 0 30z" fill={second} />; break;
    case 'cross': div = <path d="M24 0h12v14h24v12H36v14H24V26H0V14h24z" fill={second} />; break;
    case 'saltire': div = <path d="M0 0h8l22 15L52 0h8v5L38 20l22 15v5h-8L30 25 8 40H0v-5l22-15L0 5z" fill={second} />; break;
    case 'fess': div = <rect x="0" y="14" width="60" height="12" fill={second} />; break;
    case 'pale': div = <rect x="22" y="0" width="16" height="40" fill={second} />; break;
  }
  const charge = CHARGES[f.charge];
  const strokeOnly = f.charge === 'sun' || f.charge === 'wheat' || f.charge === 'key';
  return (
    <svg className={className} width={width} height={(width * 2) / 3} viewBox="0 0 60 40" style={{ display: 'block', flex: 'none' }} aria-hidden>
      <rect width="60" height="40" fill={f.field} />
      {div}
      {charge && (strokeOnly
        ? <path d={charge} fill={f.charge === 'sun' || f.charge === 'key' ? f.chargeColor : 'none'} stroke={f.chargeColor} strokeWidth="2.2" strokeLinecap="round" />
        : <path d={charge} fill={f.chargeColor} stroke="#16202b" strokeWidth="0.6" />)}
      <rect x="0.5" y="0.5" width="59" height="39" fill="none" stroke="#16202b" strokeWidth="1" />
    </svg>
  );
}
