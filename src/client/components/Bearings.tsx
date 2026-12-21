import { memo } from 'react';

export function CompassRose() {
  return <svg aria-hidden="true" width="34" height="34" viewBox="-20 -20 40 40" fill="none">
    <circle r="13" stroke="var(--brass-2)" />
    {Array.from({length:8}, (_,i) =>
      <g key={i} transform={'rotate('+i*45+') scale('+(i%2 ? .68 : 1)+')'}
        stroke={i ? 'currentColor' : 'var(--oxblood)'} strokeWidth=".8">
        <path d="M0 0L-3 -3L0 -19L3 -3Z" fill="var(--paper)"/>
        <path d="M0 0L-3 -3L0 -19Z" fill={i ? 'currentColor' : 'var(--oxblood)'}/>
      </g>)}
    <circle r="2.5" fill="var(--brass)" stroke="var(--paper)"/>
  </svg>;
}

// Fixed compass scale around the rotating globe. Only the map receives gestures.
export const Bearings = memo(function Bearings() {
  return <svg className="bearings" aria-hidden="true" viewBox="-300 -300 600 600" fill="none">
    <g stroke="currentColor">
      <circle r="250" strokeWidth="1.5"/>
      <circle r="254" stroke="var(--brass)"/>
      <circle r="270" strokeWidth=".8"/>
      <circle r="273" strokeWidth=".5"/>
      {Array.from({length:180}, (_,i) =>
        <path key={i} transform={'rotate('+i*2+')'} d={'M0 -270v'+(i%15===0 ? 16 : i%5===0 ? 10 : 4)}
          strokeWidth={i%5===0 ? 1.3 : .65}/>)}
    </g>
    {['N','E','S','W'].map((letter,i) =>
      <g key={letter} transform={'rotate('+i*90+')'} fill={i ? 'currentColor' : 'var(--oxblood)'}>
        <path d="M0 -279L5 -268L0 -250L-5 -268Z"/>
        <path d="M0 -276V-254L3 -268Z" fill="var(--paper)"/>
        <text y="-283" textAnchor="middle" transform={'rotate('+ -90*i+' 0 -289)'}>{letter}</text>
        <path transform="rotate(45)" d="M0 -282L4 -273L0 -264L-4 -273Z" fill="var(--brass-2)"/>
      </g>)}
  </svg>;
});
