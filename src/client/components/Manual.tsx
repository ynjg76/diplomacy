// The Game Manual: one set of chapters shown two ways. The /manual page stacks every chapter
// with a contents list; inside the game the same chapters open one at a time in a drawer.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Art.tsx';
import { OrderDiagram } from './Diagrams.tsx';
import { CULTURES } from '../../shared/names.ts';

/** Diagrams trace themselves in once they are on screen. */
function Fig({ kind }: { kind: 'hold' | 'move' | 'support' | 'convoy' }) {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setIn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setIn(true); io.disconnect(); } }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={`mfig ${inView ? 'in' : ''}`}><OrderDiagram kind={kind} /></div>;
}

const Key = ({ children }: { children: ReactNode }) => <span className="kbd">{children}</span>;

function Stepper({ label, value, set, min = 0, max = 4 }: { label: string; value: number; set: (n: number) => void; min?: number; max?: number }) {
  return (
    <div className="stepper">
      <span>{label}</span>
      <button onClick={() => set(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Fewer: ${label}`}><Icon name="minus" size={14} /></button>
      <b aria-live="polite">{value}</b>
      <button onClick={() => set(Math.min(max, value + 1))} disabled={value >= max} aria-label={`More: ${label}`}><Icon name="plus" size={14} /></button>
    </div>
  );
}

const PRESETS: { name: string; atk: number; def: number; cut: boolean; free?: boolean }[] = [
  { name: 'Lone attack on a free city', atk: 0, def: 0, cut: false, free: true },
  { name: 'Supported attack on a free city', atk: 1, def: 0, cut: false, free: true },
  { name: 'Your supporter gets attacked', atk: 1, def: 0, cut: true },
  { name: 'Both sides bring help', atk: 2, def: 1, cut: false },
];

/** Try a battle: pick the supports on each side and see who wins. */
export function BattleLab() {
  const [atk, setAtk] = useState(1);
  const [def, setDef] = useState(0);
  const [cut, setCut] = useState(false);
  const [free, setFree] = useState(true);
  const live = Math.max(0, atk - (cut && atk > 0 ? 1 : 0));
  const a = 1 + live, d = 1 + def;
  const win = a > d;
  const dots = (n: number, cls: string, struck = 0) => Array.from({ length: n }, (_, i) => <i key={i} className={`${cls} ${i >= n - struck ? 'struck' : ''}`} />);
  return (
    <div className="lab">
      <div className="lab-presets" role="group" aria-label="Examples">
        {PRESETS.map((p) => (
          <button key={p.name} className={atk === p.atk && def === p.def && cut === p.cut && free === !!p.free ? 'on' : ''}
            onClick={() => { setAtk(p.atk); setDef(p.def); setCut(p.cut); setFree(!!p.free); }}>{p.name}</button>
        ))}
      </div>
      <div className="lab-board">
        <div className="side you">
          <h5>Your attack</h5>
          <div className="force"><i className="u" />{dots(atk, 's', cut && atk > 0 ? 1 : 0)}</div>
          <Stepper label="Supporting units" value={atk} set={setAtk} />
          <label className="check"><input type="checkbox" checked={cut} onChange={(e) => setCut(e.target.checked)} disabled={atk === 0} /> An enemy attacks one of your supporters</label>
          <p className="str">Strength <b>{a}</b></p>
        </div>
        <div className="vs" aria-hidden>vs</div>
        <div className="side them">
          <h5>{free ? 'Free city garrison' : 'The defender'}</h5>
          <div className="force"><i className="u" />{dots(def, 's')}</div>
          <Stepper label="Supporting units" value={free ? 0 : def} set={(n) => { setFree(false); setDef(n); }} />
          <label className="check"><input type="checkbox" checked={free} onChange={(e) => { setFree(e.target.checked); if (e.target.checked) setDef(0); }} /> It is a free city (its garrison only holds)</label>
          <p className="str">Strength <b>{d}</b></p>
        </div>
      </div>
      <p className={`verdict ${win ? 'win' : 'lose'}`} aria-live="polite">
        {win
          ? <><b>You take the region.</b> {a} beats {d}. {free ? 'The garrison is destroyed and the city is yours when the day ends.' : 'The defender is driven out and has to retreat.'}</>
          : <><b>Bounce.</b> {a} against {d}{a === d ? ' is a tie, and ties go to the defender' : ' is not enough'}. Nobody moves. {cut && atk > 0 ? 'The attack on your supporter cut its help.' : a === d ? 'Add one more supporting unit.' : ''}</>}
      </p>
    </div>
  );
}

/** Holdings against units: what Muster Day will do. */
export function MusterLab() {
  const [h, setH] = useState(5);
  const [u, setU] = useState(3);
  const diff = h - u;
  return (
    <div className="lab">
      <div className="lab-board two">
        <Stepper label="Holdings you own" value={h} set={setH} min={1} max={12} />
        <Stepper label="Units you have" value={u} set={setU} min={0} max={12} />
      </div>
      <div className="tally" aria-hidden>
        {Array.from({ length: Math.max(h, u) }, (_, i) => (
          <span key={i} className={i < Math.min(h, u) ? 'pair' : i < h ? 'gain' : 'loss'} />
        ))}
      </div>
      <p className={`verdict ${diff > 0 ? 'win' : diff < 0 ? 'lose' : ''}`} aria-live="polite">
        {diff > 0 && <><b>{diff} new {diff === 1 ? 'unit' : 'units'}.</b> They appear in your home cities that are still yours and empty. If those are full, you get fewer.</>}
        {diff === 0 && <><b>No change.</b> Every holding feeds exactly one unit.</>}
        {diff < 0 && <><b>{-diff} {diff === -1 ? 'unit is' : 'units are'} disbanded.</b> The ones farthest from home go first.</>}
      </p>
    </div>
  );
}

export interface Chapter { id: string; title: string; summary: string; body: (o: { inGame: boolean; onTour?: () => void }) => ReactNode }

export const CHAPTERS: Chapter[] = [
  {
    id: 'start', title: 'Your first day', summary: 'The whole game in five steps.',
    body: ({ inGame, onTour }) => (<>
      <p>Dominion is played one day at a time. Everyone writes orders for their units in secret, and once a day, at the same moment, every order in the world happens together. Combat is deterministic. Equal attacks bounce, and support can break a tie.</p><p>Choose Worlds to enter Terra, create a private game or join by code. Hosts can copy the code under Invite players.</p><p>Meteors, tornadoes, hurricanes, blizzards and tsunamis are random. Check Orders for a two-day forecast. Units starting in the affected regions must hold on the event day. You can move away before then.</p>
      <ol className="steps">
        <li><b>Find your nation.</b> Your units have a gold ring and your borders glow. The house button on the right of the map flies you home.</li>
        <li><b>Give each unit an order.</b> Click a unit, then choose Hold, Move, Support or Convoy in the bar at the bottom of the map.</li>
        <li><b>Go for a free city.</b> Grey castles are free cities with one guard. Move one unit in and have a second unit support that move: two beats one.</li>
        <li><b>Talk to your neighbours.</b> The Diplomacy panel on the right is for messages. Promises are not enforced, so choose who to trust.</li>
        <li><b>Seal your orders.</b> Press Seal my orders at the top. You can still change them until the countdown runs out. If every player seals early, the day resolves right away.</li>
      </ol>
      {inGame && onTour && <button className="btn small" onClick={onTour}><Icon name="info" size={14} />Show me on the map</button>}
    </>),
  },
  {
    id: 'controls', title: 'Controls', summary: 'Moving the map and giving orders.',
    body: () => (<>
      <h4>Looking around</h4>
      <dl className="ctl">
        <dt>Drag the globe</dt><dd>Spin it.</dd>
        <dt>Scroll, or + and −</dt><dd>Zoom in and out.</dd>
        <dt>Hover a region</dt><dd>See its name, who owns it and what stands there. The owner’s whole nation lights up.</dd>
        <dt><Key>F</Key> or the map button</dt><dd>Switch between the globe and a flat map.</dd>
        <dt>House button</dt><dd>Fly back to your homeland.</dd>
      </dl>
      <h4>Giving orders</h4>
      <dl className="ctl">
        <dt>Click your unit</dt><dd>Selects it. The places it can reach glow, and an arrow follows your cursor.</dd>
        <dt>Click a glowing region</dt><dd>Moves there. You can also drag the unit straight onto it.</dd>
        <dt>Order bar</dt><dd>Appears at the bottom with Hold, Move, Support and Convoy. Support and Convoy take two clicks: first the unit you help or carry, then where it goes. When you convoy one of your own legions, its matching move is set for you.</dd>
        <dt>After each order</dt><dd>The next unit without an order is picked for you.</dd>
        <dt>Orders panel</dt><dd>On the left. Lists every unit and its order. Click one to change it, or use “Hold the other units” to finish quickly.</dd>
      </dl>
      <h4>Keyboard</h4>
      <div className="keys">
        <Key>N</Key><span>Next unit without an order</span>
        <Key>H</Key><span>Hold</span>
        <Key>M</Key><span>Move</span>
        <Key>S</Key><span>Support</span>
        <Key>C</Key><span>Convoy (fleets at sea)</span>
        <Key>Z</Key><span>Undo</span>
        <Key>Esc</Key><span>Put the unit down</span>
        <Key>Space</Key><span>Seal or unseal your orders</span>
        <Key>?</Key><span>Open or close this manual</span>
      </div>
    </>),
  },
  {
    id: 'orders', title: 'The four orders', summary: 'Hold, Move, Support and Convoy.',
    body: () => (<>
      <p>Every unit gets one order a day. A unit you forget about holds.</p>
      <div className="ordergrid">
        <figure><Fig kind="hold" /><figcaption><b>Hold</b>Stay put and defend the region.</figcaption></figure>
        <figure><Fig kind="move" /><figcaption><b>Move</b>Go to a neighbouring region. Moving into someone else’s unit is an attack.</figcaption></figure>
        <figure><Fig kind="support" /><figcaption><b>Support</b>Add 1 strength to another unit’s move or hold, into a region your unit could reach itself. Allies can support you too.</figcaption></figure>
        <figure><Fig kind="convoy" /><figcaption><b>Convoy</b>A fleet at sea carries a legion across the water. A chain of fleets can carry it further.</figcaption></figure>
      </div>
      <h4>Two kinds of unit</h4>
      <dl className="ctl">
        <dt><Icon name="legion" size={16} /> Legion</dt><dd>Marches on land. Crosses water only on a convoy.</dd>
        <dt><Icon name="fleet" size={16} /> Fleet</dt><dd>Sails the seas and coastal land. Cannot go inland.</dd>
      </dl>
    </>),
  },
  {
    id: 'land', title: 'Taking land', summary: 'Claiming regions and free cities.',
    body: () => (<>
      <p>A land region is yours when one of your units is standing in it at the end of the day. It stays yours after you leave, until someone else ends a day there.</p>
      <dl className="ctl">
        <dt>Plain land</dt><dd>Empty regions are claimed by just walking in. They widen your borders but do not feed units.</dd>
        <dt>Holdings</dt><dd>Cities, marked with a ring. Holdings are what count: each one feeds one unit on Muster Day, and losing all of them ends your nation.</dd>
        <dt>Free cities</dt><dd>Holdings nobody owns. Each has a garrison of strength 1 that only holds and never gets help. A lone attack bounces off it; one attack with one support takes it.</dd>
        <dt>Seas</dt><dd>Fleets can sail through them, but nobody owns the sea.</dd>
      </dl>
      <p className="tip">A good first day: pick the nearest free city, send one unit in and have a second support it. Next day, do it again somewhere else.</p>
    </>),
  },
  {
    id: 'battles', title: 'Battles', summary: 'Who wins when units clash.',
    body: () => (<>
      <ul className="rules-list">
        <li>Each unit has strength 1. Every support it gets adds 1.</li>
        <li>An attack gets in only if it is stronger than the defender, and stronger than every other unit trying to enter the same region.</li>
        <li>A tie means nobody moves. Ties always go to the defender. If two attacks on an empty region tie, both bounce and it stays empty.</li>
        <li>If a unit that is giving support gets attacked, its support is cut, even if that attack fails. (An attack coming from the region it is supporting into does not count.)</li>
        <li>A defender that loses is driven out and retreats in the same moment: to the region you chose in the Orders panel, or towards home. With nowhere to go, it is destroyed.</li>
        <li>You cannot attack your own units, and a nation’s support never helps push out its own units.</li>
      </ul>
      <h4>Try it</h4>
      <BattleLab />
    </>),
  },
  {
    id: 'muster', title: 'Muster Day', summary: 'How you gain and lose units.',
    body: () => (<>
      <p>Every 7th day is Muster Day. The day counter at the top shows how long until the next one. When it resolves, your holdings are counted against your units.</p>
      <ul className="rules-list">
        <li>More holdings than units: new units appear in your home cities, as long as you still own them and they are empty. You can choose legion or fleet ahead of time in the Orders panel.</li>
        <li>More units than holdings: the units farthest from home are disbanded.</li>
      </ul>
      <h4>Try it</h4>
      <MusterLab />
    </>),
  },
  {
    id: 'safety', title: 'Protection and endings', summary: 'New players, falling and going quiet.',
    body: () => (<>
      <dl className="ctl">
        <dt>Protection</dt><dd>For the first 3 days, other players cannot attack you and you cannot attack them. Free cities and computer-run nations are open to you from day one.</dd>
        <dt>Falling</dt><dd>Lose your last holding and your nation falls. You can found a new one the next day.</dd>
        <dt>Going quiet</dt><dd>Seven days without orders and your nation goes dormant: its units vanish and its cities become free again.</dd>
        <dt>Joining</dt><dd>Anyone can found a nation on any day, in one of seven cultures: {CULTURES.map((c) => c.name).join(', ')}.</dd>
      </dl>
    </>),
  },
];

/** The in-game drawer: one chapter at a time, always one click away. */
export function ManualDrawer({ chapter, setChapter, onClose, onTour }: { chapter: string; setChapter: (id: string) => void; onClose: () => void; onTour: () => void }) {
  const i = Math.max(0, CHAPTERS.findIndex((c) => c.id === chapter));
  const c = CHAPTERS[i];
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [i]);
  return (
    <aside className="manual-drawer" role="dialog" aria-label="Game Manual">
      <header>
        <h2><Icon name="book" size={18} />Game Manual</h2>
        <a className="btn small ghost" href="#/manual" target="_blank" rel="noreferrer">Full page</a>
        <button className="x" onClick={onClose} aria-label="Close the manual (Esc)"><Icon name="x" size={16} /></button>
      </header>
      <nav className="mtabs" aria-label="Chapters">
        {CHAPTERS.map((x) => <button key={x.id} className={x.id === c.id ? 'on' : ''} onClick={() => setChapter(x.id)}>{x.title}</button>)}
      </nav>
      <div className="mbody" ref={body}>
        <h3>{c.title}</h3>
        {c.body({ inGame: true, onTour })}
      </div>
      <footer>
        <button className="btn small ghost" disabled={i === 0} onClick={() => setChapter(CHAPTERS[i - 1].id)}><Icon name="chev-left" size={14} />{i > 0 ? CHAPTERS[i - 1].title : 'Back'}</button>
        <button className="btn small ghost" disabled={i === CHAPTERS.length - 1} onClick={() => setChapter(CHAPTERS[i + 1].id)}>{i < CHAPTERS.length - 1 ? CHAPTERS[i + 1].title : 'Next'}<Icon name="chev-right" size={14} /></button>
      </footer>
    </aside>
  );
}

/** The standalone page: every chapter, with a contents list that follows you down. */
export function ManualPage() {
  const [active, setActive] = useState('start');
  useEffect(() => {
    const io = new IntersectionObserver((es) => {
      const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (v) setActive(v.target.id.replace('m-', ''));
    }, { rootMargin: '-20% 0px -70% 0px' });
    CHAPTERS.forEach((c) => { const el = document.getElementById('m-' + c.id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);
  const jump = (id: string) => document.getElementById('m-' + id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  return (
    <div className="page manual">
      <header className="manual-head">
        <h1>Game Manual</h1>
        <p className="lede">Everything you need to play Dominion, from your first order to your first war. The same manual is inside the game: press <span className="kbd">?</span> or the book button at the top.</p>
      </header>
      <div className="manual-grid">
        <nav className="toc" aria-label="Chapters">
          {CHAPTERS.map((c) => (
            <button key={c.id} className={active === c.id ? 'on' : ''} onClick={() => jump(c.id)}>
              <b>{c.title}</b><small>{c.summary}</small>
            </button>
          ))}
        </nav>
        <div className="chapters">
          {CHAPTERS.map((c) => (
            <section key={c.id} id={'m-' + c.id} className="chapter">
              <h2>{c.title}</h2>
              {c.body({ inGame: false })}
            </section>
          ))}
          <p className="muted endnote">Ready? <a href="#/signup">Join the world</a> and found a nation. You can start on any day.</p>
        </div>
      </div>
    </div>
  );
}
