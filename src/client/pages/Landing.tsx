import { useEffect, useRef, type CSSProperties } from 'react';
import { useApp, useNow, fmtCountdown, go } from '../state.tsx';
import { GlobeHost } from '../components/GlobeHost.tsx';
import { TopNav } from '../components/Nav.tsx';
import { Compass, Icon } from '../components/Art.tsx';
import { OrderDiagram, StepArt } from '../components/Diagrams.tsx';
import { CountUp, useReveal, useScrollVars } from '../components/Motion.tsx';
import type { GlobeView } from '../globe/GlobeView.ts';

const d = (ms: number) => ({ '--d': ms }) as CSSProperties;

const STEPS = [
  { n: 'i.', art: 'found', title: 'Found a nation', body: 'Pick one of seven cultures, a free stretch of coast, a name and a banner built from heraldic parts. You start with three cities and a small army.' },
  { n: 'ii.', art: 'talk', title: 'Talk to your neighbours', body: 'Message any nation privately or speak to the whole world. Form coalitions, trade promises, plan joint attacks. Nothing said is binding.' },
  { n: 'iii.', art: 'order', title: 'Write your orders', body: 'Click a unit, click where it should go. Seal your orders when you are happy, or keep changing them until the deadline.' },
  { n: 'iv.', art: 'resolve', title: 'The world moves at once', body: 'All orders resolve at the deadline or when everyone seals early. The best-supported move wins, ties stand still, and the morning brings the news.' },
] as const;

const ORDERS = [
  { k: 'hold', title: 'Hold', body: 'Stay put and defend. A holding unit can only be pushed out by a stronger attack.' },
  { k: 'move', title: 'Move', body: 'March or sail into a neighbouring region. If two moves collide at equal strength, neither gets in.' },
  { k: 'support', title: 'Support', body: 'Lend strength to another unit’s move or hold, yours or an ally’s. This is how borders change.' },
  { k: 'convoy', title: 'Convoy', body: 'A fleet at sea can carry a legion across the water to a distant shore.' },
] as const;

export function Landing() {
  const { world, me, api, map } = useApp();
  const now = useNow();
  const g = useRef<GlobeView | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useReveal(root, [world ? 1 : 0]);
  useScrollVars(root);
  useEffect(() => {
    if (g.current && world) g.current.setWorld(world.owner, world.nations, world.units);
  }, [world]);
  const play = () => go(api.demo ? '/play' : me ? '/worlds' : '/signup');
  const cta = api.demo ? 'Play offline' : me ? 'Your worlds' : 'Create an account';
  const tickAt = world ? new Date(world.nextTickAt) : null;
  const left = world ? fmtCountdown(world.nextTickAt - now) : '';
  const headlines = world?.headlines.length ? world.headlines : ['No battles recorded yet.', 'Free cities bar their gates and wait.'];

  return (
    <div className="landing" ref={root}>
      <TopNav />

      <section className="hero">
        <div className="hero-copy">
          <div className="folio">Dominion &nbsp; / &nbsp; Multiplayer strategy</div>
          <h1>Who will back<br/><em>your move?</em></h1>
          <p className="lede">A lone legion can’t take a defended city. A neighbour can tip the balance with one order. Will they keep their word?</p>
          <p>Start a private world with friends or join the public game. All nations reveal their moves together.</p>
          <div className="ctas" style={d(780)}>
            <button className="btn primary big" onClick={play}>{cta}</button>
            <a className="btn big ghost" href="#/manual">Learn to play</a>
          </div>
          {world && tickAt && (
            <div className="clock enter" style={d(960)}>
              <span className="pulse" aria-hidden />
              <span>Day {world.day} resolves in</span>
              <span className="t" role="timer">{left}</span>
              <span className="muted hide-sm">at {tickAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} your time</span>
            </div>
          )}
        </div>
        <div className="hero-globe">
          <GlobeHost autoRotate interactive onReady={(v) => { g.current = v; v.showLabels = true; const start = map.regions.find(r => r.holding && Math.abs(r.lat) < 25); if (start) v.flyTo(start.id, 4.22); if (world) v.setWorld(world.owner, world.nations, world.units); }} />
          <Compass className="compass enter" />
        </div>
        <a className="scrollcue enter" style={d(1300)} href="#how" onClick={(e) => { e.preventDefault(); document.getElementById('how')?.scrollIntoView(); }}>
          <i aria-hidden />How a day works
        </a>
      </section>

      {world && (
        <section className="section census">
          <p data-reveal="blur">
            Right now <CountUp value={world.stats.nations} /> nations stand on Veyra,{' '}
            <CountUp value={world.stats.freeCities} /> free cities are waiting to be taken, and{' '}
            {world.stats.battlesYesterday === 0 ? <>nobody has fought yet.</> : <><CountUp value={world.stats.battlesYesterday} /> {world.stats.battlesYesterday === 1 ? 'clash was' : 'clashes were'} fought yesterday.</>}
          </p>
        </section>
      )}

      <section className="section" id="how">
        <div className="section-head" data-reveal="up">
          <h2>How a day works</h2>
          <p>By default, orders resolve daily. You can play it in five minutes or spend the whole evening negotiating.</p>
        </div>
        <div className="timeline" data-progress>
          <span className="fill" aria-hidden />
          {STEPS.map((s, i) => (
            <div className="tstep" data-inview key={s.n}>
              <span className="dot" aria-hidden />
              <div className="txt" data-reveal={i % 2 ? 'left' : 'right'}>
                <span className="n">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </div>
              <div className="art" data-reveal={i % 2 ? 'right' : 'left'} style={d(120)}><StepArt step={s.art} /></div>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head" data-reveal="up">
          <h2>Four orders. No dice.</h2>
          <p>Every unit gets one order a day. Battles are decided by how many units back a move, so the strongest coalition wins, not the luckiest roll.</p>
        </div>
        <div className="orders">
          {ORDERS.map((o, i) => (
            <article className="order" key={o.k} data-reveal={i % 2 ? 'right' : 'left'} style={d((i >> 1) * 120)}>
              <div>
                <h3><Icon name={o.k} size={20} />{o.title}</h3>
                <p>{o.body}</p>
              </div>
              <OrderDiagram kind={o.k} />
            </article>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="dispatch">
          <div data-reveal="left">
            <h2>{world?.lastDay ? `News from day ${world.lastDay}` : 'The world awaits its first day'}</h2>
            <p className="muted" style={{ fontFamily: 'var(--serif)', fontSize: '1.08rem', margin: '0 0 0.6rem' }}>The Veyran Chronicle is written after every tick from what actually happened.</p>
            <a className="more" href="#/chronicle">Read the chronicle <Icon name="chev-right" size={14} /></a>
          </div>
          <ol>
            {headlines.slice(0, 6).map((h, i) => <li key={i} data-reveal="right" style={d(i * 90)}>{h}</li>)}
          </ol>
        </div>
      </section>

      <section className="section finale">
        <h2 data-reveal="up">The next turn</h2>
        {world && <span className="big-t" data-reveal="scale" style={d(120)} aria-label={`Next tick in ${left}`}>{left}</span>}
        <p data-reveal="up" style={d(200)}>New nations have three days of protection to explore the map and meet their neighbours.</p>
        <div data-reveal="up" style={d(280)}><button className="btn primary big" onClick={play}>{cta}</button></div>
      </section>

      <footer className="footer">
        <span>Dominion / Veyra</span>
        <span className="grow" />
        <a href="#/manual">Game Manual</a>
        <a href="#/chronicle">Chronicle</a>
        {!me && <a href="#/login">Log in</a>}
      </footer>
    </div>
  );
}
