import { Anchor, ArrowUpRight, Bomb, BowArrow, Castle, ChevronsRight, Crosshair, Globe2, Handshake, Helicopter, Mail, Plane, PlaneLanding, Shield, Ship, Swords, Truck } from 'lucide-react';

const symbols = {
  legion: Swords, fleet: Ship, holding: Castle, hold: Shield,
  move: ArrowUpRight, support: Handshake, globe: Globe2, letter: Mail,
  // era units (eras.ts UnitIcon)
  foot: Swords, ship: Ship, horse: ChevronsRight, gun: Crosshair, siege: Bomb, bow: BowArrow,
  sub: Anchor, carrier: PlaneLanding, tank: Truck, plane: Plane, heli: Helicopter,
};
export type PieceName = keyof typeof symbols;

export function Piece({ name, size = 32 }: { name: PieceName; size?: number }) {
  const Symbol = symbols[name];
  return <span className="piece" aria-hidden style={{width:size, height:size}}>
    <Symbol size="74%" strokeWidth={2}/>
  </span>;
}
