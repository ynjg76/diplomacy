// The four orders, played out on a real corner of Terra with the game's own tokens and arrows.
// Every frame is drawn from one clock (seconds since the lesson began), so any moment can be shown on its own.
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import * as Tabs from '@radix-ui/react-tabs';
import area from '../lessonmap.json';
import { Border } from './Border.tsx';
import { Keep, Token } from './Piece.tsx';
import { reducedMotion } from './Motion.tsx';

type P = [number, number];
const TERRAIN: Record<string, string> = {
  plains: '#d0e3b7', steppe: '#dbd6b0', hills: '#bec797', marsh: '#a8ae86', mountains: '#ada9a1',
};
const NATION = { you: '#b8452f', ally: '#3b7d5b', rival: '#74508a' };
const ORDER = { move: '#b8452f', support: '#3b7d5b', convoy: '#24549c' };
const [CITY, HOME, STRAIT, COAST, ALLY, RIVAL] = area.cast;
const region = (id: number) => area.regions.find((r) => r.id === id)!;
const spot = (id: number): P => [region(id).x, region(id).y];

// ---------- timing ----------
const ORDERS = 0.35, MOVES = 2.3;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const span = (t: number, from: number, length: number) => clamp((t - from) / length);
const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);
const easeOut = (k: number) => 1 - (1 - k) ** 3;
/** How far along its arrow a unit stands when it is thrown back: up to the defender, a beat, and home again. */
const bounce = (t: number, from: number, reach: number) => reach * (t < from + 0.75 ? ease(span(t, from, 0.75)) : 1 - easeOut(span(t, from + 1, 0.7)));
const advance = (t: number, from: number, length = 1.1) => ease(span(t, from, length));

// ---------- lines ----------
/** A gently bowed line from a to b, or one that passes through `via`. */
function curve(a: P, b: P, bow = 0.1, via?: P) {
  const m: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const c: P = via ? [2 * via[0] - m[0], 2 * via[1] - m[1]] : [m[0] - (b[1] - a[1]) * bow, m[1] + (b[0] - a[0]) * bow];
  return (k: number): P => [0, 1].map((i) => (1 - k) ** 2 * a[i] + 2 * k * (1 - k) * c[i] + k * k * b[i]) as P;
}
type Curve = ReturnType<typeof curve>;
const attack = curve(spot(HOME), spot(CITY), 0.12);
const raid = curve(spot(RIVAL), spot(ALLY), 0.1);
const help = curve(spot(ALLY), attack(0.5), -0.42);
const strait = spot(STRAIT);
const crossing = curve(spot(HOME), spot(COAST), 0, [strait[0] - 8, strait[1] + 2]);

function Arrow({ along, color, drawn, to = 0.8, from = 0.13, head = true, faint = false, cut = false }: {
  along: Curve; color: string; drawn: number; to?: number; from?: number; head?: boolean; faint?: boolean; cut?: boolean;
}) {
  if (drawn <= 0) return null;
  const end = from + (to - from) * drawn;
  const at = Array.from({ length: 25 }, (_, i) => along(from + ((end - from) * i) / 24));
  const tip = at[24], back = along(Math.max(0, end - 0.03));
  const a = (Math.atan2(tip[1] - back[1], tip[0] - back[0]) * 180) / Math.PI;
  const d = 'M' + at.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L');
  const mark = `translate(${tip[0].toFixed(1)} ${tip[1].toFixed(1)}) rotate(${a.toFixed(1)})`;
  const shape = head ? 'M13 0L-5-8.5V8.5z' : 'M5.5 0a5.5 5.5 0 1 1-11 0a5.5 5.5 0 1 1 11 0z';
  const width = head ? 5 : 3.6;
  return (
    <g opacity={faint ? 0.4 : 1} strokeLinejoin="round" strokeLinecap="round" fill="none">
      {!cut && <><path d={d} stroke="#fff" strokeWidth={width + 3.4} /><path d={shape} transform={mark} fill="#fff" stroke="#fff" strokeWidth="3.4" /></>}
      <path d={d} stroke={color} strokeWidth={width} strokeOpacity={cut ? 0.6 : 1} strokeDasharray={cut ? '1 9' : undefined} />
      {!cut && <path d={shape} transform={mark} fill={color} />}
    </g>
  );
}

function Unit({ at, who, kind = 'legion', strength }: { at: P; who: keyof typeof NATION; kind?: 'legion' | 'fleet'; strength?: number }) {
  return (
    <g transform={`translate(${at[0].toFixed(1)} ${at[1].toFixed(1)})`}>
      <g transform="translate(-26 -26)"><Token id={kind} domain={kind === 'fleet' ? 'sea' : 'land'} color={NATION[who]} size={52} /></g>
      <text className={kind === 'fleet' ? 'who below' : 'who'} y={kind === 'fleet' ? 45 : -33}>{who === 'you' ? (kind === 'fleet' ? 'Your fleet' : 'You') : who === 'ally' ? 'Ally' : 'Rival'}</text>
      {strength !== undefined && <Strength value={strength} />}
    </g>
  );
}
function Strength({ value }: { value: number }) {
  return <g className="strength" transform="translate(27 20)"><circle r="12.5" /><text y="5.4">{value}</text></g>;
}

/** The land itself never changes during a lesson; only who holds it does. */
const Land = memo(function Land() {
  const seas = area.regions.filter((r) => r.sea), lands = area.regions.filter((r) => !r.sea);
  return (
    <>
      <rect width={area.w} height={area.h} fill="#2a63ae" />
      {([['#3f82c4', 62], ['#5fa6d6', 36], ['#8cc9e4', 14]] as const).map(([c, w]) => <path key={w} d={area.coast} fill="none" stroke={c} strokeWidth={w} strokeLinejoin="round" />)}
      {seas.length > 1 && <path d={area.seaBorders} fill="none" stroke="#fff" strokeOpacity=".28" />}
      {lands.map((r) => <path key={r.id} d={r.d} fill={TERRAIN[r.terrain] ?? TERRAIN.plains} />)}
      {lands.filter((r) => r.terrain === 'hills').map((r) => <path key={r.id} d={r.d} fill="url(#lesson-hills)" />)}
    </>
  );
});
const Held = ({ id, by, amount = 1 }: { id: number; by: keyof typeof NATION; amount?: number }) =>
  <path d={region(id).d} fill={NATION[by]} fillOpacity={0.5 * amount} />;

// ---------- the lessons ----------
interface Lesson { name: string; title: string; steps: [string, string, string]; result: number; end: number; draw: (t: number) => React.ReactNode }
const city = region(CITY).name, coast = region(COAST).name;

const lessons: Lesson[] = [
  {
    name: 'Attack', title: 'A tie keeps the city safe', result: MOVES + 1.9, end: MOVES + 3,
    steps: [`You order your legion into ${city}, a free city.`, 'Your legion and the garrison both have a strength of 1.', 'A tie goes to the defender. Your legion stays where it was.'],
    draw: (t) => {
      const fight = t > MOVES - 0.1;
      return <>
        <Held id={HOME} by="you" /><Lines />
        <Arrow along={attack} color={ORDER.move} drawn={easeOut(span(t, ORDERS, 0.8))} faint={t > MOVES + 1.7} />
        <Garrison strength={fight ? 1 : undefined} />
        <Unit who="you" at={attack(bounce(t, MOVES, 0.68))} strength={fight ? 1 : undefined} />
      </>;
    },
  },
  {
    name: 'Support', title: 'One ally tips the balance', result: MOVES + 1.2, end: MOVES + 2.4,
    steps: [`You order the same attack, and your ally supports it.`, 'Each support adds 1, so you attack with 2 against 1.', `The garrison falls and ${city} is yours.`],
    draw: (t) => {
      const fight = t > MOVES - 0.1, won = span(t, MOVES + 0.75, 0.4);
      return <>
        <Held id={HOME} by="you" /><Held id={ALLY} by="ally" /><Held id={CITY} by="you" amount={won} /><Lines />
        <Arrow along={attack} color={ORDER.move} drawn={easeOut(span(t, ORDERS, 0.8))} faint={won > 0} />
        <Arrow along={help} color={ORDER.support} drawn={easeOut(span(t, ORDERS + 0.7, 0.7))} to={1} from={0.2} head={false} faint={won > 0} />
        <Garrison strength={fight ? 1 : undefined} opacity={1 - won} />
        <Unit who="ally" at={spot(ALLY)} />
        <Unit who="you" at={attack(advance(t, MOVES))} strength={fight ? 2 : undefined} />
      </>;
    },
  },
  {
    name: 'Cut support', title: 'A diversion saves the city', result: MOVES + 3.5, end: MOVES + 4.6,
    steps: ['You attack with support again, but a rival moves against your ally.', 'An ally under attack can’t help you, even if it holds its ground. You are back to 1.', `The city holds at 1 against 1.`],
    draw: (t) => {
      const fight = t > MOVES - 0.1, cut = t > MOVES + 0.75;
      return <>
        <Held id={HOME} by="you" /><Held id={ALLY} by="ally" /><Held id={RIVAL} by="rival" /><Lines />
        <Arrow along={attack} color={ORDER.move} drawn={easeOut(span(t, ORDERS, 0.7))} faint={t > MOVES + 3.3} />
        <Arrow along={help} color={cut ? '#16202b' : ORDER.support} drawn={easeOut(span(t, ORDERS + 0.5, 0.6))} to={1} from={0.2} head={false} cut={cut} />
        <Arrow along={raid} color={ORDER.move} drawn={easeOut(span(t, ORDERS + 1, 0.6))} faint={t > MOVES + 1.7} />
        <Garrison strength={fight ? 1 : undefined} />
        <Unit who="ally" at={spot(ALLY)} />
        <Unit who="rival" at={raid(bounce(t, MOVES, 0.5))} />
        <Unit who="you" at={attack(bounce(t, MOVES + 1.6, 0.68))} strength={fight ? (cut ? 1 : 2) : undefined} />
      </>;
    },
  },
  {
    name: 'Convoy', title: 'A fleet opens a new route', result: MOVES + 2, end: MOVES + 3,
    steps: [`You order your legion to ${coast}, across the water, and your fleet to convoy it.`, 'The fleet stays in place and the legion crosses in one turn.', `It lands on an empty coast. ${coast} is yours.`],
    draw: (t) => {
      const won = span(t, MOVES + 1.7, 0.4);
      return <>
        <Held id={HOME} by="you" /><Held id={COAST} by="you" amount={won} /><Lines />
        <circle cx={strait[0]} cy={strait[1]} r={40} fill="none" stroke="#fff" strokeWidth="2.5" opacity={span(t, ORDERS + 0.9, 0.3) * (1 - won)} />
        <Arrow along={crossing} color={ORDER.convoy} drawn={easeOut(span(t, ORDERS, 1))} to={0.88} faint={won > 0} />
        <PlaceName id={COAST} />
        <Unit who="you" kind="fleet" at={strait} />
        <Unit who="you" at={crossing(advance(t, MOVES, 1.9))} />
      </>;
    },
  },
];
const Lines = () => <><path d={area.borders} fill="none" stroke="#2b3440" strokeOpacity=".55" strokeWidth="1.1" /><path d={area.coast} fill="none" stroke="#2b3440" strokeWidth="1.8" strokeLinejoin="round" /></>;
const PlaceName = ({ id }: { id: number }) => <text className="place" x={region(id).x} y={region(id).y + 46}>{region(id).name}</text>;
function Garrison({ strength, opacity = 1 }: { strength?: number; opacity?: number }) {
  const [x, y] = spot(CITY);
  return <>
    <PlaceName id={CITY} />
    {opacity > 0 && <g transform={`translate(${x} ${y})`} opacity={opacity}><g transform="translate(-24 -26)"><Keep size={48} /></g>{strength !== undefined && <Strength value={strength} />}</g>}
  </>;
}

function Board({ lesson }: { lesson: Lesson }) {
  const box = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(0);
  const frame = useRef(0);
  const play = useCallback((from: number) => {
    cancelAnimationFrame(frame.current);
    if (reducedMotion()) { setT(from < MOVES ? MOVES - 0.2 : lesson.end); return; }
    let last = performance.now(), now = from;
    const tick = (stamp: number) => {
      now += Math.min(0.05, Math.max(0, stamp - last) / 1000); last = stamp; // a stalled frame pauses the lesson, not skips it
      setT(Math.min(now, lesson.end));
      if (now < lesson.end) frame.current = requestAnimationFrame(tick);
    };
    setT(from);
    frame.current = requestAnimationFrame(tick);
  }, [lesson]);
  // plays once, when it is first in view
  useEffect(() => {
    if (!('IntersectionObserver' in window)) { play(0); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); if (reducedMotion()) setT(lesson.end); else play(0); } }, { threshold: 0.5 });
    io.observe(box.current!);
    return () => { io.disconnect(); cancelAnimationFrame(frame.current); };
  }, [play, lesson]);
  const starts = [0, MOVES, lesson.result];
  const step = t >= lesson.result ? 2 : t >= MOVES ? 1 : 0;
  return <>
    <div className="lessonMap" ref={box} aria-hidden>
      <svg viewBox={`0 0 ${area.w} ${area.h}`}>
        <defs><pattern id="lesson-hills" width="15" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(-14)"><path d="M1 3h7M9 8.5h5" stroke="#6f7a4c" strokeOpacity=".5" strokeWidth="1.2" strokeLinecap="round" /></pattern></defs>
        <Land />
        {lesson.draw(t)}
      </svg>
    </div>
    <section className="lessonText">
      <h3>{lesson.title}</h3>
      <ol>{lesson.steps.map((s, i) => <li key={i} aria-current={i === step ? 'step' : undefined}><button onClick={() => play(starts[i])}>{s}</button></li>)}</ol>
      <button className="again" onClick={() => play(0)}><RotateCcw size={16} />Play again</button>
    </section>
  </>;
}

export function Training() {
  return <Tabs.Root className="band training" defaultValue="0">
    <Border seed={31} />
    <div className="lessonTitle"><h2>Learn the four orders</h2><a href="#/manual">Read the full rules</a></div>
    <Tabs.List aria-label="Order scenarios">{lessons.map((l, i) => <Tabs.Trigger key={l.name} value={String(i)}>{l.name}</Tabs.Trigger>)}</Tabs.List>
    {lessons.map((l, i) => <Tabs.Content key={l.name} value={String(i)}><Board lesson={l} /></Tabs.Content>)}
  </Tabs.Root>;
}
