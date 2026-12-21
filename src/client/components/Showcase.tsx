// Landing-page sections that show what the game holds: the historical eras, how a day plays out,
// and what a host can choose when building a world.
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Pause, Play } from 'lucide-react';
import { ERAS } from '../../shared/eras.ts';
import { COMPLEXITY, LAND_LABELS, SIZES } from '../../shared/setup.ts';
import { generateMap, LAND_SHAPES, type LandShape } from '../../shared/mapgen.ts';
import { Icon } from './Art.tsx';
import { paint } from './WorldSetup.tsx';
import { reducedMotion } from './Motion.tsx';

/** True once the element has been on screen. */
function useSeen<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current || !('IntersectionObserver' in window)) { setSeen(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.2 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return [ref, seen] as const;
}

export function EraShowcase() {
  const [i, setI] = useState(1);
  const [auto, setAuto] = useState(() => !reducedMotion());
  const [ref, seen] = useSeen<HTMLElement>();
  useEffect(() => {
    if (!auto || !seen) return;
    const t = setTimeout(() => setI((x) => (x + 1) % ERAS.length), 7000);
    return () => clearTimeout(t);
  }, [auto, seen, i]);
  const line = useRef<HTMLDivElement>(null);
  // keep the chosen era in view when the timeline scrolls sideways (phones)
  useEffect(() => {
    const el = line.current, b = el?.children[i + 1] as HTMLElement | undefined;
    if (el && b && el.scrollWidth > el.clientWidth) el.scrollTo({ left: b.offsetLeft - el.clientWidth / 2 + b.offsetWidth / 2, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [i]);
  const era = ERAS[i];
  const pick = (k: number) => { setI(k); setAuto(false); };
  return (
    <section ref={ref} data-reveal="" className="eraShow" data-seen={seen || undefined} aria-labelledby="eras-title">
      <div className="showHead">
        <div>
          <p className="kicker">Eight eras of war</p>
          <h2 id="eras-title">From bronze spears to jet fighters</h2>
          <p>Every private world picks an era. Each one brings its own units, weapons and battlefield rules, all resolved by the same simultaneous orders.</p>
        </div>
        <button className="autoBtn" onClick={() => setAuto(!auto)} aria-label={auto ? 'Pause the tour' : 'Play the tour'}>{auto ? <Pause size={15} /> : <Play size={15} />}{auto ? 'Pause' : 'Play'}</button>
      </div>
      <div ref={line} className="timeline" role="tablist" aria-label="Eras" style={{ ['--at' as any]: i / (ERAS.length - 1) }}>
        <span className="rail" aria-hidden><span /></span>
        {ERAS.map((e, k) => (
          <button key={e.id} role="tab" aria-selected={k === i} className={k === i ? 'on' : k < i ? 'past' : ''} onClick={() => pick(k)}>
            <span className="dot" aria-hidden />
            <b>{e.name}</b>
            <small>{e.years}</small>
          </button>
        ))}
      </div>
      <article className="eraCard" key={era.id} role="tabpanel" aria-label={era.name}>
        {auto && <span className="eraTimer" aria-hidden />}
        <div className="eraIntro">
          <p className="eyebrow">{era.years} · {era.wars}</p>
          <h3>{era.name}</h3>
          <p className="summary">{era.summary}</p>
          <p>{era.weaponry}</p>
          {era.rules.length > 0 && <ul className="eraRules">
            {era.rules.map((r) => <li key={r.id}><b>{r.name}</b>{r.text}</li>)}
          </ul>}
        </div>
        <ul className="eraUnits">
          {era.units.map((u, k) => (
            <li key={u.id} style={{ ['--k' as any]: k }}>
              <span className="badge"><Icon name={u.icon} size={20} /></span>
              <span><b>{u.name}</b><small>{u.about}</small></span>
            </li>
          ))}
        </ul>
      </article>
    </section>
  );
}

const DAY = [
  ['Talk', 'Make deals in private messages, form coalitions and decide who to trust. Nothing you promise is enforced.', 'chat'],
  ['Write orders', 'Order moves, holds and support. Convoys are available outside Simple worlds. Nobody sees your orders until the day resolves.', 'scroll'],
  ['Everything moves at once', 'At the tick all orders resolve together. Equal force bounces; support breaks the tie.', 'globe'],
  ['Muster', 'Every seventh day, each holding supplies one unit. Build in empty home cities or disband excess units.', 'flag'],
] as const;

export function DayCycle() {
  const [ref, seen] = useSeen<HTMLElement>();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!seen || reducedMotion()) return;
    const t = setInterval(() => setStep((s) => (s + 1) % DAY.length), 2600);
    return () => clearInterval(t);
  }, [seen]);
  return (
    <section ref={ref} data-reveal="" className="dayCycle" aria-labelledby="day-title">
      <p className="kicker">One day in Dominion</p>
      <h2 id="day-title">Plan in secret. Strike together.</h2>
      <ol style={{ ['--step' as any]: step }}>
        {DAY.map(([t, body, icon], k) => (
          <li key={t} className={k === step ? 'on' : ''} onMouseEnter={() => setStep(k)}>
            <span className="num">{k + 1}</span>
            <span className="ico"><Icon name={icon} size={20} /></span>
            <h3>{t}</h3>
            <p>{body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ShapeCycler({ active }: { active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shape, setShape] = useState<LandShape>('continents');
  const cache = useRef(new Map<LandShape, ReturnType<typeof generateMap>>());
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => {
      let g = cache.current.get(shape);
      if (!g) { g = generateMap(4242, { regions: 260, land: shape, sea: 'normal' }); cache.current.set(shape, g); }
      if (canvas.current) paint(canvas.current, g.map, g.raster);
    }, 30);
    return () => clearTimeout(t);
  }, [shape, active]);
  useEffect(() => {
    if (!active || reducedMotion()) return;
    const t = setInterval(() => setShape((s) => LAND_SHAPES[(LAND_SHAPES.indexOf(s) + 1) % LAND_SHAPES.length]), 3400);
    return () => clearInterval(t);
  }, [active]);
  return (
    <figure className="shapeCycler">
      <canvas key={shape} ref={canvas} width={480} height={240} aria-label={`A generated ${LAND_LABELS[shape].toLowerCase()} world`} />
      <figcaption>
        {LAND_SHAPES.map((l) => <button key={l} className={l === shape ? 'on' : ''} onClick={() => setShape(l)}>{LAND_LABELS[l]}</button>)}
      </figcaption>
    </figure>
  );
}

export function WorldBuilder({ canCreate }: { canCreate: boolean }) {
  const [ref, seen] = useSeen<HTMLElement>();
  const sizes = Object.values(SIZES);
  const max = sizes[sizes.length - 1].regions;
  return (
    <section ref={ref} data-reveal="" className="builder" data-seen={seen || undefined} aria-labelledby="build-title">
      <div className="builderMap">
        <p className="kicker">Your world, your rules</p>
        <h2 id="build-title">Generate a new planet for every war</h2>
        <p>Roll a random map from a seed, or play on Terra. Shape the land, raise or lower the seas and pick how big the war is.</p>
        <ShapeCycler active={seen} />
      </div>
      <div className="builderSide">
        <div className="sizes">
          <h3>Four sizes</h3>
          {sizes.map((s, k) => (
            <div key={s.label} className="sizeRow" style={{ ['--w' as any]: s.regions / max, ['--k' as any]: k }}>
              <span><b>{s.label}</b><small>{s.players} players · {s.length}</small></span>
              <span className="bar"><span /></span>
              <span className="n">{s.regions.toLocaleString()}</span>
            </div>
          ))}
        </div>
        <div className="levels">
          <h3>Three levels of complexity</h3>
          {Object.values(COMPLEXITY).map((c, k) => (
            <div key={c.label} className="level" style={{ ['--k' as any]: k }}>
              <span className="pips" aria-hidden>{[0, 1, 2].map((p) => <i key={p} className={p <= k ? 'full' : ''} />)}</span>
              <span><b>{c.label}</b><small>{c.text}</small></span>
            </div>
          ))}
          <p className="hint">At Advanced, World War II fields {ERAS.find((e) => e.id === 'ww2')!.units.length} unit types, from infantry to aircraft carriers.</p>
        </div>
        <div className="extras">
          <span><Icon name="clock" size={16} />Daily, twice a day or host-run turns</span>
          <span><Icon name="globe" size={16} />Meteors, storms and tsunamis</span>
          <span><Icon name="flag" size={16} />Computer nations to fill the map</span>
        </div>
        {canCreate && <a className="launchPlay builderCta" href="#/worlds">Create a world<ArrowRight /></a>}
      </div>
    </section>
  );
}
