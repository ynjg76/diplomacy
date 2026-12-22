import { useEffect, useRef, useState } from 'react';
import { prefs, useApp, type WorldView } from '../state';
import { objective, pins, type Pin } from '../../shared/campaign';
import { turnWord } from '../../shared/quick';
import type { DayReport } from '../../shared/game';
import { HistoryTab } from './Panels';
import { TopNav } from './Nav';

let audio: AudioContext | undefined;
export function sound(kind: 'seal' | 'message' | 'capture') {
  if (prefs.get('dom-sound') !== '1' || !window.AudioContext) return;
  try {
    const ctx = audio ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    const gain = ctx.createGain(), osc = ctx.createOscillator();
    const t = ctx.currentTime;
    osc.frequency.value = { seal: 330, message: 740, capture: 490 }[kind];
    osc.frequency.setValueAtTime(osc.frequency.value * 1.5, t + .08);
    gain.gain.setValueAtTime(.04, t);
    gain.gain.exponentialRampToValueAtTime(.0001, t + .26);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + .27);
  } catch { /* Audio is optional. */ }
}

export function Preferences() {
  const [dark, setDark] = useState(document.documentElement.classList.contains('night'));
  const [enabled, setEnabled] = useState(prefs.get('dom-sound') === '1');
  return <div className="preferences">
    <label><input type="checkbox" checked={dark} onChange={() => {
      document.documentElement.classList.toggle('night', !dark);
      prefs.set('dom-dark', dark ? '0' : '1');
      setDark(!dark);
    }}/>Dark mode</label>
    <label><input type="checkbox" checked={enabled} onChange={() => {
      prefs.set('dom-sound', enabled ? '0' : '1');
      setEnabled(!enabled);
      sound('seal');
    }}/>Sound effects</label>
  </div>;
}

export function Results({ world }: { world: WorldView }) {
  const result = world.outcome!;
  const { me } = useApp();
  const mine = me?.nationId ?? me?.pastNation;
  const [replay, setReplay] = useState<DayReport | null>(null);
  return <><TopNav/><main className="page">
    <p className="eyebrow">{world.name}, final standings on {turnWord(world.setup).toLowerCase()} {result.day}</p>
    <h1>{result.headline}</h1>
    <p>{objective(world.setup)}</p>
    {mine && <details><summary>Review the final turns</summary>
      <HistoryTab myId={mine} replay={replay} onReplay={setReplay}/>
    </details>}
    <ol className="standings">{[...world.nations].sort((a,b) => b.holdings - a.holdings).map(n =>
      <li key={n.id}><a href={'#/nation/' + n.id}>{n.name}</a>
        {result.winners.includes(n.id) && <b> ★ Winner</b>} {n.holdings} holdings, {n.units} units</li>)}</ol>
    <a className="btn primary" href="#/chronicle">Read the Chronicle</a> <a className="btn" href="#/worlds">Worlds</a>
  </main></>;
}

export function Briefing({ id, founded, unread, replay, request }: {
  id: number; founded: number; unread: number; replay: (r: DayReport) => void; request: number;
}) {
  const { api, world, me, toast } = useApp();
  const [report, setReport] = useState<DayReport>();
  const dialog = useRef<HTMLDialogElement>(null);
  const key = ['dom-report', api.demo ? 'demo' : 'online', me?.id, api.demo ? '' : sessionStorage.getItem('dominion.room'), id, founded].join('.');
  const day = world?.lastDay ?? 0;
  const lastRequest = useRef(0);
  useEffect(() => {
    if (day < founded) return;
    const explicit = request !== lastRequest.current;
    if (!explicit && prefs.get(key) === String(day)) return;
    let live = true;
    api.call<DayReport[]>('reports', { from: day }).then(rs => {
      const r = rs.find(r => r.day === day);
      if (!live || !r) return;
      lastRequest.current = request;
      setReport(r);
      dialog.current?.showModal();
      if (!explicit && r.captures.some(c => c.to === id)) sound('capture');
      prefs.set(key, String(day));
    }).catch(e => { if (live) toast(e.message); });
    return () => { live = false; };
  }, [day, request, key, founded, api, id]);
  const orders = report?.results.filter(r => r.nation === id) ?? [];
  const changes = report?.changes;
  const net = changes && changes.filter(c => c.to === id).length - changes.filter(c => c.from === id).length;
  return <dialog className="brief" ref={dialog} aria-label="Daily report">
    {report && <>
      <p className="eyebrow">{world?.name}, {turnWord(world?.setup).toLowerCase()} {report.day}</p>
      <h2>{world?.setup.quick ? 'Turn report' : 'Daily report'}</h2>
      <div className="recordGrid">{[
        ['Orders succeeded', orders.filter(r => r.success).length],
        ['Orders failed', orders.filter(r => !r.success).length],
        ['Holdings taken', report.captures.filter(c => c.to === id).length],
        ['Holdings lost', report.captures.filter(c => c.from === id).length],
        ['Units dislodged', report.dislodged.filter(d => d.unit.nation === id).length],
        ['Unread messages', unread],
      ].map(([label,count]) => <div key={label}><strong>{count}</strong>{label}</div>)}</div>
      {net !== undefined && <p>Net territory <b>{net > 0 ? '+' : ''}{net} regions</b></p>}
      <button className="btn primary" onClick={() => dialog.current?.close()}>Continue playing</button>{' '}
      <button className="btn" onClick={() => { dialog.current?.close(); replay(report); }}>View replay</button>
    </>}
  </dialog>;
}

export function MapNotes({ region, markers, update, locate, id }: {
  region: number | null; markers: Record<number, Pin>; update: (pins: Record<number, Pin>) => void; locate: (r: number) => void; id: number;
}) {
  const { api, map, world, toast, refreshWorld } = useApp();
  const [busy, setBusy] = useState(false);
  const nation = world?.nations.find(n => n.id === id);
  if (!world || !nation) return null;
  async function save(pin: string) {
    setBusy(true);
    try { update(await api.call('setPin', { region, pin: pin || null })); }
    catch (e: any) { toast(e.message); }
    finally { setBusy(false); }
  }
  return <div className="notes">
    {nation.capital == null && <p>Choose an owned holding for your new capital.</p>}
    {region !== null && <>
      {nation.capital == null && world.owner[region] === id && map.regions[region].holding &&
        <button className="btn small primary" onClick={async () => {
          try { await api.call('relocate', { region }); await refreshWorld(); toast('Capital established.'); }
          catch (e: any) { toast(e.message); }
        }}>Make capital</button>}
      <label>Private pin · {map.regions[region].name}
        <select disabled={busy} value={markers[region] ?? ''} onChange={e => save(e.target.value)}>
          <option value="">No pin</option>{pins.map(p => <option key={p}>{p}</option>)}
        </select>
      </label>
    </>}
    {Object.entries(markers).map(([r, pin]) => <button key={r} className="btn small" onClick={() => locate(+r)}>{pin} · {map.regions[+r].name}</button>)}
    {world.changes?.length > 0 && <details><summary>{turnWord(world.setup)} {world.lastDay} · Border changes</summary>
      {world.changes.map(c => <button key={c.region} className="btn small" onClick={() => locate(c.region)}>
        {map.regions[c.region].name} · {world.nations.find(n => n.id === c.from)?.name ?? 'Free'} → {world.nations.find(n => n.id === c.to)?.name ?? 'Free'}
      </button>)}
    </details>}
  </div>;
}
