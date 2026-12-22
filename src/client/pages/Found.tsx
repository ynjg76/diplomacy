import { setupOf } from '../../shared/setup.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, go } from '../state.tsx';
import { TopNav } from '../components/Nav.tsx';
import { GlobeHost } from '../components/GlobeHost.tsx';
import { FlagMaker } from '../components/FlagMaker.tsx';
import { CULTURES } from '../../shared/names.ts';
import { suggestFlags, type Flag as FlagSpec } from '../../shared/flags.ts';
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
  const [color, setColor] = useState(CULTURES[0].pigment);
  const [flag, setFlag] = useState<FlagSpec>(() => suggestFlags(Math.random, CULTURES[0].id, CULTURES[0].pigment, 1)[0]);
  const flagTouched = useRef(false); // until the player edits the flag, it follows the culture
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
  // the flag follows the nation's colour until the player gives that part of it another one
  const pickColor = (col: string) => { setColor(col); setFlag((f) => (f.field === color ? { ...f, field: col } : f)); };
  const pickCulture = (x: (typeof CULTURES)[number]) => {
    setCulture(x.id); pickColor(x.pigment);
    if (!flagTouched.current) setFlag(suggestFlags(Math.random, x.id, x.pigment, 1)[0]);
  };
  const submit = async () => {
    setErr('');
    try {
      await api.call('found', { culture, region: spot?.region, name, motto, color, flag });
      await Promise.all([refreshMe(), refreshWorld()]);
      toast(`${name} is founded. ${world?.setup.quick ? 'You are in the lobby.' : 'Protection lasts 3 days.'}`);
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
              <button key={x.id} aria-pressed={x.id===culture} className={`culture ${x.id === culture ? 'on' : ''}`} onClick={() => pickCulture(x)}>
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
          <div className="step"><span className="n">3</span><h3>Name and flag</h3></div>
          <label htmlFor="nn">Nation name</label>
          <input id="nn" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} />
          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
            {c.nations.filter((x) => !taken.has(x)).map((x) => <button key={x} className="btn small ghost" onClick={() => setName(x)}>{x}</button>)}
          </div>
          <label htmlFor="mo">Motto (optional)</label>
          <input id="mo" value={motto} onChange={(e) => setMotto(e.target.value)} maxLength={60} placeholder="We hold what we are given" />
          <label>Colour on the map</label>
          <div className="swatches">
            {PIGMENTS.map((p) => <button key={p} className={`swatch ${p === color ? 'on' : ''}`} style={{ background: p }} onClick={() => pickColor(p)} aria-label={p} />)}
            <input type="color" value={color} onChange={(e) => pickColor(e.target.value)} style={{ width: 34, height: 28, padding: 0 }} aria-label="Custom colour" />
          </div>
          <label>Flag</label>
          <FlagMaker flag={flag} onChange={(f) => { flagTouched.current = true; setFlag(f); }} color={color} culture={culture} name={name} />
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
