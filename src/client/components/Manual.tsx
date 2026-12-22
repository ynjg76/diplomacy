// The Game Manual: one set of chapters shown two ways. The /manual page stacks every chapter
// with a contents list; inside the game the same chapters open one at a time in a drawer.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Art.tsx';
import { Token } from './Piece.tsx';
import { OrderDiagram } from './Diagrams.tsx';
import { CULTURES } from '../../shared/names.ts';
import { objective } from '../../shared/campaign';
import { useApp } from '../state.tsx';
import { ERAS, eraById } from '../../shared/eras.ts';
import { COMPLEXITY, HAZARD_LABELS, setupOf, SIZES } from '../../shared/setup.ts';
import { EraBriefing } from './WorldSetup.tsx';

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

function WorldGuide() {
  const { api, world } = useApp();
  const setup = setupOf(world ?? {});
  const [choice, setChoice] = useState('');
  const era = eraById(choice || setup.era);
  return <>
    {api.demo ? <p>The offline demo uses Terra and saves in this browser.</p> :
      <p>Under Worlds, enter public Terra, join by code or create a private world. Hosts can copy a code or invitation link under Invite players. Anyone with the code can join, so share it privately. The host can delete a private world there, which erases it for everyone in it. Its admins can also block a player from chat or remove them; the computer then leads their nation.</p>}
    {world && <p><b>{world.name}</b> · {eraById(setup.era).name} · {COMPLEXITY[setup.complexity].label} · {setup.map === 'terra' ? 'Terra' : SIZES[setup.size].label} · Hazards {HAZARD_LABELS[setup.hazards]}</p>}
    <p>Hosts choose Terra or a generated map. To recreate the geography, match the seed, size, land shape and sea level. Hosts also choose computer nations, hazards and the pace of play.</p>
    <p>Turns can run daily, every 12 hours or under host control. Admins can resolve early and decide whether all players sealing ends the turn. Unassigned units hold. Only your sealed status is public.</p>
    {world && <p><b>Current schedule</b> · {world.settings.manual ? 'Host-run' : world.settings.tickEveryMinutes ? `Every ${world.settings.tickEveryMinutes} minutes` : `Daily at ${String(world.settings.tickHourUtc).padStart(2, '0')}:${String(world.settings.tickMinuteUtc).padStart(2, '0')} UTC`}. {world.settings.autoResolve === false ? 'Sealing does not end the turn early.' : 'The turn also ends when all active players seal.'}</p>}
    <p>Simple uses two basic units. Standard adds convoys and any Standard units and rules for the era. Advanced includes the full roster and all era rules.</p>
    <p>Check Orders for two days’ warning of meteors, tornadoes, hurricanes, blizzards and tsunamis when hazards are on. Units starting in affected regions must hold on the event day and can still be attacked.</p>
    <h4>Quick games</h4>
    <p>A quick game is a short private match, set up under Worlds. The host picks the time between turns, from 1 minute to 7 days, and how the game ends: most cities after a number of turns, a share of all cities, or the last nation standing. It opens as a lobby. Players join with the invitation and choose a nation, and the host starts once enough are in. After that nobody new can join. If no player gives orders for 30 minutes and at least 6 turns, the game ends and the nation with the most cities wins.</p>
    <p>Each turn gets its full time and ends early when every player seals. There is no newcomer protection, no hazards and no admin tools, and the muster comes every 3 turns. If all players stop giving orders for 6 turns (at least 30 minutes), the nation with the most cities wins.</p>
    <h4>Victory</h4>
    {world && <p><b>{world.name}</b> · {objective(setup)}</p>}
    <p>These are the goals for ordinary private worlds. Sandbox has no end date. Domination requires 40% of all holdings. A coalition needs at least two active members and 60% together. Timed worlds compare holdings after 30, 60 or 100 days. Tied leaders share victory. The game checks scores after each resolution, including free cities in the total.</p>
    <h4>Compare eras</h4>
    <label>Era<select value={era.id} onChange={e => setChoice(e.target.value)}>
      {ERAS.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
    </select></label>
    <p>Showing {COMPLEXITY[setup.complexity].label} rules. Dimmed entries need a higher complexity. Changing this view leaves your world unchanged.</p>
    <EraBriefing era={era.id} complexity={setup.complexity} />
  </>;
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
      <p>Each game day, nations negotiate and write secret orders. All orders resolve together. Check the clock or the host-run indicator before you seal.</p>
      <ol className="steps">
        <li><b>Find your nation.</b> Your units have a gold ring and your borders have a bright inner edge. The house button on the right of the map flies you home.</li>
        <li><b>Give each unit an order.</b> Select a unit on the map or in Orders. Pick a highlighted destination or choose one from the list.</li>
        <li><b>Go for a free city.</b> Free cities have one guard. Move one unit in and have a second unit support that move: two beats one.</li>
        <li><b>Talk to your neighbours.</b> Open Diplomacy or tap Chat on a phone. Send a direct message, speak publicly or coordinate in a coalition. Promises are not enforced, so choose who to trust.</li>
        <li><b>Seal your orders.</b> Use Seal at the top. If any units lack orders, confirm that they should hold or cancel to keep planning. Orders stay editable until resolution. Select Orders sealed to unseal. If automatic resolution is on, the last active player to seal ends the day immediately, even in a solo game.</li>
      </ol>
      {inGame && onTour && <button className="btn small" onClick={onTour}><Icon name="info" size={14} />Show me on the map</button>}
    </>),
  },
  {
    id: 'worlds', title: 'Worlds and eras', summary: 'Maps, timing, units and era rules.',
    body: () => <WorldGuide />,
  },
  {
    id: 'controls', title: 'Controls', summary: 'Moving the map and giving orders.',
    body: () => (<>
      <h4>Looking around</h4>
      <dl className="ctl">
        <dt>Drag the globe</dt><dd>Spin it.</dd>
        <dt>Scroll or tap + and −</dt><dd>Zoom in and out.</dd>
        <dt>Hover a region</dt><dd>See its name, who owns it and what stands there. The owner’s whole nation lights up.</dd>
        <dt><Key>F</Key> or the map button</dt><dd>Switch between the globe and a flat map.</dd>
        <dt>Map labels and home</dt><dd>Toggle names with the tag button. The house flies back to your homeland. Open the map key for your unit roster.</dd>
      </dl>
      <h4>Giving orders</h4>
      <dl className="ctl">
        <dt>Click your unit</dt><dd>Selects it. The places it can reach glow, and an arrow follows your cursor.</dd>
        <dt>Click a glowing region</dt><dd>Moves there. You can also drag the unit straight onto it.</dd>
        <dt>Target list</dt><dd>Use Choose unit or Choose destination instead of aiming at small regions. For Support, select the other unit, then its destination. Select its current region again to support a hold if in range.</dd>
        <dt>Convoy</dt><dd>In Standard or Advanced, select a ship at sea, then Convoy, a highlighted coastal unit and the landing coast. Your own passenger gets a matching move automatically. Every ship along the route needs a matching order.</dd>
        <dt>After an order</dt><dd>Clicking a destination advances to an unordered unit. Dragging sets a move without advancing. Orders save automatically.</dd>
        <dt>Orders panel</dt><dd>Clear individual orders, hold all units or order the remaining units to hold. Previews assume other nations hold. Check History for the actual result and replay.</dd>
      </dl>
      <h4>Planning and reports</h4>
      <p>In Region, search for a nation or region to fly there. Add a private pin to a selected region. A, D, R, E and ! mark attack, defence, a support request, expansion and danger. These reminders never send orders or messages.</p>
      <p>Map layers can hide units, show political borders, ring unordered units in orange or show the last turn’s gains (+), losses (−) and other changes (↔). Return to Atlas for the full board.</p>
      <p>In Orders, review the latest Daily report or repeat legal orders for units still in place. New orders are preserved. Use Z to undo. In Settings, switch on sound effects or dark mode.</p>
      <h4>Keyboard</h4>
      <div className="keys">
        <Key>N</Key><span>Cycle units, preferring those without orders. Shift+N goes back.</span>
        <Key>Tab</Key><span>Cycle while a unit is selected on the map. Shift+Tab goes back.</span>
        <Key>F</Key><span>Switch between globe and flat map</span>
        <Key>H</Key><span>Hold</span>
        <Key>M</Key><span>Move</span>
        <Key>S</Key><span>Support</span>
        <Key>C</Key><span>Convoy (ship at sea, except Simple)</span>
        <Key>Z</Key><span>Undo</span>
        <Key>Esc</Key><span>Close the manual, map key or tour, or deselect the unit</span>
        <Key>Space</Key><span>Seal or unseal while the turn is open. Focused controls use Space normally.</span>
        <Key>?</Key><span>Open or close this manual</span>
      </div>
    </>),
  },
  {
    id: 'orders', title: 'Unit orders', summary: 'Hold, Move, Support and Convoy.',
    body: () => (<>
      <p>Every unit gets one order per game day. Unassigned units hold. These examples use Terra’s basic units. Simple worlds omit Convoy.</p>
      <div className="ordergrid">
        <figure><Fig kind="hold" /><figcaption><b>Hold</b>Stay put and defend the region.</figcaption></figure>
        <figure><Fig kind="move" /><figcaption><b>Move</b>Move to a legal destination, usually a neighbour. Moving into someone else’s unit is an attack.</figcaption></figure>
        <figure><Fig kind="support" /><figcaption><b>Support</b>Help another unit move or hold within your support range. Most supports add one point. Allies can support you too.</figcaption></figure>
        <figure><Fig kind="convoy" /><figcaption><b>Convoy</b>A fleet at sea carries a legion across the water. A chain of fleets can carry it further. Dislodging a fleet can break the route.</figcaption></figure>
      </div>
      <h4>Basic units on Terra</h4>
      <dl className="ctl">
        <dt><Token id="legion" domain="land" size={26} /> Legion</dt><dd>Marches on land. Crosses water only on a convoy.</dd>
        <dt><Token id="fleet" domain="sea" size={26} /> Fleet</dt><dd>Sails the seas and coastal land. Cannot go inland.</dd>
      </dl>
    </>),
  },
  {
    id: 'land', title: 'Taking land', summary: 'Claiming regions and free cities.',
    body: () => (<>
      <p>A land region is yours when one of your units is standing in it at the end of the day. It stays yours after you leave, until someone else ends a day there.</p>
      <dl className="ctl">
        <dt>Capital ★</dt><dd>Your starting city is symbolic. If it falls, select another owned holding in Region and choose Make capital. Your original home cities remain your muster sites. View former capitals and records on your nation page.</dd>
        <dt>Plain land</dt><dd>Empty regions are claimed by just walking in. They widen your borders but do not feed units.</dd>
        <dt>Holdings</dt><dd>Cities, marked with a ring. Holdings are what count: each one feeds one unit on Muster Day, and losing all of them ends your nation.</dd>
        <dt>Free cities</dt><dd>Holdings nobody owns. Each has a garrison of strength 1 that only holds and never gets help. A basic attacker needs support to win. A unit with an attack bonus may win alone.</dd>
        <dt>Seas</dt><dd>Fleets can sail through them, but nobody owns the sea.</dd>
      </dl>
      <p className="tip">A good first day: pick the nearest free city, send one unit in and have a second support it. Next day, do it again somewhere else.</p>
    </>),
  },
  {
    id: 'battles', title: 'Battles', summary: 'Who wins when units clash.',
    body: () => (<>
      <ul className="rules-list">
        <li>Start at strength 1. Apply attack or defence bonuses and add valid supports. Siege support counts double at holdings. See Worlds and eras for exceptions.</li>
        <li>An attack gets in only if it is stronger than the defender, and stronger than every other unit trying to enter the same region.</li>
        <li>A tie means nobody moves. Ties always go to the defender. If two attacks on an empty region tie, both bounce and it stays empty.</li>
        <li>If an enemy attacks a supporting unit, its support is cut, even if that attack fails. (An attack coming from the region it is supporting into does not count.)</li>
        <li>A defender that loses is driven out and retreats in the same moment: to the region you chose in the Orders panel, or towards home. With nowhere to go, it is destroyed.</li>
        <li>You cannot dislodge your own units, and a nation’s support never helps push out its own units.</li>
      </ul>
      <h4>Try it</h4>
      <p>This example uses basic units without era bonuses.</p>
      <BattleLab />
    </>),
  },
  {
    id: 'muster', title: 'Muster Day', summary: 'How you gain and lose units.',
    body: () => (<>
      <p>Every 7th day is Muster Day (every 3rd turn in a quick game). Check Orders for the next muster. When it resolves, your holdings are counted against your units.</p>
      <ul className="rules-list">
        <li>More holdings than units: new units appear in your home cities, as long as you still own them and they are empty. Queue units from your era in Orders. Ships require a coast. Locked units must wait for their unlock day. Empty slots are filled automatically where possible.</li>
        <li>More units than holdings: the units farthest from home are disbanded.</li>
      </ul>
      <h4>Try it</h4>
      <MusterLab />
    </>),
  },
  {
    id: 'safety', title: 'Protection and endings', summary: 'New players, falling and time away.',
    body: () => (<>
      <dl className="ctl">
        <dt>Protection</dt><dd>Except in quick games, for the first 3 days other players cannot attack you and you cannot attack them. You can attack free cities. Protection also blocks direct attacks between you and computer nations.</dd>
        <dt>Falling</dt><dd>Lose your last holding and your nation falls. You can found a new one the next day.</dd>
        <dt>Time away</dt><dd>Your nation stays yours however long you are away. Units without orders hold, so rivals can still attack and take your cities.</dd>
        <dt>Joining</dt><dd>Choose a culture with a free starting spot. The seven cultures are {CULTURES.map((c) => c.name).join(', ')}.</dd>
      </dl>
    </>),
  },
  {
    id: 'conduct', title: 'Muting and reporting', summary: 'What to do when someone goes too far.',
    body: () => (<>
      <p>Lying about your plans is part of the game. Harassing people isn’t.</p>
      <dl className="ctl">
        <dt>Mute</dt><dd>Open the menu beside a message or a nation and choose Mute. You stop seeing what that player writes, in every world. They aren’t told. Undo it from the same menu or your <a href="#/account">account page</a>.</dd>
        <dt>Report</dt><dd>The same menu sends a message or a nation’s name, motto or flag to the admins of the world. Reports about the admin of a private world go to Dominion’s own admins.</dd>
        <dt>What admins can do</dt><dd>Remove a message, block a player from chat for a while, or remove the player. The computer then leads their nation, so the map stays as it was.</dd>
        <dt>Your data</dt><dd>See <a href="#/privacy">what is stored and who can see it</a>. You can delete your account from your <a href="#/account">account page</a>.</dd>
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
          <p className="muted endnote"><a href="#/">Return to the lobby</a></p>
        </div>
      </div>
    </div>
  );
}
