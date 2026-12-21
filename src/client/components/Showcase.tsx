// Landing-page sections that show what the game holds: the historical eras, how a day plays out,
// and what a host can choose when building a world.
import { useEffect, useRef, useState } from 'react';
import { ERAS } from '../../shared/eras.ts';
import { COMPLEXITY, LAND_LABELS, SIZES } from '../../shared/setup.ts';
import { generateMap, LAND_SHAPES, type LandShape } from '../../shared/mapgen.ts';
import { Icon } from './Art.tsx';
import { Border } from './Border.tsx';
import { UnitToken } from './Piece.tsx';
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

/** Each era's tab takes one of the globe's terrain colours. */
const GROUND = ['#f0d797', '#7dbe8c', '#8fcbe3', '#d0e3b7', '#c3beb5', '#bec797', '#e7b48c', '#a9d6c9'];
/** Counters in the showcase wear different nations' colours, as they would on the map. */
const NATION = ['#c2452d', '#2158b0', '#2a7a58', '#8a4b8f', '#b5701f', '#2b8791', '#8c3b52'];

export function EraShowcase() {
  const [i, setI] = useState(1);
  const line = useRef<HTMLDivElement>(null);
  // keep the chosen era in view when the row scrolls sideways (phones)
  useEffect(() => {
    const el = line.current, b = el?.children[i] as HTMLElement | undefined;
    if (el && b && el.scrollWidth > el.clientWidth) el.scrollTo({ left: b.offsetLeft - el.clientWidth / 2 + b.offsetWidth / 2, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [i]);
  const era = ERAS[i];
  const keys = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = (i + step + ERAS.length) % ERAS.length;
    setI(next);
    (line.current?.children[next] as HTMLElement | undefined)?.focus();
  };
  return (
    <section className="band eraShow" aria-labelledby="eras-title">
      <Border seed={11} />
      <h2 id="eras-title">Eight eras, from bronze spears to jet fighters</h2>
      <p className="lead">Every private world picks an era. Each one brings its own units and battlefield rules.</p>
      <div ref={line} className="eraRow" role="tablist" aria-label="Eras" onKeyDown={keys}>
        {ERAS.map((e, k) => {
          const face = e.units[e.units.length - 1];
          return (
            <button key={e.id} role="tab" id={`era-tab-${e.id}`} aria-controls="era-panel" aria-selected={k === i} tabIndex={k === i ? 0 : -1} style={{ ['--ground' as any]: GROUND[k] }} onClick={() => setI(k)}>
              <UnitToken era={e.id} unit={face} color={NATION[k % NATION.length]} size={54} />
              <b>{e.name}</b>
              <small>{e.years}</small>
            </button>
          );
        })}
      </div>
      <article className="eraPanel" id="era-panel" key={era.id} role="tabpanel" aria-labelledby={`era-tab-${era.id}`} style={{ ['--ground' as any]: GROUND[i] }}>
        <div className="eraIntro">
          <h3>{era.summary}</h3>
          <p>{era.weaponry}</p>
          <p className="wars">Set in the time of: {era.wars}.</p>
          {era.rules.map((r) => <p className="eraRule" key={r.id}><b>{r.name}.</b> {r.text}</p>)}
        </div>
        <ul className="eraUnits">
          {era.units.map((u, k) => (
            <li key={u.id} style={{ ['--k' as any]: k }}>
              <UnitToken era={era.id} unit={u} color={NATION[k % NATION.length]} size={68} />
              <span><b>{u.name}</b><small>{u.about}</small></span>
            </li>
          ))}
        </ul>
      </article>
    </section>
  );
}

const DAY = [
  ['Talk', 'Make deals in private messages and form coalitions. Nothing you promise is enforced.', 'chat'],
  ['Write orders', 'Give each unit a move, a hold or a support. Nobody sees your orders until the day ends.', 'scroll'],
  ['Everything moves', 'All orders resolve together. Equal force bounces, and support breaks the tie.', 'globe'],
  ['Muster', 'Every seventh day, each city you hold feeds one unit. Build new ones at home or disband the extra.', 'flag'],
] as const;

export function DayCycle() {
  return (
    <section className="band dayCycle" aria-labelledby="day-title">
      <Border seed={23} />
      <h2 id="day-title">How a turn unfolds</h2>
      <ol>
        {DAY.map(([t, body, icon]) => (
          <li key={t}>
            <Icon name={icon} size={34} />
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
    <section ref={ref} className="band builder" data-seen={seen || undefined} aria-labelledby="build-title">
      <Border seed={47} />
      <div className="builderMap">
        <h2 id="build-title">Generate a new planet for every war</h2>
        <p>Roll a random map from a seed, or play on Terra. Shape the land, raise or lower the seas and pick how big the war is.</p>
        <ShapeCycler active={seen} />
      </div>
      <div className="builderSide">
        <div className="sizes">
          <h3>Four sizes</h3>
          {sizes.map((s, k) => (
            <div key={s.label} className="sizeRow" style={{ ['--w' as any]: s.regions / max, ['--k' as any]: k }}>
              <span><b>{s.label}</b><small>{s.players} players, {s.length}</small></span>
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
        <p className="extras">Turns can run daily, twice a day or when the host says so. Meteors, storms and tsunamis are optional, and computer nations can fill the map.</p>
        {canCreate && <a className="btn primary big" href="#/worlds">Create a world</a>}
      </div>
    </section>
  );
}
