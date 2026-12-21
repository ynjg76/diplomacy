import { setupOf } from '../../shared/setup.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, go } from '../state.tsx';
import { TopNav } from '../components/Nav.tsx';
import { GlobeHost } from '../components/GlobeHost.tsx';
import { Flag } from '../components/Art.tsx';
import { CULTURES } from '../../shared/names.ts';
import { FLAG_CHARGES, FLAG_DIVISIONS, TINCTURES, type Flag as FlagSpec } from '../../shared/game.ts';
import type { GlobeView } from '../globe/GlobeView.ts';

const PIGMENTS = ['#b8862f', '#3f7a6a', '#a3473a', '#3e5486', '#7a5a3a', '#c9a03b', '#6c5a86', '#4f7d3f', '#8a3b5c', '#2f6f86', '#9a6a2a', '#5a6f2f'];
type Spot = { region: number; name: string; holdings: number[]; frontier: boolean };

export function Found() {
  const { api, map, me, world, refreshMe, refreshWorld, toast } = useApp();
  const [culture, setCulture] = useState(CULTURES[0].id);
  const [spots, setSpots] = useState<Spot[]>([]);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [name, setName] = useState('');
  const [motto, setMotto] = useState('');
  const [color, setColor] = useState(PIGMENTS[0]);
  const [flag, setFlag] = useState<FlagSpec>({ field: PIGMENTS[0], division: 'per-bend', second: '#efe6d2', charge: 'star', chargeColor: '#d9b44a' });
  const [err, setErr] = useState('');
  const g = useRef<GlobeView | null>(null);
  const c = CULTURES.find((x) => x.id === culture)!;
  const taken = useMemo(() => new Set(world?.nations.filter((n) => n.status === 'active').map((n) => n.name)), [world]);

  useEffect(() => { if (me === null) go('/signup'); else if (me?.nationId) go('/play'); }, [me]);
  useEffect(() => {
    let active = true;
    setSpots([]);
    setSpot(null);
    api.call<Spot[]>('startSpots', { culture }).then((s) => {
      if (active) { setSpots(s); setSpot(s[0] ?? null); }
    }).catch((e) => { if (active) toast(e.message); });
    setName((n) => (n && !CULTURES.some((x) => x.nations.includes(n)) ? n : c.nations.find((x) => !taken.has(x)) ?? ''));
    return () => { active = false; };
  }, [culture]);
  useEffect(() => {
    if (!g.current) return;
    g.current.setHighlights(spots.map((s) => s.region), spot?.region ?? null, spot?.holdings ?? []);
    if (spot) g.current.flyTo(spot.region, 2.5);
  }, [spots, spot]);
  useEffect(() => { if (g.current && world) g.current.setWorld(world.owner, world.nations, world.units); }, [world]);
  useEffect(() => {
    if (g.current) g.current.onClick = (r) => { const s = spots.find((x) => x.region === r); if (s) setSpot(s); };
  }, [spots]);
  const pickColor = (col: string) => { setColor(col); setFlag({ ...flag, field: col }); };
  const submit = async () => {
    setErr('');
    try {
      await api.call('found', { culture, region: spot?.region, name, motto, color, flag });
      await Promise.all([refreshMe(), refreshWorld()]);
      toast(`${name} is founded. Protection lasts 3 days.`);
      go('/play');
    } catch (x: any) { setErr(x.message); }
  };
  return (
    <>
      <TopNav />
      <div className="found">
        <div className="side">
          <div className="foundTitle"><div>{world?.name}<h2>Found a nation</h2></div></div>
          <div className="step"><span className="n">1</span><h3>Culture</h3></div>
          <div className="cultures">
            {CULTURES.map((x) => (
              <button key={x.id} aria-pressed={x.id===culture} className={`culture ${x.id === culture ? 'on' : ''}`} onClick={() => { setCulture(x.id); pickColor(x.pigment); }}>
                <b>{x.name}</b><small>{x.homeland}. {x.feel}.</small>
              </button>
            ))}
          </div>
          <div className="step"><span className="n">2</span><h3>Starting spot</h3></div>
          {spots.length === 0 ? <p className="muted">No free land left for this culture. Try another.</p> : (
            <div className="spots">
              {spots.map((s) => (
                <button key={s.region} aria-pressed={spot?.region===s.region} className={`spot ${spot?.region === s.region ? 'on' : ''}`} onClick={() => setSpot(s)}>
                  <span><b>{s.name}</b><br /><small className="muted">{map.regions[s.region].continent} · {s.holdings.map((h) => map.regions[h].name).slice(1).join(', ')}</small></span>
                  {s.frontier && <span className="pill">frontier</span>}
                </button>
              ))}
            </div>
          )}
          <p className="muted" style={{ fontSize: '0.82rem' }}>You start with three holdings and one basic unit in each. If any are coastal, one unit is a ship. Starts are kept away from other nations.</p>
          <div className="step"><span className="n">3</span><h3>Name and banner</h3></div>
          <label htmlFor="nn">Nation name</label>
          <input id="nn" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} />
          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
            {c.nations.filter((x) => !taken.has(x)).map((x) => <button key={x} className="btn small ghost" onClick={() => setName(x)}>{x}</button>)}
          </div>
          <label htmlFor="mo">Motto (optional)</label>
          <input id="mo" value={motto} onChange={(e) => setMotto(e.target.value)} maxLength={60} placeholder="We hold what we are given" />
          <label>Colour</label>
          <div className="swatches">
            {PIGMENTS.map((p) => <button key={p} className={`swatch ${p === color ? 'on' : ''}`} style={{ background: p }} onClick={() => pickColor(p)} aria-label={p} />)}
            <input type="color" value={color} onChange={(e) => pickColor(e.target.value)} style={{ width: 34, height: 28, padding: 0 }} aria-label="Custom colour" />
          </div>
          <label>Flag</label>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
            <Flag flag={flag} width={96} />
            <div style={{ flex: 1 }}>
              <div className="row2">
                <select value={flag.division} onChange={(e) => setFlag({ ...flag, division: e.target.value })} aria-label="Division">
                  {FLAG_DIVISIONS.map((d) => <option key={d} value={d}>{d.replace('-', ' ')}</option>)}
                </select>
                <select value={flag.charge} onChange={(e) => setFlag({ ...flag, charge: e.target.value })} aria-label="Charge">
                  {FLAG_CHARGES.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div className="swatches" style={{ marginTop: '0.4rem' }}>
                {TINCTURES.map((t) => <button key={t} className={`swatch ${t === flag.second ? 'on' : ''}`} style={{ background: t, width: 20, height: 20 }} onClick={() => setFlag({ ...flag, second: t })} aria-label={`Second colour ${t}`} />)}
              </div>
              <div className="swatches" style={{ marginTop: '0.3rem' }}>
                {['#efe6d2', '#d9b44a', '#2b2420', '#7a2e2a'].map((t) => <button key={t} className={`swatch ${t === flag.chargeColor ? 'on' : ''}`} style={{ background: t, width: 20, height: 20, borderRadius: 3 }} onClick={() => setFlag({ ...flag, chargeColor: t })} aria-label={`Charge colour ${t}`} />)}
              </div>
            </div>
          </div>
          {err && <div className="error" role="alert">{err}</div>}
          <div style={{ marginTop: '1.4rem' }}>
            <button className="btn primary big" disabled={!spot || name.trim().length < 3} onClick={submit}>Found {name || 'your nation'}</button>
          </div>
        </div>
        <div className="stage">
          <GlobeHost onReady={(v) => { g.current = v; if (world) v.setEra(setupOf(world).era); if (world) v.setWorld(world.owner, world.nations, world.units); }} />
          <div className="banner">Starting spots are yellow. Pick one here or from the list.</div>
        </div>
      </div>
    </>
  );
}
