import { Piece } from './Piece';
import { ArrowRight, Plus } from 'lucide-react';

export function OrderDiagram({ kind }: { kind: 'hold' | 'move' | 'support' | 'convoy' }) {
  return <div aria-hidden className={'model model-'+kind}>
    <Piece name="legion" size={46}/>
    {kind==='support' && <><Plus size={16}/><Piece name="legion" size={44}/></>}
    {kind==='hold' ? <Piece name="hold" size={46}/> : <>
      {kind==='convoy' ? <Piece name="fleet" size={54}/> : <ArrowRight size={22}/>}
      <Piece name="holding" size={46}/>
    </>}
  </div>;
}
