import { ArrowUpRight, Castle, Globe2, Handshake, Mail, Shield, Ship, Swords } from 'lucide-react';

const symbols = {
  legion: Swords, fleet: Ship, holding: Castle, hold: Shield,
  move: ArrowUpRight, support: Handshake, globe: Globe2, letter: Mail,
};
export type PieceName = keyof typeof symbols;

export function Piece({ name, size = 32 }: { name: PieceName; size?: number }) {
  const Symbol = symbols[name];
  return <span className="piece" aria-hidden style={{width:size, height:size}}>
    <Symbol size="74%" strokeWidth={2}/>
  </span>;
}
