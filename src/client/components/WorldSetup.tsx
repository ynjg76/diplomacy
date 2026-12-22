import { goals } from '../../shared/campaign';
// The "Create a world" form: era, map, size, complexity and pace, with a flat preview of the map.
import { useEffect, useRef, useState } from 'react';
import { Dices } from 'lucide-react';
import { ERAS, eraById, activeRules, inPlay, type Complexity, type Tier } from '../../shared/eras.ts';
import { BOT_LABELS, COMPLEXITY, DEFAULT_SETUP, HAZARD_LABELS, LAND_LABELS, PACE_LABELS, SEA_LABELS, SIZES, mapOptions, type WorldSetup } from '../../shared/setup.ts';
import { generateMap, LAND_SHAPES, RASTER_H, RASTER_W, SEA_LEVELS, type GameMap } from '../../shared/mapgen.ts';
import { UnitToken } from './Piece.tsx';
import { useApp } from '../state.tsx';
import { rasterFor } from '../api.ts';

const TIER_LABEL: Record<Tier, string> = { basic: 'All levels', standard: 'Standard and Advanced', advanced: 'Advanced' };
export const newSeed = () => 1 + Math.floor(Math.random() * 999999);

/** The weapons and rule changes of one era. */
export function EraBriefing({ era: id, complexity }: { era: string; complexity?: Complexity }) {
  const era = eraById(id);
  const live = (t: Tier) => !complexity || inPlay(t, complexity);
  return (
    <div className="briefing">
      <p className="eyebrow">{era.years}. {era.wars}</p>
      <h3>Weaponry</h3>
      <p>{era.weaponry}</p>
      <h3>Units</h3>
      <ul className="unitlist">
        {era.units.map((u) => (
          <li key={u.id} className={live(u.tier) ? '' : 'off'}>
            <UnitToken era={era.id} unit={u} size={44} />
            <span><b>{u.name}</b> {u.about}<small>{TIER_LABEL[u.tier]}</small></span>
          </li>
        ))}
      </ul>
      <h3>What changes</h3>
      {era.rules.length ? (
        <ul className="rulelist">
          {era.rules.map((r) => <li key={r.id} className={live(r.tier) ? '' : 'off'}><b>{r.name}.</b> {r.text} <small>{TIER_LABEL[r.tier]}</small></li>)}
        </ul>
      ) : <p>No era-wide rule: the units above carry this era's character.</p>}
      {complexity === 'simple' && <p className="hint">Simple worlds use only the two basic units and no era rules or convoys.</p>}
    </div>
  );
}

const TERRAIN: Record<string, string> = {
  // the globe's own colours (globe/paint.ts)
  plains: '#d0e3b7', steppe: '#dbd6b0', desert: '#f0d797', forest: '#7dbe8c', jungle: '#5b977d', hills: '#bec797',
  mountains: '#ada9a1', tundra: '#cecbb8', marsh: '#a8ae86', shallows: '#6fc4e2', deep: '#2a62b4', ice: '#f3f7f7',
};
/** Paints a flat (equirectangular) picture of a map onto a canvas. */
export function paint(canvas: HTMLCanvasElement, map: GameMap, raster: Uint16Array) {
  const w = canvas.width, h = canvas.height, sx = RASTER_W / w, sy = RASTER_H / h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const cols = map.regions.map((r) => rgb(TERRAIN[r.terrain] ?? '#d0e3b7'));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = Math.floor(x * sx), py = Math.floor(y * sy);
    const id = raster[py * RASTER_W + px];
    const right = raster[py * RASTER_W + Math.min(RASTER_W - 1, px + Math.ceil(sx))], down = raster[Math.min(RASTER_H - 1, py + Math.ceil(sy)) * RASTER_W + px];
    let c = cols[id];
    const r = map.regions[id];
    const edge = (right !== id || down !== id);
    const coast = edge && (map.regions[right].type !== r.type || map.regions[down].type !== r.type);
    if (coast) c = [22, 32, 43];
    else if (edge && r.type === 'land') c = c.map((v) => v * 0.86);
    const k = (y * w + x) * 4;
    img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  ctx.fillStyle = '#16202b';
  for (const r of map.regions) if (r.holding) {
    const x = ((r.lon + 180) / 360) * w, y = ((90 - r.lat) / 180) * h;
    ctx.beginPath(); ctx.arc(x, y, Math.max(1.3, w / 420), 0, Math.PI * 2); ctx.fill();
  }
}

export function MapPreview({ setup }: { setup: WorldSetup }) {
  const { api } = useApp();
  const ref = useRef<HTMLCanvasElement>(null);
  const [stats, setStats] = useState<string>('');
  const [busy, setBusy] = useState(true);
  const key = setup.map === 'terra' ? 'terra' : `${setup.seed}:${setup.size}:${setup.land}:${setup.sea}`;
  useEffect(() => {
    let live = true;
    setBusy(true);
    // let the "drawing" state paint before the generator takes the thread
    const t = setTimeout(async () => {
      try {
        let map: GameMap, raster: Uint16Array;
        if (setup.map === 'terra') { map = await api.loadMap(); raster = rasterFor(map); }
        else ({ map, raster } = generateMap(setup.seed, mapOptions(setup)!));
        if (!live || !ref.current) return;
        paint(ref.current, map, raster);
        const land = map.regions.filter((r) => r.type === 'land').length;
        const cities = map.regions.filter((r) => r.holding).length;
        setStats(`${map.regions.length} regions · ${land} land · ${cities} cities`);
      } catch { setStats('Preview unavailable'); }
      if (live) setBusy(false);
    }, 40);
    return () => { live = false; clearTimeout(t); };
  }, [key]);
  return (
    <figure className={`mappreview ${busy ? 'busy' : ''}`}>
      <canvas ref={ref} width={640} height={320} aria-label="Flat preview of the world map" />
      <figcaption>{busy ? 'Drawing the map…' : stats}</figcaption>
    </figure>
  );
}

export function Choice<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: [T, string, string?][]; onChange: (v: T) => void }) {
  return (
    <div className="choices" role="radiogroup" aria-label={name}>
      {options.map(([v, label, note]) => (
        <button type="button" key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          <b>{label}</b>{note && <small>{note}</small>}
        </button>
      ))}
    </div>
  );
}

export function WorldSetupForm({ busy, onCreate, onCancel }: { busy: boolean; onCreate: (name: string, setup: WorldSetup) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [s, setS] = useState<WorldSetup>(() => ({ ...DEFAULT_SETUP, seed: newSeed() }));
  const set = <K extends keyof WorldSetup>(k: K, v: WorldSetup[K]) => setS((x) => ({ ...x, [k]: v }));
  const era = eraById(s.era);
  return (
    <form className="setup" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onCreate(name.trim(), s); }}>
      <div className="setuphead">
        <h2>Create a world</h2>
        <button type="button" className="btn small ghost" onClick={onCancel}>Cancel</button>
      </div>

      <section>
        <h3><span className="stepno">1</span>Era</h3>
        <div className="eras" role="radiogroup" aria-label="Era">
          {ERAS.map((e) => (
            <button type="button" key={e.id} role="radio" aria-checked={s.era === e.id} className={`era ${s.era === e.id ? 'on' : ''}`} onClick={() => set('era', e.id)}>
              <span className="eraicons">{e.units.slice(0, 4).map((u) => <UnitToken key={u.id} era={e.id} unit={u} size={34} />)}</span>
              <b>{e.name}</b>
              <small className="years">{e.years}</small>
              <small>{e.summary}</small>
            </button>
          ))}
        </div>
        <details className="eraBriefing" open>
          <summary>{era.name} briefing</summary>
          <EraBriefing era={s.era} complexity={s.complexity} />
        </details>
      </section>

      <section className="mapstep">
        <div>
          <h3><span className="stepno">2</span>Map</h3>
          <Choice name="Map" value={s.map} onChange={(v) => set('map', v)} options={[['random', 'Random', 'A new world from a seed'], ['terra', 'Terra', 'The shared, hand-checked map']]} />
          {s.map === 'random' && <>
            <label className="seed">Seed
              <span><input inputMode="numeric" value={s.seed} onChange={(e) => { const v = Number(e.target.value.replace(/\D/g, '')); if (v > 0 && v < 2 ** 31) set('seed', v); }} />
                <button type="button" className="btn small" onClick={() => set('seed', newSeed())}><Dices size={16} aria-hidden /> Reroll</button></span>
              <small>Share a seed so a friend can play the same map.</small>
            </label>
            <h4>Land shape</h4>
            <Choice name="Land shape" value={s.land} onChange={(v) => set('land', v)} options={LAND_SHAPES.map((l) => [l, LAND_LABELS[l]])} />
            <h4>Sea level</h4>
            <Choice name="Sea level" value={s.sea} onChange={(v) => set('sea', v)} options={SEA_LEVELS.map((l) => [l, SEA_LABELS[l]])} />
            <h4>Size</h4>
            <Choice name="Size" value={s.size} onChange={(v) => set('size', v)}
              options={(Object.keys(SIZES) as (keyof typeof SIZES)[]).map((k) => [k, SIZES[k].label, `${SIZES[k].regions} regions · ${SIZES[k].players} players`])} />
          </>}
        </div>
        <MapPreview setup={s} />
      </section>

      <section>
        <h3><span className="stepno">3</span>Complexity</h3>
        <Choice name="Complexity" value={s.complexity} onChange={(v) => set('complexity', v)}
          options={(Object.keys(COMPLEXITY) as Complexity[]).map((c) => [c, COMPLEXITY[c].label, COMPLEXITY[c].text])} />
        <p className="hint">In play at this level: {era.units.filter((u) => inPlay(u.tier, s.complexity)).map((u) => u.name).join(', ')}
          {activeRules(era, s.complexity).length ? `; rules: ${activeRules(era, s.complexity).map((r) => r.name).join(', ')}` : ''}.</p>
      </section>

      <section className="options">
        <h3><span className="stepno">4</span>Options</h3>
        <label>Victory condition<select value={s.victory ?? 'sandbox'} onChange={e => set('victory', e.target.value as keyof typeof goals)}>
          {Object.entries(goals).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        {s.victory === 'timed' && <label>Game days<select value={s.duration ?? 60} onChange={e => set('duration', Number(e.target.value))}>
          {[30, 60, 100].map(d => <option key={d}>{d}</option>)}
        </select></label>}
        <label>Hazards<select value={s.hazards} onChange={(e) => set('hazards', e.target.value as any)}>{Object.entries(HAZARD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Days resolve<select value={s.pace} onChange={(e) => set('pace', e.target.value as any)}>{Object.entries(PACE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Computer nations<select value={s.bots} onChange={(e) => set('bots', e.target.value as any)}>{Object.entries(BOT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </section>

      <div className="setupfoot">
        <label>World name<input required maxLength={48} value={name} onChange={(e) => setName(e.target.value)} placeholder="Private world name" /></label>
        <button className="btn primary" disabled={busy || !name.trim()}>{busy ? 'Creating…' : 'Create world'}</button>
      </div>
      <p className="hint">The era and map are fixed once the world is created.</p>
    </form>
  );
}
