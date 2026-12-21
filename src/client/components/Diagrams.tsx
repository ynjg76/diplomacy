import { Piece, Token } from './Piece';
import { ArrowRight, Plus } from 'lucide-react';

export function OrderDiagram({ kind }: { kind: 'hold' | 'move' | 'support' | 'convoy' }) {
  return <div aria-hidden className={'model model-'+kind}>
    <Token id="legion" domain="land" size={46}/>
    {kind==='support' && <><Plus size={16}/><Token id="legion" domain="land" size={44}/></>}
    {kind==='hold' ? <Piece name="hold" size={46}/> : <>
      {kind==='convoy' ? <Token id="fleet" domain="sea" size={50}/> : <ArrowRight size={22}/>}
      <Piece name="holding" size={46}/>
    </>}
  </div>;
}
