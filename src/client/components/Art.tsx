import { BookOpen, ChevronLeft, ChevronRight, CircleHelp, Clock3, FlagTriangleRight, Globe2, History, House, Map, MessagesSquare, Minus, Plus, ScrollText, Settings, X, Stamp, type LucideIcon } from 'lucide-react';
import { Piece, type PieceName } from './Piece';
export { Flag } from '../flagart.tsx';

const tools: Record<string,LucideIcon> = {
  book: BookOpen, 'chev-left': ChevronLeft, 'chev-right': ChevronRight, info: CircleHelp, clock:Clock3,
  flag:FlagTriangleRight, globe:Globe2, history:History, home:House, map:Map, chat:MessagesSquare,
  minus:Minus, plus:Plus, scroll:ScrollText, gear:Settings, x:X, seal:Stamp,
};
const tokens: Record<string,PieceName> = { holding:'holding', move:'move', hold:'hold', convoy:'convoy', support:'support' };
export function Icon({name,size=18}:{name:string;size?:number}) {
  if(tokens[name]) return <Piece name={tokens[name]} size={size+5}/>;
  const Glyph = tools[name] ?? CircleHelp;
  return <Glyph aria-hidden size={size} strokeWidth={1.8}/>;
}
