import { ArrowUpRight, Castle, Globe2, Handshake, Mail, Shield, Waves } from 'lucide-react';
import type { EraId, UnitSpec } from '../../shared/eras.ts';
import { artFor, CHIP, domainOf, GARRISON, INK, strokesOf, type Domain, type Layer } from '../unitart.ts';

const symbols = {
  holding: Castle, hold: Shield, move: ArrowUpRight, support: Handshake, convoy: Waves, globe: Globe2, letter: Mail,
};
export type PieceName = keyof typeof symbols;

export function Piece({ name, size = 32 }: { name: PieceName; size?: number }) {
  const Symbol = symbols[name];
  return <span className="piece" aria-hidden style={{width:size, height:size}}>
    <Symbol size="74%" strokeWidth={2.2}/>
  </span>;
}

/** The counter a unit is drawn as on the globe: its nation's colour under its own drawing. */
export function UnitToken({ era, unit, color, size = 40 }: { era: EraId; unit: Pick<UnitSpec, 'id' | 'base' | 'air'>; color?: string; size?: number }) {
  return <Token era={era} id={unit.id} domain={domainOf(unit)} color={color} size={size} />;
}
export function Token({ era = 'medieval', id, domain, color = 'var(--unit)', size = 40 }: { era?: EraId; id: string; domain: Domain; color?: string; size?: number }) {
  return (
    <svg className="token" width={size} height={size} viewBox="0 0 64 66" aria-hidden>
      <path d={CHIP[domain]} transform="translate(0 2)" fill={INK} stroke={INK} strokeWidth="1.8" />
      <path d={CHIP[domain]} fill={color} stroke={INK} strokeWidth="1.8" />
      <g transform="translate(6.7 6.7) scale(.79)" strokeLinejoin="round" strokeLinecap="round">
        <Layers art={artFor(era, id)} />
      </g>
    </svg>
  );
}
/** A free city's garrison. */
export function Keep({ size = 40 }: { size?: number }) {
  return <svg className="token" width={size} height={size} viewBox="0 0 64 60" strokeLinejoin="round" strokeLinecap="round" aria-hidden><Layers art={GARRISON} /></svg>;
}
function Layers({ art }: { art: Layer[] }) {
  return <>{art.flatMap((layer, i) => strokesOf(layer).map((s, k) => <path key={`${i}.${k}`} d={layer[1]} fill={s.fill} stroke={s.stroke} strokeWidth={s.width || undefined} />))}</>;
}
